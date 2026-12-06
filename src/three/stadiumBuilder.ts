import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SeatCoordinate, StadiumConfig, StadiumSection } from '../types/stadium';
import { computeSectionSeats } from '../utils/seatMath';
import {
  createContactShadowTexture,
  createFieldTexture,
  createLedScreenTexture,
  createPlazaGroundTexture,
} from './proceduralTextures';

export interface BuiltStadiumScene {
  root: THREE.Group;
  seatMesh: THREE.InstancedMesh | null;
  seats: SeatCoordinate[];
  sectionProxyMeshes: THREE.Mesh[];
  sectionGroupMap: Map<string, { center: THREE.Vector3; lookDir: THREE.Vector3; section: StadiumSection }>;
  dispose: () => void;
}

/**
 * Creates a composite 3D stadium bucket seat (pedestal + cushion + backrest + armrests)
 * merged into a single BufferGeometry for ultra-fast InstancedMesh rendering.
 */
function createBucketSeatGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // 1. Pedestal riser bracket
  const pedestal = new THREE.BoxGeometry(0.14, 0.22, 0.14);
  pedestal.translate(0, 0.11, 0.05);
  parts.push(pedestal);

  // 2. Contoured seat cushion
  const cushion = new THREE.BoxGeometry(0.46, 0.08, 0.44);
  cushion.translate(0, 0.24, -0.02);
  parts.push(cushion);

  // 3. Ergonomic angled backrest
  const backrest = new THREE.BoxGeometry(0.46, 0.46, 0.08);
  backrest.rotateX(-0.14);
  backrest.translate(0, 0.47, 0.18);
  parts.push(backrest);

  // 4. Left & right armrests
  const armL = new THREE.BoxGeometry(0.055, 0.05, 0.34);
  armL.translate(-0.23, 0.36, 0.02);
  parts.push(armL);

  const armR = new THREE.BoxGeometry(0.055, 0.05, 0.34);
  armR.translate(0.23, 0.36, 0.02);
  parts.push(armR);

  const merged = BufferGeometryUtils.mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  merged.computeVertexNormals();
  return merged;
}

/**
 * Generates curved stepped concrete riser geometry matching a section's
 * exact width, depth, curvature, elevation, and slope angle.
 */
