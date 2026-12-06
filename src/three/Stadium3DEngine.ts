import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  LightingMode,
  SeatCoordinate,
  SelectedSeat,
  StadiumConfig,
} from '../types/stadium';
import { buildStadiumScene, BuiltStadiumScene } from './stadiumBuilder';

export type CameraPreset = 'overview' | 'sideline' | 'endzone' | 'topdown';

export interface HoverPayload {
  seat: SeatCoordinate | null;
  sectionId: string | null;
  sectionName: string | null;
  sectionCode: string | null;
  clientX: number;
  clientY: number;
}

export interface StadiumEngineCallbacks {
  onSeatClick?: (seat: SelectedSeat) => void;
  onSectionClick?: (sectionId: string) => void;
  onHover?: (payload: HoverPayload) => void;
  onContextError?: (message: string | null) => void;
  onSeatViewChange?: (activeSeat: SelectedSeat | null) => void;
}

// Reusable scratch math objects (zero GC in render loop)
const _vec3 = new THREE.Vector3();
const _targetPos = new THREE.Vector3();
const _targetLook = new THREE.Vector3();
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class Stadium3DEngine {
  private container: HTMLElement;
  private callbacks: StadiumEngineCallbacks;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private maxAnisotropy: number;

  private keyLight: THREE.DirectionalLight;
  private fillLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;

  private built: BuiltStadiumScene | null = null;
  private currentConfig: StadiumConfig | null = null;
  private selectedKeys = new Set<string>();
  private activeCategoryFilter: string | null = null;
  private hoveredSeatIndex: number | null = null;
  private hoveredSectionId: string | null = null;
  private interactive = true;

  // Camera animation state
  private animatingCamera = false;
  private camGoalPos = new THREE.Vector3(78, 52, 82);
  private camGoalTarget = new THREE.Vector3(0, 2, 0);
  private lastClockTime = performance.now();

  // Render scheduling
  private frameId = 0;
  private renderBusy = false;
  private renderDirty = false;
  private disposed = false;

  // Raycasting
  private raycaster = new THREE.Raycaster();
  private mouseNDC = new THREE.Vector2();
  private pointerDownXY = { x: 0, y: 0 };
  private lastHoverRaycast = 0;
  private resizeObserver: ResizeObserver;

  constructor(
    container: HTMLElement,
    callbacks: StadiumEngineCallbacks = {},
    options?: { interactive?: boolean }
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.interactive = options?.interactive ?? true;
    this.isSoftwareGl = detectSoftwareGl();

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 240);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.maxAnisotropy = this.isSoftwareGl
      ? 1
      : Math.min(8, this.renderer.capabilities.getMaxAnisotropy());

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();

    // Procedural Studio Environment Map
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(44, width / height, 0.4, 900);
    this.camera.position.set(78, 52, 82);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.06;
    this.controls.maxPolarAngle = Math.PI * 0.485;
    this.controls.minDistance = 8;
    this.controls.maxDistance = 230;
    this.controls.target.set(0, 2, 0);

    // Cancel scripted camera transition when user interacts manually
    this.controls.addEventListener('start', () => {
      this.animatingCamera = false;
    });
    this.controls.addEventListener('change', () => {
      this.requestRender();
    });

    // 3-Point Lighting + Hemisphere Fill
    this.hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x1e293b, 0.75);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff7ed, 2.2);
    this.keyLight.position.set(55, 85, 45);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 10;
    this.keyLight.shadow.camera.far = 260;
    const d = 85;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.02;
    this.scene.add(this.keyLight);

    this.fillLight = new THREE.DirectionalLight(0xbfdbfe, 0.85);
    this.fillLight.position.set(-60, 45, -35);
    this.scene.add(this.fillLight);

    this.rimLight = new THREE.DirectionalLight(0xfde68a, 0.65);
    this.rimLight.position.set(0, 40, -75);
    this.scene.add(this.rimLight);

    this.applyLightingMode('night-floodlight');

    // WebGL Context Loss Listeners
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored);

    if (this.interactive) {
      this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
      this.renderer.domElement.addEventListener('pointermove', this.handlePointerMove);
      this.renderer.domElement.addEventListener('pointerup', this.handlePointerUp);
      this.renderer.domElement.addEventListener('pointerleave', this.handlePointerLeave);
    }

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);
  }

  public updateCallbacks(callbacks: StadiumEngineCallbacks): void {
    this.callbacks = callbacks;
  }

  public setConfig(config: StadiumConfig): void {
    const prevLighting = this.currentConfig?.lightingMode;
    this.currentConfig = config;

    if (prevLighting !== config.lightingMode) {
      this.applyLightingMode(config.lightingMode);
    }

    if (this.built) {
      this.scene.remove(this.built.root);
      this.built.dispose();
      this.built = null;
    }

    this.hoveredSeatIndex = null;
    this.hoveredSectionId = null;

    this.built = buildStadiumScene(config, this.maxAnisotropy, {
      selectedKeys: this.selectedKeys,
      hoveredSeatIndex: this.hoveredSeatIndex,
      hoveredSectionId: this.hoveredSectionId,
      activeCategoryFilter: this.activeCategoryFilter,
    });

    this.scene.add(this.built.root);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.requestRender();
  }

  public setSelectionState(
    selectedKeys: Set<string>,
    activeCategoryFilter: string | null = null
  ): void {
    this.selectedKeys = new Set(selectedKeys);
    this.activeCategoryFilter = activeCategoryFilter;
    this.refreshSeatInstances();
    this.requestRender();
  }

  public setCameraPreset(preset: CameraPreset): void {
    this.callbacks.onSeatViewChange?.(null);
    switch (preset) {
      case 'overview':
        this.flyTo(new THREE.Vector3(78, 52, 82), new THREE.Vector3(0, 2, 0));
        break;
      case 'sideline':
        this.flyTo(new THREE.Vector3(0, 32, 88), new THREE.Vector3(0, 2, 0));
        break;
      case 'endzone':
        this.flyTo(new THREE.Vector3(94, 28, 0), new THREE.Vector3(0, 2, 0));
        break;
      case 'topdown':
        this.flyTo(new THREE.Vector3(0, 128, 12), new THREE.Vector3(0, 0, 0));
        break;
    }
  }

  public focusSection(sectionId: string): void {
    if (!this.built) return;
    const entry = this.built.sectionGroupMap.get(sectionId);
    if (!entry) return;

    this.callbacks.onSeatViewChange?.(null);
    const { center, lookDir, section } = entry;
    // Position camera slightly in front & above the section looking right at its seating rows
    const dist = Math.max(18, section.depth * 1.65);
    const camPos = center
      .clone()
      .addScaledVector(lookDir, -dist)
      .add(new THREE.Vector3(0, Math.max(11, section.rows * 0.85), 0));

    this.flyTo(camPos, center.clone());
  }

  public previewFromSeat(seat: SelectedSeat): void {
    const eyePos = new THREE.Vector3(
      seat.worldPosition[0],
      seat.worldPosition[1] + 1.15,
      seat.worldPosition[2]
    );
    const lookTarget = new THREE.Vector3(
      seat.lookAtTarget[0],
      seat.lookAtTarget[1] + 1.4,
      seat.lookAtTarget[2]
    );
    // Keep OrbitControls target just ahead of the eye so user can pan/look around from seat
    const dir = lookTarget.clone().sub(eyePos).normalize();
    const orbitTarget = eyePos.clone().addScaledVector(dir, 14);
    this.controls.minDistance = 0.5;
    this.flyTo(eyePos, orbitTarget);
    this.callbacks.onSeatViewChange?.(seat);
  }

  public exitSeatView(): void {
    this.controls.minDistance = 8;
    this.setCameraPreset('overview');
  }

  public getSeats(): SeatCoordinate[] {
    return this.built?.seats ?? [];
  }

  private flyTo(pos: THREE.Vector3, target: THREE.Vector3): void {
    this.camGoalPos.copy(pos);
    this.camGoalTarget.copy(target);
    this.animatingCamera = true;
    this.lastClockTime = performance.now();
    this.requestRender();
  }

  private applyLightingMode(mode: LightingMode): void {
    if (mode === 'daylight') {
      const skyColor = new THREE.Color(0xdbeafe);
      this.scene.background = skyColor;
      this.scene.fog = new THREE.FogExp2(0xdbeafe, 0.0022);
      this.hemiLight.color.setHex(0xffffff);
      this.hemiLight.groundColor.setHex(0x64748b);
      this.hemiLight.intensity = 1.05;
      this.keyLight.color.setHex(0xfffbeb);
      this.keyLight.intensity = 2.6;
      this.fillLight.intensity = 0.9;
    } else if (mode === 'sunset') {
      const skyColor = new THREE.Color(0x1f192b);
      this.scene.background = skyColor;
      this.scene.fog = new THREE.FogExp2(0x1f192b, 0.0028);
      this.hemiLight.color.setHex(0xfdba74);
      this.hemiLight.groundColor.setHex(0x1e1b4b);
      this.hemiLight.intensity = 0.85;
      this.keyLight.color.setHex(0xfb923c);
      this.keyLight.intensity = 2.5;
      this.fillLight.color.setHex(0x818cf8);
      this.fillLight.intensity = 0.9;
    } else {
      // night-floodlight
      const skyColor = new THREE.Color(0x0b0f17);
      this.scene.background = skyColor;
      this.scene.fog = new THREE.FogExp2(0x0b0f17, 0.0026);
      this.hemiLight.color.setHex(0x93c5fd);
      this.hemiLight.groundColor.setHex(0x0f172a);
      this.hemiLight.intensity = 0.78;
      this.keyLight.color.setHex(0xfff7ed);
      this.keyLight.intensity = 2.35;
      this.fillLight.color.setHex(0xbfdbfe);
      this.fillLight.intensity = 0.85;
    }
    this.requestRender();
  }

  private refreshSeatInstances(): void {
    if (!this.built?.seatMesh) return;
    const mesh = this.built.seatMesh;
    const seats = this.built.seats;

    for (let i = 0; i < seats.length; i++) {
      const s = seats[i];
      const isSelected = this.selectedKeys.has(s.seatKey);
      const isHovered = this.hoveredSeatIndex === i;
      const isFilteredOut =
        this.activeCategoryFilter &&
        this.activeCategoryFilter !== 'all' &&
        s.category !== this.activeCategoryFilter;

      _dummy.position.set(s.worldX, s.worldY + (isSelected ? 0.14 : 0), s.worldZ);
      _dummy.rotation.set(0, s.yaw, 0);
      const scale = isSelected ? 1.18 : isHovered && !s.occupied ? 1.12 : 1.0;
      _dummy.scale.set(scale, scale, scale);
      _dummy.updateMatrix();
      mesh.setMatrixAt(i, _dummy.matrix);

      if (isSelected) {
        _color.set('#FACC15');
      } else if (isHovered && !s.occupied) {
        _color.set('#FFFFFF');
      } else if (s.occupied) {
        _color.set('#1E293B');
      } else if (isFilteredOut) {
        _color.set('#334155');
      } else {
        _color.set(s.color);
      }

      mesh.setColorAt(i, _color);
    }

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  private updateMouseNDC(event: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.mouseNDC.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.mouseNDC.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  }

  private handlePointerDown = (event: PointerEvent): void => {
    this.pointerDownXY = { x: event.clientX, y: event.clientY };
  };

  private handlePointerMove = (event: PointerEvent): void => {
    const now = performance.now();
    if (now - this.lastHoverRaycast < 40) return;
    this.lastHoverRaycast = now;
    if (!this.built) return;

    this.updateMouseNDC(event);
    this.raycaster.setFromCamera(this.mouseNDC, this.camera);

    let nextSeatIndex: number | null = null;
    let nextSectionId: string | null = null;
    let hoveredSeat: SeatCoordinate | null = null;
    let sectionName: string | null = null;
    let sectionCode: string | null = null;

    if (this.built.seatMesh) {
      const seatHits = this.raycaster.intersectObject(this.built.seatMesh, false);
      if (seatHits.length > 0 && seatHits[0].instanceId !== undefined) {
        nextSeatIndex = seatHits[0].instanceId;
        hoveredSeat = this.built.seats[nextSeatIndex] ?? null;
        if (hoveredSeat) {
          nextSectionId = hoveredSeat.sectionId;
          sectionName = hoveredSeat.sectionName;
          sectionCode = hoveredSeat.sectionCode;
        }
      }
    }

    if (!hoveredSeat && this.built.sectionProxyMeshes.length > 0) {
      const secHits = this.raycaster.intersectObjects(this.built.sectionProxyMeshes, false);
      if (secHits.length > 0) {
        const sec = secHits[0].object.userData.section;
        if (sec) {
          nextSectionId = sec.id;
          sectionName = sec.name;
          sectionCode = sec.code;
        }
      }
    }

    this.renderer.domElement.style.cursor =
      hoveredSeat && !hoveredSeat.occupied
        ? 'pointer'
        : nextSectionId
          ? 'pointer'
          : 'grab';

    if (nextSeatIndex !== this.hoveredSeatIndex || nextSectionId !== this.hoveredSectionId) {
      this.hoveredSeatIndex = nextSeatIndex;
      this.hoveredSectionId = nextSectionId;
      this.refreshSeatInstances();
      this.requestRender();
    }

    this.callbacks.onHover?.({
      seat: hoveredSeat,
      sectionId: nextSectionId,
      sectionName,
      sectionCode,
      clientX: event.clientX,
      clientY: event.clientY,
    });
  };

  private handlePointerLeave = (): void => {
    if (this.hoveredSeatIndex !== null || this.hoveredSectionId !== null) {
      this.hoveredSeatIndex = null;
      this.hoveredSectionId = null;
      this.refreshSeatInstances();
      this.requestRender();
    }
    this.callbacks.onHover?.({
      seat: null,
      sectionId: null,
      sectionName: null,
      sectionCode: null,
      clientX: 0,
      clientY: 0,
    });
  };

  private handlePointerUp = (event: PointerEvent): void => {
    const dx = event.clientX - this.pointerDownXY.x;
    const dy = event.clientY - this.pointerDownXY.y;
    if (Math.hypot(dx, dy) > 6) return; // Was an orbit drag, not a click
    if (!this.built) return;

    this.updateMouseNDC(event);
    this.raycaster.setFromCamera(this.mouseNDC, this.camera);

    const camDist = this.camera.position.distanceTo(this.controls.target);

    // Check individual seat hit first
    if (this.built.seatMesh) {
      const seatHits = this.raycaster.intersectObject(this.built.seatMesh, false);
      if (seatHits.length > 0 && seatHits[0].instanceId !== undefined) {
        const seat = this.built.seats[seatHits[0].instanceId];
        if (seat) {
          // If very far out (>105m), zoom in smoothly to the section first so user can see seats clearly
          if (camDist > 105) {
            this.focusSection(seat.sectionId);
            this.callbacks.onSectionClick?.(seat.sectionId);
            return;
          }
          if (!seat.occupied) {
            const lookTarget: [number, number, number] =
              this.currentConfig?.eventType === 'concert' ? [0, 3, -15] : [0, 0.5, 0];
            this.callbacks.onSeatClick?.({
              seatKey: seat.seatKey,
              sectionId: seat.sectionId,
              sectionCode: seat.sectionCode,
              sectionName: seat.sectionName,
              tier: seat.tier,
              row: seat.row,
              rowLabel: seat.rowLabel,
              seatNumber: seat.seatNumber,
              category: seat.category,
              price: seat.price,
              worldPosition: [seat.worldX, seat.worldY, seat.worldZ],
              lookAtTarget: lookTarget,
            });
          }
          return;
        }
      }
    }

    // Fallback: section proxy click focuses the section
    if (this.built.sectionProxyMeshes.length > 0) {
      const secHits = this.raycaster.intersectObjects(this.built.sectionProxyMeshes, false);
      if (secHits.length > 0) {
        const secId = secHits[0].object.userData.sectionId;
        if (secId) {
          this.focusSection(secId);
          this.callbacks.onSectionClick?.(secId);
        }
      }
    }
  };

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(this.container.clientWidth, 100);
    const height = Math.max(this.container.clientHeight, 100);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.requestRender();
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.callbacks.onContextError?.('WebGL rendering context paused. Restoring 3D stadium...');
  };

  private handleContextRestored = (): void => {
    this.callbacks.onContextError?.(null);
    if (this.currentConfig) {
      this.setConfig(this.currentConfig);
    }
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  public requestRender(): void {
    if (this.disposed) return;
    if (this.renderBusy) {
      this.renderDirty = true;
      return;
    }
    this.renderBusy = true;
    this.frameId = requestAnimationFrame(() => {
      if (this.disposed) return;
      this.renderDirty = false;

      const now = performance.now();
      const dt = Math.min(0.1, (now - this.lastClockTime) / 1000);
      this.lastClockTime = now;

      let keepGoing = false;

      if (this.animatingCamera) {
        if (this.isSoftwareGl) {
          this.camera.position.copy(this.camGoalPos);
          this.controls.target.copy(this.camGoalTarget);
          this.animatingCamera = false;
        } else {
          const lambda = 7.5;
          this.camera.position.x = THREE.MathUtils.damp(
            this.camera.position.x,
            this.camGoalPos.x,
            lambda,
            dt
          );
          this.camera.position.y = THREE.MathUtils.damp(
            this.camera.position.y,
            this.camGoalPos.y,
            lambda,
            dt
          );
          this.camera.position.z = THREE.MathUtils.damp(
            this.camera.position.z,
            this.camGoalPos.z,
            lambda,
            dt
          );
          this.controls.target.x = THREE.MathUtils.damp(
            this.controls.target.x,
            this.camGoalTarget.x,
            lambda,
            dt
          );
          this.controls.target.y = THREE.MathUtils.damp(
            this.controls.target.y,
            this.camGoalTarget.y,
            lambda,
            dt
          );
          this.controls.target.z = THREE.MathUtils.damp(
            this.controls.target.z,
            this.camGoalTarget.z,
            lambda,
            dt
          );

          const distPos = _targetPos.copy(this.camera.position).distanceTo(this.camGoalPos);
          const distTgt = _targetLook.copy(this.controls.target).distanceTo(this.camGoalTarget);
          if (distPos < 0.08 && distTgt < 0.08) {
            this.camera.position.copy(this.camGoalPos);
            this.controls.target.copy(this.camGoalTarget);
            this.animatingCamera = false;
          } else {
            keepGoing = true;
          }
        }
      }

      const moved = this.controls.update();
      if (moved && this.controls.enableDamping) {
        // Keep damping settling smoothly
        const deltaCam = _vec3.copy(this.camera.position).distanceToSquared(this.camGoalPos);
        if (deltaCam > 0.0001 && !this.animatingCamera) {
          // OrbitControls damping fires its own 'change' event when needed
        }
      }

      this.renderer.render(this.scene, this.camera);

      const done = () => {
        this.renderBusy = false;
        if (keepGoing || this.renderDirty) {
          this.requestRender();
        }
      };

      if (this.isSoftwareGl) {
        this.afterDraw(done);
      } else {
        done();
      }
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();

    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);

    if (this.interactive) {
      this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
      this.renderer.domElement.removeEventListener('pointermove', this.handlePointerMove);
      this.renderer.domElement.removeEventListener('pointerup', this.handlePointerUp);
      this.renderer.domElement.removeEventListener('pointerleave', this.handlePointerLeave);
    }

    if (this.built) {
      this.built.dispose();
      this.built = null;
    }

    this.controls.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
