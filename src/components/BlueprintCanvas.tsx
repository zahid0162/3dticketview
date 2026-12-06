import React, { useRef, useState } from 'react';
import { SeatCategory, StadiumConfig, StadiumSection } from '../types/stadium';
import { getSectionCapacity } from '../utils/seatMath';

export interface SectionTemplate {
  id: string;
  label: string;
  subtitle: string;
  tier: 1 | 2 | 3;
  category: SeatCategory;
  width: number;
  depth: number;
  curvature: number;
  rows: number;
  seatsPerRow: number;
  baseElevation: number;
  slopeAngle: number;
}

export const SECTION_TEMPLATES: SectionTemplate[] = [
  {
    id: 'tpl-vip-club',
    label: 'VIP Club Stand',
    subtitle: '8 rows · 16 seats/row',
    tier: 1,
    category: 'vip',
    width: 18,
    depth: 9.5,
    curvature: 0.2,
    rows: 8,
    seatsPerRow: 16,
    baseElevation: 1.4,
    slopeAngle: 22,
  },
  {
    id: 'tpl-lower-bowl',
    label: 'Lower Bowl Curved',
    subtitle: '10 rows · 18 seats/row',
    tier: 1,
    category: 'premium',
    width: 20,
    depth: 11,
    curvature: 0.45,
    rows: 10,
    seatsPerRow: 18,
    baseElevation: 1.2,
    slopeAngle: 25,
  },
  {
    id: 'tpl-upper-deck',
    label: 'Upper Terrace Deck',
    subtitle: '12 rows · 22 seats/row',
    tier: 2,
    category: 'economy',
    width: 24,
    depth: 12,
    curvature: 0.45,
    rows: 12,
    seatsPerRow: 22,
    baseElevation: 7.8,
    slopeAngle: 32,
  },
  {
    id: 'tpl-straight-stand',
    label: 'Straight Bleacher',
    subtitle: '9 rows · 20 seats/row',
    tier: 1,
    category: 'standard',
    width: 20,
    depth: 10,
    curvature: 0,
    rows: 9,
    seatsPerRow: 20,
    baseElevation: 1.2,
    slopeAngle: 26,
  },
  {
    id: 'tpl-accessible',
    label: 'Accessible Platform',
    subtitle: '4 rows · 12 seats/row',
    tier: 1,
    category: 'accessible',
    width: 14,
    depth: 6,
    curvature: 0.1,
    rows: 4,
    seatsPerRow: 12,
    baseElevation: 2.5,
    slopeAngle: 12,
  },
];

interface BlueprintCanvasProps {
  config: StadiumConfig;
  selectedSectionId: string | null;
  toolMode: 'select' | 'draw';
  autoFaceCenter: boolean;
  snapToGrid: boolean;
  onSelectSection: (id: string | null) => void;
  onUpdateSection: (id: string, patch: Partial<StadiumSection>) => void;
  onAddSectionAt: (
    x: number,
    z: number,
    overrides?: Partial<StadiumSection>
  ) => void;
}

type DragInteraction =
  | {
      kind: 'move';
      sectionId: string;
      startWorldX: number;
      startWorldZ: number;
      origX: number;
      origZ: number;
    }
  | {
      kind: 'rotate';
      sectionId: string;
    }
  | {
      kind: 'resize';
      sectionId: string;
      origWidth: number;
      origDepth: number;
    }
  | {
      kind: 'draw';
      startX: number;
      startZ: number;
      currX: number;
      currZ: number;
    };

// World extent shown in SVG viewBox: -85..85 X, -70..70 Z
const VIEW_MIN_X = -85;
const VIEW_MIN_Z = -70;
const VIEW_W = 170;
const VIEW_H = 140;