function createSectionTerraceGeometry(section: StadiumSection): THREE.BufferGeometry {
  const rows = Math.max(2, Math.min(36, Math.round(section.rows)));
  const slopeRad = (section.slopeAngle * Math.PI) / 180;
  const totalRise = Math.tan(slopeRad) * section.depth;
  const curveSagitta = section.curvature * Math.min(section.width * 0.2, 8.5);
  const segsU = section.curvature > 0.05 ? 14 : 2;
  const halfW = section.width / 2 + 0.5;
  const halfD = section.depth / 2 + 0.5;

  const positions: number[] = [];
  const indices: number[] = [];

  const evalCurveZ = (uNorm: number, zBase: number) =>
    zBase - curveSagitta * (uNorm * uNorm) + curveSagitta * 0.32;

  // Build stepped deck rows + top surface + back retaining wall
  const pushQuad = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number]
  ) => {
    const base = positions.length / 3;
    positions.push(...p0, ...p1, ...p2, ...p3);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  for (let s = 0; s < segsU; s++) {
    const t0 = -1 + (2 * s) / segsU;
    const t1 = -1 + (2 * (s + 1)) / segsU;
    const u0 = t0 * halfW;
    const u1 = t1 * halfW;

    // Stepped risers (grouped in pairs if many rows for clean geometry)
    const stepCount = Math.min(rows, 14);
    for (let r = 0; r < stepCount; r++) {
      const f0 = r / stepCount;
      const f1 = (r + 1) / stepCount;
      const z0 = evalCurveZ(t0, -halfD + f0 * (section.depth + 1));
      const z0b = evalCurveZ(t1, -halfD + f0 * (section.depth + 1));
      const z1 = evalCurveZ(t0, -halfD + f1 * (section.depth + 1));
      const z1b = evalCurveZ(t1, -halfD + f1 * (section.depth + 1));

      const yPrev = r === 0 ? section.baseElevation - 0.6 : section.baseElevation + f0 * totalRise;
      const yCurr = section.baseElevation + f0 * totalRise + 0.28;

      // Vertical riser face (facing -Z toward field)
      pushQuad([u0, yPrev, z0], [u1, yPrev, z0b], [u1, yCurr, z0b], [u0, yCurr, z0]);

      // Horizontal tread
      pushQuad([u0, yCurr, z0], [u1, yCurr, z0b], [u1, yCurr, z1b], [u0, yCurr, z1]);
    }

    // Back wall drop-down
    const zBack0 = evalCurveZ(t0, halfD);
    const zBack1 = evalCurveZ(t1, halfD);
    const yTop = section.baseElevation + totalRise + 0.28;
    const yBot = Math.max(0, section.baseElevation - 1.2);
    pushQuad([u1, yBot, zBack1], [u0, yBot, zBack0], [u0, yTop, zBack0], [u1, yTop, zBack1]);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildFieldCenterpiece(
  config: StadiumConfig,
  maxAnisotropy: number,
  trackDisposable: <T extends { dispose: () => void }>(item: T) => T
): THREE.Group {
  const group = new THREE.Group();
  const isCompact = config.eventType === 'basketball';
  const fieldW = (isCompact ? 42 : 66) * config.fieldScale;
  const fieldD = (isCompact ? 26 : 44) * config.fieldScale;

  // Outer track / apron slab
  const apronGeo = trackDisposable(new THREE.BoxGeometry(fieldW + 10, 0.4, fieldD + 10));
  const apronMat = trackDisposable(
    new THREE.MeshStandardMaterial({
      color: config.eventType === 'concert' ? 0x111827 : 0x1e293b,
      roughness: 0.85,
      metalness: 0.1,
    })
  );
  const apronMesh = new THREE.Mesh(apronGeo, apronMat);
  apronMesh.position.y = -0.2;
  apronMesh.receiveShadow = true;
  group.add(apronMesh);

  // Main textured playing surface
  const fieldTex = trackDisposable(createFieldTexture(config.eventType, maxAnisotropy));
  const fieldGeo = trackDisposable(new THREE.PlaneGeometry(fieldW, fieldD));
  const fieldMat = trackDisposable(
    new THREE.MeshStandardMaterial({
      map: fieldTex,
      roughness: config.eventType === 'basketball' ? 0.32 : 0.88,
      metalness: config.eventType === 'basketball' ? 0.08 : 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const fieldMesh = new THREE.Mesh(fieldGeo, fieldMat);
  fieldMesh.rotation.x = -Math.PI / 2;
  fieldMesh.position.y = 0.03;
  fieldMesh.receiveShadow = true;
  group.add(fieldMesh);

  // Perimeter LED ribbon boards around field
  const ledTex = trackDisposable(createLedScreenTexture(config.eventTitle || config.name, maxAnisotropy));
  const ledMat = trackDisposable(
    new THREE.MeshStandardMaterial({
      map: ledTex,
      emissive: new THREE.Color(0x1e3a8a),
      emissiveMap: ledTex,
      emissiveIntensity: 0.65,
      roughness: 0.3,
      metalness: 0.4,
    })
  );

  const boardH = 0.95;
  const longBoardGeo = trackDisposable(new THREE.BoxGeometry(fieldW + 2, boardH, 0.3));
  const shortBoardGeo = trackDisposable(new THREE.BoxGeometry(0.3, boardH, fieldD + 2));

  const northBoard = new THREE.Mesh(longBoardGeo, ledMat);
  northBoard.position.set(0, boardH / 2, -(fieldD / 2 + 1.2));
  const southBoard = new THREE.Mesh(longBoardGeo, ledMat);
  southBoard.position.set(0, boardH / 2, fieldD / 2 + 1.2);

  if (config.eventType !== 'concert') {
    group.add(northBoard, southBoard);
    const eastBoard = new THREE.Mesh(shortBoardGeo, ledMat);
    eastBoard.position.set(fieldW / 2 + 1.2, boardH / 2, 0);
    const westBoard = new THREE.Mesh(shortBoardGeo, ledMat);
    westBoard.position.set(-(fieldW / 2 + 1.2), boardH / 2, 0);
    group.add(eastBoard, westBoard);
  }

  // Event-specific 3D multi-part props
  if (config.eventType === 'football') {
    const postMat = trackDisposable(
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25, metalness: 0.6 })
    );
    const netMat = trackDisposable(
      new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        transparent: true,
        opacity: 0.28,
        wireframe: true,
      })
    );
    const postGeo = trackDisposable(new THREE.CylinderGeometry(0.08, 0.08, 2.4, 10));
    const crossGeo = trackDisposable(new THREE.CylinderGeometry(0.08, 0.08, 6.2, 10));
    const netGeo = trackDisposable(new THREE.BoxGeometry(1.6, 2.35, 6.1));

    [-1, 1].forEach((dir) => {
      const gx = dir * (fieldW * 0.435);
      const goalGroup = new THREE.Group();
      const p1 = new THREE.Mesh(postGeo, postMat);
      p1.position.set(gx, 1.2, -3.1);
      const p2 = new THREE.Mesh(postGeo, postMat);
      p2.position.set(gx, 1.2, 3.1);
      const cross = new THREE.Mesh(crossGeo, postMat);
      cross.rotation.x = Math.PI / 2;
      cross.position.set(gx, 2.4, 0);
      const net = new THREE.Mesh(netGeo, netMat);
      net.position.set(gx + dir * 0.85, 1.18, 0);
      goalGroup.add(p1, p2, cross, net);
      group.add(goalGroup);
    });
  } else if (config.eventType === 'basketball') {
    const stanchionMat = trackDisposable(
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.75 })
    );
    const glassMat = trackDisposable(
      new THREE.MeshPhysicalMaterial({
        color: 0xdbeafe,
        transparent: true,
        opacity: 0.45,
        roughness: 0.1,
      })
    );
    const rimMat = trackDisposable(
      new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.3, metalness: 0.5 })
    );
    [-1, 1].forEach((dir) => {
      const hx = dir * (fieldW * 0.39);
      const pole = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(0.5, 3.3, 0.5)), stanchionMat);
      pole.position.set(hx + dir * 1.4, 1.65, 0);
      const arm = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(1.6, 0.25, 0.35)), stanchionMat);
      arm.position.set(hx + dir * 0.65, 3.2, 0);
      const board = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(0.1, 1.4, 2.2)), glassMat);
      board.position.set(hx, 3.3, 0);
      const rim = new THREE.Mesh(trackDisposable(new THREE.TorusGeometry(0.32, 0.04, 8, 20)), rimMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.set(hx - dir * 0.42, 3.05, 0);
      group.add(pole, arm, board, rim);
    });

    // Hanging Center Jumbotron
    const jumboGroup = new THREE.Group();
    const core = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(7.2, 3.8, 7.2)), stanchionMat);
    const screen = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(7.4, 3.2, 7.4)), ledMat);
    jumboGroup.add(core, screen);
    jumboGroup.position.set(0, 17, 0);
    group.add(jumboGroup);
  } else if (config.eventType === 'concert') {
    // Multi-part Concert Stage + Catwalk + Lighting Truss + LED Backdrop
    const stageMat = trackDisposable(
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.55, metalness: 0.4 })
    );
    const trussMat = trackDisposable(
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.3, metalness: 0.85 })
    );

    const mainStage = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(34, 2.2, 16)), stageMat);
    mainStage.position.set(0, 1.1, -18);
    mainStage.castShadow = true;
    mainStage.receiveShadow = true;

    const runway = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(6, 1.8, 18)), stageMat);
    runway.position.set(0, 0.9, -2);
    runway.castShadow = true;

    const bStage = new THREE.Mesh(trackDisposable(new THREE.CylinderGeometry(4.5, 4.8, 1.8, 24)), stageMat);
    bStage.position.set(0, 0.9, 8);

    // Truss towers & overhead rig
    const towerGeo = trackDisposable(new THREE.BoxGeometry(1.1, 15, 1.1));
    [-15, 15].forEach((tx) => {
      const tFront = new THREE.Mesh(towerGeo, trussMat);
      tFront.position.set(tx, 7.5, -11);
      const tBack = new THREE.Mesh(towerGeo, trussMat);
      tBack.position.set(tx, 7.5, -24);
      group.add(tFront, tBack);
    });

    const headerBeam = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(32, 1.2, 1.2)), trussMat);
    headerBeam.position.set(0, 14.5, -11);

    const screenBackdrop = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(26, 9.5, 0.6)), ledMat);
    screenBackdrop.position.set(0, 7.2, -23.5);

    // Speaker line arrays
    const speakerMat = trackDisposable(
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6, metalness: 0.3 })
    );
    [-13.5, 13.5].forEach((sx) => {
      const stack = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(1.6, 5.2, 1.8)), speakerMat);
      stack.position.set(sx, 9.8, -11);
      group.add(stack);
    });

    group.add(mainStage, runway, bStage, headerBeam, screenBackdrop);
  } else if (config.eventType === 'cricket') {
    // 3D Wooden Wickets (Stumps + Bails) at both ends of the central pitch
    const stumpMat = trackDisposable(
      new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.45, metalness: 0.08 })
    );
    const bailMat = trackDisposable(
      new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.35, metalness: 0.1 })
    );
    const stumpGeo = trackDisposable(new THREE.CylinderGeometry(0.045, 0.045, 0.95, 8));
    const bailGeo = trackDisposable(new THREE.CylinderGeometry(0.025, 0.025, 0.34, 6));

    [-1, 1].forEach((dir) => {
      const wx = dir * (fieldW * 0.072);
      [-0.14, 0, 0.14].forEach((wz) => {
        const stump = new THREE.Mesh(stumpGeo, stumpMat);
        stump.position.set(wx, 0.5, wz);
        stump.castShadow = true;
        group.add(stump);
      });
      const bail = new THREE.Mesh(bailGeo, bailMat);
      bail.rotation.x = Math.PI / 2;
      bail.position.set(wx, 0.98, 0);
      group.add(bail);
    });

    // Raised perimeter Toblerone / LED boundary cushions around the oval
    const cushionMat = trackDisposable(
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.5, metalness: 0.15 })
    );
    const cushionGeo = trackDisposable(new THREE.BoxGeometry(2.2, 0.32, 0.36));
    const cushionCount = 36;
    for (let i = 0; i < cushionCount; i++) {
      const ang = (i / cushionCount) * Math.PI * 2;
      const cx = Math.cos(ang) * (fieldW * 0.445);
      const cz = Math.sin(ang) * (fieldD * 0.43);
      const cushion = new THREE.Mesh(cushionGeo, cushionMat);
      cushion.position.set(cx, 0.18, cz);
      cushion.rotation.y = -ang + Math.PI / 2;
      group.add(cushion);
    }
  }

  return group;
}

function buildStadiumArchitecture(
  config: StadiumConfig,
  maxAnisotropy: number,
  trackDisposable: <T extends { dispose: () => void }>(item: T) => T
): THREE.Group {
  const archGroup = new THREE.Group();

  // Compute outer bounding radius from sections or default
  let maxRadiusX = 56;
  let maxRadiusZ = 44;
  for (const sec of config.sections) {
    const distX = Math.abs(sec.x) + sec.depth * 0.7 + sec.width * 0.25;
    const distZ = Math.abs(sec.z) + sec.depth * 0.7 + sec.width * 0.25;
    if (distX > maxRadiusX) maxRadiusX = distX;
    if (distZ > maxRadiusZ) maxRadiusZ = distZ;
  }
  maxRadiusX += 4;
  maxRadiusZ += 4;

  // Ground Plaza & Horizon Terrain (so stadium never floats in void)
  const plazaTex = trackDisposable(createPlazaGroundTexture(maxAnisotropy));
  plazaTex.wrapS = THREE.RepeatWrapping;
  plazaTex.wrapT = THREE.RepeatWrapping;
  plazaTex.repeat.set(28, 28);

  const groundGeo = trackDisposable(new THREE.CircleGeometry(380, 64));
  const groundMat = trackDisposable(
    new THREE.MeshStandardMaterial({
      map: plazaTex,
      roughness: 0.92,
      metalness: 0.05,
    })
  );
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.rotation.x = -Math.PI / 2;
  groundMesh.position.y = -0.38;
  groundMesh.receiveShadow = true;
  archGroup.add(groundMesh);

  // Soft Radial Contact Shadow directly beneath stadium bowl
  const shadowTex = trackDisposable(createContactShadowTexture());
  const contactShadowGeo = trackDisposable(
    new THREE.PlaneGeometry(maxRadiusX * 2.5, maxRadiusZ * 2.5)
  );
  const contactShadowMat = trackDisposable(
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    })
  );
  const contactShadow = new THREE.Mesh(contactShadowGeo, contactShadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = -0.35;
  archGroup.add(contactShadow);

  // Outer Stadium Concourse Ring & Colonnade Facade
  const concreteMat = trackDisposable(
    new THREE.MeshStandardMaterial({
      color: 0x1f2937,
      roughness: 0.78,
      metalness: 0.12,
    })
  );
  const steelMat = trackDisposable(
    new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.28,
      metalness: 0.85,
    })
  );
  const roofMembraneMat = trackDisposable(
    new THREE.MeshPhysicalMaterial({
      color: 0xe2e8f0,
      roughness: 0.42,
      metalness: 0.08,
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
    })
  );

  // Perimeter structural ribs & facade columns
  const isOpenNorth = config.shape === 'horseshoe' || config.shape === 'amphitheater';
  const ribCount = config.shape === 'rectangle' ? 24 : config.shape === 'octagon' ? 16 : 28;

  for (let i = 0; i < ribCount; i++) {
    const angle = (i / ribCount) * Math.PI * 2;
    // Leave north open for amphitheater / horseshoe
    if (isOpenNorth && Math.cos(angle) < -0.35) continue;

    let px: number;
    let pz: number;
    if (config.shape === 'rectangle') {
      // Superellipse approximation for rectangular stadium shell
      const c = Math.cos(angle);
      const s = Math.sin(angle);
      const pow = 0.35;
      px = Math.sign(s) * Math.pow(Math.abs(s), pow) * maxRadiusX;
      pz = Math.sign(c) * Math.pow(Math.abs(c), pow) * maxRadiusZ;
    } else {
      px = Math.sin(angle) * maxRadiusX;
      pz = Math.cos(angle) * maxRadiusZ;
    }

    const colHeight = config.roofType === 'none' ? 12 : 21;
    const colGeo = trackDisposable(new THREE.BoxGeometry(1.1, colHeight, 1.8));
    const col = new THREE.Mesh(colGeo, concreteMat);
    col.position.set(px, colHeight / 2 - 0.35, pz);
    col.rotation.y = Math.atan2(px, pz);
    col.castShadow = true;
    col.receiveShadow = true;
    archGroup.add(col);

    // Cantilever roof truss arm
    if (config.roofType !== 'none') {
      if (config.roofType === 'partial' && Math.cos(angle) > 0.45) {
        // Partial roof covers mostly side/rear
      }
      const trussLen = config.roofType === 'bowl-halo' ? 18 : 22;
      const trussGeo = trackDisposable(new THREE.BoxGeometry(0.65, 0.8, trussLen));
      const truss = new THREE.Mesh(trussGeo, steelMat);
      const yaw = Math.atan2(px, pz);
      truss.position.set(
        px - Math.sin(yaw) * (trussLen * 0.38),
        colHeight - 0.5,
        pz - Math.cos(yaw) * (trussLen * 0.38)
      );
      truss.rotation.y = yaw;
      truss.rotation.x = 0.08;
      archGroup.add(truss);
    }
  }

  // Continuous Roof Canopy Ring (Cantilever / Halo / Partial)
  if (config.roofType !== 'none') {
    const startTheta = isOpenNorth ? -Math.PI * 0.65 : 0;
    const thetaLen = isOpenNorth
      ? Math.PI * 1.3
      : config.roofType === 'partial'
        ? Math.PI * 1.25
        : Math.PI * 2;
    const roofInner = Math.min(maxRadiusX, maxRadiusZ) * 0.66;
    const roofOuter = Math.min(maxRadiusX, maxRadiusZ) * 1.03;

    const ringGeo = trackDisposable(
      new THREE.RingGeometry(roofInner, roofOuter, 48, 1, startTheta, thetaLen)
    );
    const scaleX = maxRadiusX / Math.min(maxRadiusX, maxRadiusZ);
    const scaleZ = maxRadiusZ / Math.min(maxRadiusX, maxRadiusZ);

    const roofMesh = new THREE.Mesh(ringGeo, roofMembraneMat);
    roofMesh.rotation.x = -Math.PI / 2;
    if (isOpenNorth) {
      roofMesh.rotation.z = Math.PI / 2;
    }
    roofMesh.scale.set(scaleX, scaleZ, 1);
    roofMesh.position.y = 20.6;
    archGroup.add(roofMesh);
  }

  // 4 Floodlight Stanchion Towers (composite 4-part masts)
  const mastMat = trackDisposable(
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.8 })
  );
  const lampGlowMat = trackDisposable(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(config.lightingMode === 'night-floodlight' ? 0xf8fafc : 0xe2e8f0),
      emissiveIntensity: config.lightingMode === 'night-floodlight' ? 2.4 : 0.4,
      roughness: 0.2,
    })
  );

  const cornerAngles = [Math.PI * 0.25, Math.PI * 0.75, -Math.PI * 0.25, -Math.PI * 0.75];
  cornerAngles.forEach((ang) => {
    const tx = Math.sin(ang) * (maxRadiusX + 4);
    const tz = Math.cos(ang) * (maxRadiusZ + 4);
    const yaw = Math.atan2(tx, tz);

    const tower = new THREE.Group();
    const base = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(2.4, 2, 2.4)), concreteMat);
    base.position.y = 1;
    const shaft = new THREE.Mesh(
      trackDisposable(new THREE.CylinderGeometry(0.45, 0.9, 30, 8)),
      mastMat
    );
    shaft.position.y = 16;
    const neck = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(1.2, 1.2, 4)), mastMat);
    neck.position.set(0, 31, -1.5);
    const lampBank = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(5.6, 2.4, 0.7)), lampGlowMat);
    lampBank.position.set(0, 31.2, -3.4);
    lampBank.rotation.x = 0.35;

    tower.add(base, shaft, neck, lampBank);
    tower.position.set(tx, -0.35, tz);
    tower.rotation.y = yaw;
    archGroup.add(tower);
  });

  return archGroup;
}