export function BlueprintCanvas({
  config,
  selectedSectionId,
  toolMode,
  autoFaceCenter,
  snapToGrid,
  onSelectSection,
  onUpdateSection,
  onAddSectionAt,
}: BlueprintCanvasProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [drag, setDrag] = useState<DragInteraction | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const clientToWorld = (clientX: number, clientY: number): { x: number; z: number } => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, z: 0 };
    const rect = svg.getBoundingClientRect();
    const nx = (clientX - rect.left) / rect.width;
    const nz = (clientY - rect.top) / rect.height;
    let x = VIEW_MIN_X + nx * VIEW_W;
    let z = VIEW_MIN_Z + nz * VIEW_H;
    if (snapToGrid) {
      x = Math.round(x / 2) * 2;
      z = Math.round(z / 2) * 2;
    }
    return {
      x: Number(Math.max(-76, Math.min(76, x)).toFixed(1)),
      z: Number(Math.max(-62, Math.min(62, z)).toFixed(1)),
    };
  };

  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (toolMode === 'draw') {
      const pt = clientToWorld(e.clientX, e.clientY);
      setDrag({
        kind: 'draw',
        startX: pt.x,
        startZ: pt.z,
        currX: pt.x,
        currZ: pt.z,
      });
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }
    if (e.target === svgRef.current) {
      onSelectSection(null);
    }
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!drag) return;
    const pt = clientToWorld(e.clientX, e.clientY);

    if (drag.kind === 'move') {
      const dx = pt.x - drag.startWorldX;
      const dz = pt.z - drag.startWorldZ;
      const nextX = Number((drag.origX + dx).toFixed(1));
      const nextZ = Number((drag.origZ + dz).toFixed(1));
      const patch: Partial<StadiumSection> = { x: nextX, z: nextZ };
      if (autoFaceCenter) {
        patch.rotation = Number(Math.atan2(nextX, nextZ).toFixed(3));
      }
      onUpdateSection(drag.sectionId, patch);
    } else if (drag.kind === 'rotate') {
      const sec = config.sections.find((s) => s.id === drag.sectionId);
      if (!sec) return;
      // Handle sits on the local -Z front edge, so angle from center to pointer + PI or atan2
      const rot = Math.atan2(sec.x - pt.x, sec.z - pt.z);
      onUpdateSection(drag.sectionId, { rotation: Number(rot.toFixed(3)) });
    } else if (drag.kind === 'resize') {
      const sec = config.sections.find((s) => s.id === drag.sectionId);
      if (!sec) return;
      // Project pointer into section local coordinates
      const dx = pt.x - sec.x;
      const dz = pt.z - sec.z;
      const cosR = Math.cos(sec.rotation);
      const sinR = Math.sin(sec.rotation);
      const localX = dx * cosR - dz * sinR;
      const localZ = dx * sinR + dz * cosR;
      const nextW = Math.max(8, Math.min(44, Math.round(Math.abs(localX) * 2)));
      const nextD = Math.max(5, Math.min(24, Math.round(Math.abs(localZ) * 2)));
      const nextSeatsPerRow = Math.max(6, Math.min(45, Math.round(nextW * 0.95)));
      const nextRows = Math.max(3, Math.min(26, Math.round(nextD * 0.9)));
      onUpdateSection(drag.sectionId, {
        width: nextW,
        depth: nextD,
        seatsPerRow: nextSeatsPerRow,
        rows: nextRows,
      });
    } else if (drag.kind === 'draw') {
      setDrag({ ...drag, currX: pt.x, currZ: pt.z });
    }
  };

  const handleSvgPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!drag) return;
    if (drag.kind === 'draw') {
      const cx = (drag.startX + drag.currX) / 2;
      const cz = (drag.startZ + drag.currZ) / 2;
      const dx = Math.abs(drag.currX - drag.startX);
      const dz = Math.abs(drag.currZ - drag.startZ);
      // Determine span perpendicular vs parallel to center-facing vector
      const rot = Math.atan2(cx, cz);
      const cosR = Math.cos(rot);
      const sinR = Math.sin(rot);
      const rawW = Math.abs(dx * cosR) + Math.abs(dz * sinR);
      const rawD = Math.abs(dx * sinR) + Math.abs(dz * cosR);
      const width = Math.max(10, Math.min(38, Math.round(rawW || 16)));
      const depth = Math.max(6, Math.min(20, Math.round(rawD || 10)));

      if (Math.hypot(dx, dz) > 4) {
        onAddSectionAt(Number(cx.toFixed(1)), Number(cz.toFixed(1)), {
          width,
          depth,
          rotation: Number(rot.toFixed(3)),
          seatsPerRow: Math.max(8, Math.round(width * 0.92)),
          rows: Math.max(4, Math.round(depth * 0.85)),
          curvature: config.shape === 'rectangle' ? 0 : 0.35,
        });
      }
    }
    setDrag(null);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const tplRaw = e.dataTransfer.getData('application/stadiacraft-template');
    if (!tplRaw) return;
    try {
      const tpl = JSON.parse(tplRaw) as SectionTemplate;
      const pt = clientToWorld(e.clientX, e.clientY);
      onAddSectionAt(pt.x, pt.z, {
        tier: tpl.tier,
        category: tpl.category,
        price: config.categories[tpl.category]?.price ?? 95,
        width: tpl.width,
        depth: tpl.depth,
        curvature: tpl.curvature,
        rows: tpl.rows,
        seatsPerRow: tpl.seatsPerRow,
        baseElevation: tpl.baseElevation,
        slopeAngle: tpl.slopeAngle,
      });
    } catch {
      // Ignore invalid payload
    }
  };

  const isCompact = config.eventType === 'basketball';
  const fieldW = (isCompact ? 42 : 66) * config.fieldScale;
  const fieldD = (isCompact ? 26 : 44) * config.fieldScale;

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={handleDrop}
      className={`relative w-full h-full bg-[#0A0F18] select-none overflow-hidden transition-colors ${
        isDragOver ? 'ring-2 ring-inset ring-amber-400/70 bg-[#101827]' : ''
      }`}
    >
      <svg
        ref={svgRef}
        viewBox={`${VIEW_MIN_X} ${VIEW_MIN_Z} ${VIEW_W} ${VIEW_H}`}
        className={`w-full h-full ${toolMode === 'draw' ? 'cursor-crosshair' : 'cursor-default'}`}
        onPointerDown={handleSvgPointerDown}
        onPointerMove={handleSvgPointerMove}
        onPointerUp={handleSvgPointerUp}
      >
        <defs>
          <pattern id="minorGrid" width="5" height="5" patternUnits="userSpaceOnUse">
            <path
              d="M 5 0 L 0 0 0 5"
              fill="none"
              stroke="rgba(148,163,184,0.07)"
              strokeWidth="0.18"
            />
          </pattern>
          <pattern id="majorGrid" width="20" height="20" patternUnits="userSpaceOnUse">
            <rect width="20" height="20" fill="url(#minorGrid)" />
            <path
              d="M 20 0 L 0 0 0 20"
              fill="none"
              stroke="rgba(148,163,184,0.16)"
              strokeWidth="0.3"
            />
          </pattern>
        </defs>

        {/* CAD Blueprint Grid */}
        <rect x={VIEW_MIN_X} y={VIEW_MIN_Z} width={VIEW_W} height={VIEW_H} fill="url(#majorGrid)" />

        {/* Stadium Shape Guide Ring */}
        {config.shape === 'rectangle' ? (
          <rect
            x={-68}
            y={-54}
            width={136}
            height={108}
            rx={6}
            fill="none"
            stroke="rgba(56,189,248,0.18)"
            strokeWidth="0.45"
            strokeDasharray="2 1.5"
          />
        ) : (
          <ellipse
            cx={0}
            cy={0}
            rx={68}
            ry={54}
            fill="none"
            stroke="rgba(56,189,248,0.18)"
            strokeWidth="0.45"
            strokeDasharray="2 1.5"
          />
        )}

        {/* Center Playing Surface / Stage */}
        <g pointerEvents="none">
          <rect
            x={-fieldW / 2}
            y={-fieldD / 2}
            width={fieldW}
            height={fieldD}
            rx={config.eventType === 'baseball' || config.eventType === 'cricket' ? 18 : 1.5}
            fill={
              config.eventType === 'basketball'
                ? 'rgba(180, 120, 62, 0.35)'
                : config.eventType === 'concert'
                  ? 'rgba(30, 41, 59, 0.7)'
                  : 'rgba(26, 98, 48, 0.45)'
            }
            stroke="rgba(226, 232, 240, 0.38)"
            strokeWidth="0.4"
          />
          {config.eventType === 'cricket' && (
            <>
              <ellipse
                cx={0}
                cy={0}
                rx={fieldW * 0.45}
                ry={fieldD * 0.43}
                fill="none"
                stroke="rgba(248,250,252,0.5)"
                strokeWidth="0.35"
              />
              <ellipse
                cx={0}
                cy={0}
                rx={fieldW * 0.25}
                ry={fieldD * 0.25}
                fill="none"
                stroke="rgba(248,250,252,0.35)"
                strokeWidth="0.28"
                strokeDasharray="1.5 1.2"
              />
              <rect
                x={-6}
                y={-1.4}
                width={12}
                height={2.8}
                fill="rgba(201, 168, 117, 0.75)"
                stroke="rgba(248,250,252,0.5)"
                strokeWidth="0.2"
              />
            </>
          )}
          {config.eventType === 'football' && (
            <>
              <line
                x1={0}
                y1={-fieldD / 2}
                x2={0}
                y2={fieldD / 2}
                stroke="rgba(248,250,252,0.35)"
                strokeWidth="0.3"
              />
              <circle
                cx={0}
                cy={0}
                r={7}
                fill="none"
                stroke="rgba(248,250,252,0.35)"
                strokeWidth="0.3"
              />
            </>
          )}
          {config.eventType === 'concert' && (
            <>
              <rect
                x={-17}
                y={-26}
                width={34}
                height={14}
                rx={1}
                fill="rgba(245, 158, 11, 0.25)"
                stroke="#F59E0B"
                strokeWidth="0.45"
              />
              <rect
                x={-3}
                y={-12}
                width={6}
                height={18}
                fill="rgba(245, 158, 11, 0.22)"
                stroke="#F59E0B"
                strokeWidth="0.35"
              />
              <text
                x={0}
                y={-18.5}
                textAnchor="middle"
                fill="#FCD34D"
                fontSize="3"
                fontWeight="700"
              >
                MAIN STAGE
              </text>
            </>
          )}
        </g>

        {/* Stadium Sections */}
        {config.sections.map((sec) => {
          const isSelected = sec.id === selectedSectionId;
          const catColor = sec.color || config.categories[sec.category]?.color || '#38BDF8';
          const deg = -(sec.rotation * 180) / Math.PI;
          const hw = sec.width / 2;
          const hd = sec.depth / 2;
          const sag = sec.curvature * Math.min(sec.width * 0.2, 8.5);
          const cap = getSectionCapacity(sec);

          // Curved section outline path in local space
          const frontLeftZ = -hd - sag * 0.68;
          const frontMidZ = -hd + sag * 0.32;
          const backLeftZ = hd - sag * 0.68;
          const backMidZ = hd + sag * 0.32;

          const pathD = `
            M ${-hw} ${frontLeftZ}
            Q 0 ${frontMidZ + sag * 0.7} ${hw} ${frontLeftZ}
            L ${hw} ${backLeftZ}
            Q 0 ${backMidZ + sag * 0.7} ${-hw} ${backLeftZ}
            Z
          `;

          return (
            <g
              key={sec.id}
              transform={`translate(${sec.x}, ${sec.z}) rotate(${deg})`}
              className="cursor-move"
              onPointerDown={(e) => {
                if (toolMode === 'draw') return;
                e.stopPropagation();
                onSelectSection(sec.id);
                const pt = clientToWorld(e.clientX, e.clientY);
                setDrag({
                  kind: 'move',
                  sectionId: sec.id,
                  startWorldX: pt.x,
                  startWorldZ: pt.z,
                  origX: sec.x,
                  origZ: sec.z,
                });
              }}
            >
              <path
                d={pathD}
                fill={catColor}
                fillOpacity={isSelected ? 0.36 : 0.2}
                stroke={isSelected ? '#FFFFFF' : catColor}
                strokeWidth={isSelected ? 0.65 : 0.38}
              />

              {/* Front direction indicator (points toward field -Z) */}
              <line
                x1={-hw * 0.45}
                y1={frontMidZ + sag * 0.35}
                x2={hw * 0.45}
                y2={frontMidZ + sag * 0.35}
                stroke="#F8FAFC"
                strokeOpacity={0.65}
                strokeWidth="0.45"
              />

              {/* Row lines preview */}
              {Array.from({ length: Math.min(6, sec.rows) }).map((_, rIdx) => {
                const f = (rIdx + 1) / (Math.min(6, sec.rows) + 1);
                const rz = -hd + f * sec.depth + sag * 0.2;
                return (
                  <line
                    key={rIdx}
                    x1={-hw * 0.85}
                    y1={rz}
                    x2={hw * 0.85}
                    y2={rz}
                    stroke="rgba(255,255,255,0.22)"
                    strokeWidth="0.18"
                  />
                );
              })}

              {/* Section Code & Capacity Label */}
              <text
                x={0}
                y={0.2}
                textAnchor="middle"
                fill="#F8FAFC"
                fontSize="2.7"
                fontWeight="700"
                pointerEvents="none"
              >
                {sec.code}
              </text>
              <text
                x={0}
                y={3.1}
                textAnchor="middle"
                fill="rgba(226,232,240,0.75)"
                fontSize="1.8"
                pointerEvents="none"
              >
                {sec.rows}×{sec.seatsPerRow} ({cap})
              </text>

              {/* Interactive Handles when selected */}
              {isSelected && (
                <>
                  {/* Rotate Handle ahead of front edge */}
                  <line
                    x1={0}
                    y1={frontMidZ}
                    x2={0}
                    y2={-hd - 5.5}
                    stroke="#FACC15"
                    strokeWidth="0.35"
                  />
                  <circle
                    cx={0}
                    cy={-hd - 5.5}
                    r={1.6}
                    fill="#FACC15"
                    stroke="#0B0F17"
                    strokeWidth="0.35"
                    className="cursor-grab"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setDrag({ kind: 'rotate', sectionId: sec.id });
                    }}
                  />
                  {/* Corner Resize Handle */}
                  <rect
                    x={hw - 1.3}
                    y={hd - 1.3}
                    width={2.6}
                    height={2.6}
                    rx={0.4}
                    fill="#38BDF8"
                    stroke="#0B0F17"
                    strokeWidth="0.35"
                    className="cursor-nwse-resize"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setDrag({
                        kind: 'resize',
                        sectionId: sec.id,
                        origWidth: sec.width,
                        origDepth: sec.depth,
                      });
                    }}
                  />
                </>
              )}
            </g>
          );
        })}

        {/* Active Draw-Section Marquee */}
        {drag?.kind === 'draw' && (
          <rect
            x={Math.min(drag.startX, drag.currX)}
            y={Math.min(drag.startZ, drag.currZ)}
            width={Math.max(1, Math.abs(drag.currX - drag.startX))}
            height={Math.max(1, Math.abs(drag.currZ - drag.startZ))}
            fill="rgba(245, 158, 11, 0.2)"
            stroke="#F59E0B"
            strokeWidth="0.5"
            strokeDasharray="1.5 1"
          />
        )}
      </svg>

      {/* Drop hint overlay */}
      {isDragOver && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="rounded-lg bg-[#0B0F17]/90 border border-amber-400/50 px-4 py-2 text-xs font-medium text-amber-200">
            Drop section onto stadium blueprint
          </div>
        </div>
      )}

      {/* Subtle Bottom Helper Strip */}
      <div className="pointer-events-none absolute bottom-3 left-3 flex items-center gap-3 text-[11px] text-slate-400 bg-[#0B0F17]/85 border border-white/10 rounded-md px-3 py-1.5">
        <span>
          {toolMode === 'draw'
            ? 'Click and drag around the pitch to draw a new section'
            : 'Drag sections to reposition · Drag blue corner to resize · Drag gold handle to rotate'}
        </span>
      </div>
    </div>
  );
}