/**
 * Builds the complete 3D Stadium (field, architectural structure, stepped section risers,
 * section proxy pickers, and high-performance InstancedMesh seats).
 */
export function buildStadiumScene(
  config: StadiumConfig,
  maxAnisotropy: number,
  options?: {
    selectedKeys?: Set<string>;
    hoveredSeatIndex?: number | null;
    hoveredSectionId?: string | null;
    activeCategoryFilter?: string | null;
  }
): BuiltStadiumScene {
  const root = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // 1. Field & Architectural Bowl
  root.add(buildFieldCenterpiece(config, maxAnisotropy, track));
  root.add(buildStadiumArchitecture(config, maxAnisotropy, track));

  // 2. Stepped Section Terraces & Section Raycast Proxies
  const concreteStepMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.82,
      metalness: 0.08,
    })
  );
  const railMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x93c5fd,
      transparent: true,
      opacity: 0.26,
      roughness: 0.15,
      metalness: 0.1,
    })
  );

  const sectionProxyMeshes: THREE.Mesh[] = [];
  const sectionGroupMap = new Map<
    string,
    { center: THREE.Vector3; lookDir: THREE.Vector3; section: StadiumSection }
  >();
  const allSeats: SeatCoordinate[] = [];
  const occupiedSet = new Set(config.occupiedSeats || []);

  for (const section of config.sections) {
    const secGroup = new THREE.Group();
    secGroup.position.set(section.x, 0, section.z);
    secGroup.rotation.y = section.rotation;

    // Stepped concrete riser mesh
    const terraceGeo = track(createSectionTerraceGeometry(section));
    const terraceMesh = new THREE.Mesh(terraceGeo, concreteStepMat);
    terraceMesh.castShadow = true;
    terraceMesh.receiveShadow = true;
    secGroup.add(terraceMesh);

    // Front safety glass balustrade
    const railGeo = track(new THREE.BoxGeometry(section.width, 0.85, 0.08));
    const railMesh = new THREE.Mesh(railGeo, railMat);
    const sagitta = section.curvature * Math.min(section.width * 0.2, 8.5);
    railMesh.position.set(0, section.baseElevation + 0.45, -section.depth / 2 - 0.35 + sagitta * 0.28);
    secGroup.add(railMesh);

    // Highlight accent trim strip on front lip of section
    const catColor = section.color || config.categories[section.category]?.color || '#38BDF8';
    const isHoveredSection = options?.hoveredSectionId === section.id;
    const trimMat = track(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(catColor),
        emissive: new THREE.Color(catColor),
        emissiveIntensity: isHoveredSection ? 0.9 : 0.28,
        roughness: 0.4,
      })
    );
    const trimGeo = track(new THREE.BoxGeometry(section.width * 0.92, 0.18, 0.16));
    const trimMesh = new THREE.Mesh(trimGeo, trimMat);
    trimMesh.position.set(0, section.baseElevation + 0.08, -section.depth / 2 - 0.42 + sagitta * 0.28);
    secGroup.add(trimMesh);

    // Invisible section proxy box for easy zoomed-out section raycasting
    const slopeRad = (section.slopeAngle * Math.PI) / 180;
    const totalRise = Math.tan(slopeRad) * section.depth;
    const proxyGeo = track(
      new THREE.BoxGeometry(section.width + 0.6, totalRise + 2.2, section.depth + 0.8)
    );
    const proxyMat = track(
      new THREE.MeshBasicMaterial({
        visible: false,
      })
    );
    const proxyMesh = new THREE.Mesh(proxyGeo, proxyMat);
    proxyMesh.position.set(0, section.baseElevation + totalRise * 0.5 + 0.5, 0);
    proxyMesh.userData = { sectionId: section.id, section };
    secGroup.add(proxyMesh);
    sectionProxyMeshes.push(proxyMesh);

    // Store focus camera center & outward direction
    const cosR = Math.cos(section.rotation);
    const sinR = Math.sin(section.rotation);
    const lookDir = new THREE.Vector3(sinR, 0, cosR).normalize();
    const center = new THREE.Vector3(
      section.x,
      section.baseElevation + totalRise * 0.55,
      section.z
    );
    sectionGroupMap.set(section.id, { center, lookDir, section });

    root.add(secGroup);

    // Compute exact seats for this section
    const secSeats = computeSectionSeats(section, config, occupiedSet);
    allSeats.push(...secSeats);
  }

  // 3. InstancedMesh for ALL 3D Bucket Seats
  let seatMesh: THREE.InstancedMesh | null = null;
  if (allSeats.length > 0) {
    const seatGeo = track(createBucketSeatGeometry());
    const seatMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.42,
        metalness: 0.12,
      })
    );

    seatMesh = new THREE.InstancedMesh(seatGeo, seatMat, allSeats.length);
    seatMesh.castShadow = false;
    seatMesh.receiveShadow = true;

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    const selectedKeys = options?.selectedKeys;
    const activeCat = options?.activeCategoryFilter;

    for (let i = 0; i < allSeats.length; i++) {
      const s = allSeats[i];
      const isSelected = selectedKeys ? selectedKeys.has(s.seatKey) : false;
      const isHovered = options?.hoveredSeatIndex === i;
      const isFilteredOut = activeCat && activeCat !== 'all' && s.category !== activeCat;

      dummy.position.set(s.worldX, s.worldY + (isSelected ? 0.14 : 0), s.worldZ);
      dummy.rotation.set(0, s.yaw, 0);
      const scale = isSelected ? 1.18 : isHovered ? 1.12 : 1.0;
      dummy.scale.set(scale, scale, scale);
      dummy.updateMatrix();
      seatMesh.setMatrixAt(i, dummy.matrix);

      if (isSelected) {
        color.set('#FACC15'); // Bright crisp selected gold
      } else if (isHovered && !s.occupied) {
        color.set('#FFFFFF');
      } else if (s.occupied) {
        color.set('#1E293B'); // Occupied dark charcoal
      } else if (isFilteredOut) {
        color.set('#334155');
      } else {
        color.set(s.color);
      }

      seatMesh.setColorAt(i, color);
    }

    seatMesh.instanceMatrix.needsUpdate = true;
    if (seatMesh.instanceColor) seatMesh.instanceColor.needsUpdate = true;
    seatMesh.computeBoundingSphere();
    root.add(seatMesh);
  }

  return {
    root,
    seatMesh,
    seats: allSeats,
    sectionProxyMeshes,
    sectionGroupMap,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
