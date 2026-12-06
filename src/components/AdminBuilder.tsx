import React, { useMemo, useRef, useState } from 'react';
import {
  Copy,
  Download,
  Eye,
  Grid,
  Layers,
  MousePointer2,
  PencilRuler,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  generateBowlSections,
  getSuggestedRoofForShape,
} from '../data/presets';
import {
  EventType,
  LightingMode,
  RoofType,
  SeatCategory,
  StadiumConfig,
  StadiumSection,
  StadiumShape,
} from '../types/stadium';
import { formatCurrency, getSectionCapacity, getStadiumStats } from '../utils/seatMath';
import {
  BlueprintCanvas,
  SECTION_TEMPLATES,
  SectionTemplate,
} from './BlueprintCanvas';
import { StadiumCanvas, StadiumCanvasHandle } from './StadiumCanvas';

interface AdminBuilderProps {
  config: StadiumConfig;
  onChange: (next: StadiumConfig) => void;
  onSave: (config: StadiumConfig) => void;
  onPreviewBooking?: (config: StadiumConfig) => void;
  embedded?: boolean;
}

const SHAPES: { id: StadiumShape; label: string }[] = [
  { id: 'oval', label: 'Oval Bowl' },
  { id: 'rectangle', label: 'Rectangle' },
  { id: 'horseshoe', label: 'Horseshoe' },
  { id: 'octagon', label: 'Octagon' },
  { id: 'amphitheater', label: 'Amphitheater' },
];

const EVENTS: { id: EventType; label: string }[] = [
  { id: 'football', label: 'Football Pitch' },
  { id: 'cricket', label: 'Cricket Oval' },
  { id: 'basketball', label: 'Basketball Court' },
  { id: 'concert', label: 'Concert Stage' },
  { id: 'baseball', label: 'Baseball Diamond' },
];

const ROOFS: { id: RoofType; label: string }[] = [
  { id: 'cantilever', label: 'Cantilever' },
  { id: 'bowl-halo', label: 'Bowl Halo' },
  { id: 'partial', label: 'Partial Canopy' },
  { id: 'none', label: 'Open Air' },
];

export function AdminBuilder({
  config,
  onChange,
  onSave,
  onPreviewBooking,
  embedded = false,
}: AdminBuilderProps) {
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(
    config.sections[0]?.id ?? null
  );
  const [viewLayout, setViewLayout] = useState<'split' | 'blueprint' | '3d'>('split');
  const [toolMode, setToolMode] = useState<'select' | 'draw'>('select');
  const [autoFaceCenter, setAutoFaceCenter] = useState(true);
  const [snapToGrid, setSnapToGrid] = useState(true);
  const [leftTab, setLeftTab] = useState<'palette' | 'venue'>('palette');
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  const stadium3DRef = useRef<StadiumCanvasHandle | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stats = useMemo(() => getStadiumStats(config), [config]);
  const selectedSection = useMemo(
    () => config.sections.find((s) => s.id === selectedSectionId) ?? null,
    [config.sections, selectedSectionId]
  );

  const updateConfig = (patch: Partial<StadiumConfig>) => {
    onChange({
      ...config,
      ...patch,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleShapeSelect = (shape: StadiumShape, regenerate = false) => {
    const roofType = getSuggestedRoofForShape(shape);
    if (regenerate) {
      const nextSections = generateBowlSections(shape, config.eventType);
      setSelectedSectionId(nextSections[0]?.id ?? null);
      updateConfig({ shape, roofType, sections: nextSections, occupiedSeats: [] });
    } else {
      updateConfig({ shape, roofType });
    }
  };

  const handleEventSelect = (eventType: EventType) => {
    updateConfig({ eventType });
  };

  const handleUpdateSection = (id: string, patch: Partial<StadiumSection>) => {
    const nextSections = config.sections.map((s) =>
      s.id === id ? { ...s, ...patch } : s
    );
    updateConfig({ sections: nextSections });
  };

  const handleAddSectionAt = (
    x: number,
    z: number,
    overrides?: Partial<StadiumSection>
  ) => {
    const nextNum = config.sections.length + 101;
    const category: SeatCategory = overrides?.category ?? 'standard';
    const price = overrides?.price ?? config.categories[category]?.price ?? 95;
    const rotation =
      overrides?.rotation !== undefined
        ? overrides.rotation
        : Number(Math.atan2(x, z).toFixed(3));

    const newSec: StadiumSection = {
      id: `sec-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      name: overrides?.name ?? `Custom Section ${nextNum}`,
      code: overrides?.code ?? `S${nextNum}`,
      tier: overrides?.tier ?? 1,
      category,
      price,
      x,
      z,
      rotation,
      width: overrides?.width ?? 18,
      depth: overrides?.depth ?? 10,
      curvature: overrides?.curvature ?? (config.shape === 'rectangle' ? 0 : 0.35),
      rows: overrides?.rows ?? 9,
      seatsPerRow: overrides?.seatsPerRow ?? 18,
      rowTaper: overrides?.rowTaper ?? 0.25,
      baseElevation: overrides?.baseElevation ?? 1.4,
      slopeAngle: overrides?.slopeAngle ?? 26,
      aisleFrequency: overrides?.aisleFrequency ?? 9,
      demoOccupancy: overrides?.demoOccupancy ?? 0.2,
    };

    updateConfig({ sections: [...config.sections, newSec] });
    setSelectedSectionId(newSec.id);
    setToolMode('select');
  };

  const handleDuplicateSection = (sec: StadiumSection) => {
    const offsetAngle = Math.atan2(sec.x, sec.z) + 0.28;
    const radius = Math.hypot(sec.x, sec.z) || 35;
    const nx = Number((Math.sin(offsetAngle) * radius).toFixed(1));
    const nz = Number((Math.cos(offsetAngle) * radius).toFixed(1));
    handleAddSectionAt(nx, nz, {
      ...sec,
      id: undefined,
      name: `${sec.name} Copy`,
      code: `${sec.code}B`,
      rotation: Number(Math.atan2(nx, nz).toFixed(3)),
    });
  };

  const handleDeleteSection = (id: string) => {
    const filtered = config.sections.filter((s) => s.id !== id);
    updateConfig({ sections: filtered });
    if (selectedSectionId === id) {
      setSelectedSectionId(filtered[0]?.id ?? null);
    }
  };

  const handleSave = () => {
    onSave(config);
    setSaveFeedback('Saved');
    setTimeout(() => setSaveFeedback(null), 2000);
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(config, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${config.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.stadium.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as StadiumConfig;
        if (parsed && Array.isArray(parsed.sections)) {
          const imported: StadiumConfig = {
            ...parsed,
            id: parsed.id || `imported-${Date.now()}`,
            updatedAt: new Date().toISOString(),
          };
          onChange(imported);
          setSelectedSectionId(imported.sections[0]?.id ?? null);
        }
      } catch {
        // Ignore invalid JSON
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleDragStartTemplate = (
    e: React.DragEvent<HTMLButtonElement>,
    tpl: SectionTemplate
  ) => {
    e.dataTransfer.setData('application/stadiacraft-template', JSON.stringify(tpl));
    e.dataTransfer.effectAllowed = 'copy';
  };

  return (
    <div className="flex flex-col h-full w-full bg-[#0B0F17] text-slate-100 overflow-hidden">
      {/* Workspace Sub-Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 border-b border-white/10 bg-[#111722] shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-1 p-1 bg-[#0B0F17] border border-white/10 rounded-lg">
            <button
              type="button"
              onClick={() => setViewLayout('split')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                viewLayout === 'split'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Split 2D + 3D
            </button>
            <button
              type="button"
              onClick={() => setViewLayout('blueprint')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                viewLayout === 'blueprint'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              2D Blueprint
            </button>
            <button
              type="button"
              onClick={() => setViewLayout('3d')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                viewLayout === '3d'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              3D View
            </button>
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#0B0F17] border border-white/10 rounded-lg">
            <button
              type="button"
              onClick={() => setToolMode('select')}
              className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                toolMode === 'select'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <MousePointer2 className="w-3.5 h-3.5" />
              Select
            </button>
            <button
              type="button"
              onClick={() => setToolMode('draw')}
              className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                toolMode === 'draw'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <PencilRuler className="w-3.5 h-3.5" />
              Draw Section
            </button>
          </div>

          <button
            type="button"
            onClick={() => setAutoFaceCenter((v) => !v)}
            className={`px-2.5 py-1.5 text-xs rounded-md border whitespace-nowrap shrink-0 transition-colors ${
              autoFaceCenter
                ? 'border-sky-500/40 bg-sky-500/10 text-sky-300'
                : 'border-white/10 text-slate-400 hover:text-slate-200'
            }`}
          >
            Auto-Face Field
          </button>

          <button
            type="button"
            onClick={() => setSnapToGrid((v) => !v)}
            className={`flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-md border whitespace-nowrap shrink-0 transition-colors ${
              snapToGrid
                ? 'border-sky-500/40 bg-sky-500/10 text-sky-300'
                : 'border-white/10 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Grid className="w-3.5 h-3.5" />
            Snap
          </button>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="hidden xl:flex items-center gap-2 text-xs text-slate-400 font-mono-tabular">
            <span>{stats.totalSections} sections</span>
            <span aria-hidden="true">·</span>
            <span>{stats.totalCapacity.toLocaleString()} seats</span>
          </div>

          <button
            type="button"
            onClick={() => handleShapeSelect(config.shape, true)}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-[#1A2232] hover:bg-slate-700 border border-white/10 rounded-md whitespace-nowrap shrink-0 transition-colors"
            title="Regenerate full stadium bowl for current shape"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Auto-Generate Bowl
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-[#1A2232] border border-white/10 rounded-md whitespace-nowrap shrink-0 transition-colors"
          >
            <Upload className="w-3.5 h-3.5" />
            Import
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportJson}
            className="hidden"
          />

          <button
            type="button"
            onClick={handleExportJson}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-[#1A2232] border border-white/10 rounded-md whitespace-nowrap shrink-0 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            Export
          </button>

          <button
            type="button"
            onClick={handleSave}
            className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-md whitespace-nowrap shrink-0 transition-colors"
          >
            <Save className="w-3.5 h-3.5" />
            {saveFeedback ? 'Saved' : 'Save Stadium'}
          </button>

          {!embedded && onPreviewBooking && (
            <button
              type="button"
              onClick={() => {
                onSave(config);
                onPreviewBooking(config);
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-sky-600 hover:bg-sky-500 rounded-md whitespace-nowrap shrink-0 transition-colors"
            >
              <Eye className="w-3.5 h-3.5" />
              Test Booking View
            </button>
          )}
        </div>
      </div>

      {/* Main 3-Column Builder Area */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left Sidebar: Drag-and-Drop Palette & Venue Architecture */}
        <aside className="w-72 border-r border-white/10 bg-[#111722] flex flex-col shrink-0 min-h-0">
          <div className="flex border-b border-white/10 p-1.5 gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setLeftTab('palette')}
              className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
                leftTab === 'palette'
                  ? 'bg-[#1D2638] text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Drag Sections
            </button>
            <button
              type="button"
              onClick={() => setLeftTab('venue')}
              className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
                leftTab === 'venue'
                  ? 'bg-[#1D2638] text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Shape & Venue
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-5">
            {leftTab === 'palette' ? (
              <>
                <div>
                  <h3 className="text-xs font-semibold text-slate-300 mb-1">
                    Section Palette
                  </h3>
                  <p className="text-[11px] text-slate-400 mb-3">
                    Drag a block onto the blueprint canvas or click + to place.
                  </p>
                  <div className="space-y-2">
                    {SECTION_TEMPLATES.map((tpl) => {
                      const catColor = config.categories[tpl.category]?.color ?? '#38BDF8';
                      return (
                        <button
                          key={tpl.id}
                          type="button"
                          draggable
                          onDragStart={(e) => handleDragStartTemplate(e, tpl)}
                          onClick={() =>
                            handleAddSectionAt(0, 44, {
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
                            })
                          }
                          className="w-full text-left p-2.5 rounded-lg bg-[#172030] hover:bg-[#1E293B] border border-white/10 transition-colors cursor-grab active:cursor-grabbing group"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-2.5 h-2.5 rounded-xs shrink-0"
                                style={{ backgroundColor: catColor }}
                              />
                              <span className="text-xs font-medium text-slate-100 truncate">
                                {tpl.label}
                              </span>
                            </div>
                            <Plus className="w-3.5 h-3.5 text-slate-400 group-hover:text-amber-400 shrink-0" />
                          </div>
                          <div className="mt-1 text-[11px] text-slate-400 font-mono-tabular">
                            {tpl.subtitle} · Tier {tpl.tier}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* All Sections Quick List */}
                <div className="pt-3 border-t border-white/10">
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-xs font-semibold text-slate-300">
                      Configured Sections ({config.sections.length})
                    </h3>
                    {config.sections.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          updateConfig({ sections: [] });
                          setSelectedSectionId(null);
                        }}
                        className="text-[11px] text-rose-400 hover:text-rose-300"
                      >
                        Clear All
                      </button>
                    )}
                  </div>
                  <div className="space-y-1 max-h-60 overflow-y-auto pr-1">
                    {config.sections.map((s) => {
                      const active = s.id === selectedSectionId;
                      const catColor =
                        s.color || config.categories[s.category]?.color || '#38BDF8';
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => {
                            setSelectedSectionId(s.id);
                            stadium3DRef.current?.focusSection(s.id);
                          }}
                          className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-xs transition-colors ${
                            active
                              ? 'bg-sky-500/20 text-white border border-sky-400/40'
                              : 'text-slate-300 hover:bg-white/5 border border-transparent'
                          }`}
                        >
                          <span className="flex items-center gap-2 truncate">
                            <span
                              className="w-2 h-2 rounded-xs shrink-0"
                              style={{ backgroundColor: catColor }}
                            />
                            <span className="font-mono-tabular font-semibold">{s.code}</span>
                            <span className="text-slate-400 truncate">{s.name}</span>
                          </span>
                          <span className="text-[11px] text-slate-400 font-mono-tabular shrink-0">
                            {getSectionCapacity(s)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            ) : (
              <div className="space-y-4">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Stadium Name
                  </label>
                  <input
                    type="text"
                    value={config.name}
                    onChange={(e) => updateConfig({ name: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs bg-[#0B0F17] border border-white/10 rounded-md text-white focus:outline-none focus:border-sky-400"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Event Title
                  </label>
                  <input
                    type="text"
                    value={config.eventTitle}
                    onChange={(e) => updateConfig({ eventTitle: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs bg-[#0B0F17] border border-white/10 rounded-md text-white focus:outline-none focus:border-sky-400"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Venue City
                    </label>
                    <input
                      type="text"
                      value={config.venueLocation}
                      onChange={(e) => updateConfig({ venueLocation: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-xs bg-[#0B0F17] border border-white/10 rounded-md text-white focus:outline-none focus:border-sky-400"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Event Date
                    </label>
                    <input
                      type="text"
                      value={config.eventDate}
                      onChange={(e) => updateConfig({ eventDate: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-xs bg-[#0B0F17] border border-white/10 rounded-md text-white focus:outline-none focus:border-sky-400"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] text-slate-400 mb-1.5">
                    Stadium Shell Shape
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {SHAPES.map((sh) => (
                      <button
                        key={sh.id}
                        type="button"
                        onClick={() => handleShapeSelect(sh.id, true)}
                        className={`px-2.5 py-1.5 text-xs rounded-md border text-left transition-colors ${
                          config.shape === sh.id
                            ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                            : 'bg-[#0B0F17] border-white/10 text-slate-300 hover:border-white/25'
                        }`}
                      >
                        {sh.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] text-slate-400 mb-1.5">
                    Field / Stage Type
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {EVENTS.map((ev) => (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => handleEventSelect(ev.id)}
                        className={`px-2.5 py-1.5 text-xs rounded-md border text-left transition-colors ${
                          config.eventType === ev.id
                            ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                            : 'bg-[#0B0F17] border-white/10 text-slate-300 hover:border-white/25'
                        }`}
                      >
                        {ev.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] text-slate-400 mb-1.5">
                    Roof Canopy
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {ROOFS.map((rf) => (
                      <button
                        key={rf.id}
                        type="button"
                        onClick={() => updateConfig({ roofType: rf.id })}
                        className={`px-2.5 py-1.5 text-xs rounded-md border text-left transition-colors ${
                          config.roofType === rf.id
                            ? 'bg-slate-700 border-slate-400 text-white'
                            : 'bg-[#0B0F17] border-white/10 text-slate-300 hover:border-white/25'
                        }`}
                      >
                        {rf.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] text-slate-400 mb-1.5">
                    Atmosphere & Lighting
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'night-floodlight', label: 'Night' },
                        { id: 'daylight', label: 'Day' },
                        { id: 'sunset', label: 'Sunset' },
                      ] as { id: LightingMode; label: string }[]
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => updateConfig({ lightingMode: m.id })}
                        className={`px-2 py-1.5 text-xs rounded-md border text-center transition-colors ${
                          config.lightingMode === m.id
                            ? 'bg-slate-700 border-slate-400 text-white'
                            : 'bg-[#0B0F17] border-white/10 text-slate-300 hover:border-white/25'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </aside>

        {/* Center Canvas Viewport: 2D Blueprint + Live 3D Stadium */}
        <main className="flex-1 flex min-w-0 min-h-0 relative">
          {(viewLayout === 'split' || viewLayout === 'blueprint') && (
            <div
              className={`${
                viewLayout === 'split' ? 'w-1/2 border-r border-white/10' : 'w-full'
              } h-full relative`}
            >
              <BlueprintCanvas
                config={config}
                selectedSectionId={selectedSectionId}
                toolMode={toolMode}
                autoFaceCenter={autoFaceCenter}
                snapToGrid={snapToGrid}
                onSelectSection={setSelectedSectionId}
                onUpdateSection={handleUpdateSection}
                onAddSectionAt={handleAddSectionAt}
              />
            </div>
          )}

          {(viewLayout === 'split' || viewLayout === '3d') && (
            <div className={`${viewLayout === 'split' ? 'w-1/2' : 'w-full'} h-full relative`}>
              <StadiumCanvas
                ref={stadium3DRef}
                config={config}
                onSectionClick={(secId) => setSelectedSectionId(secId)}
              />
              <div className="pointer-events-none absolute top-3 left-3 bg-[#0B0F17]/85 border border-white/10 rounded-md px-3 py-1.5 text-[11px] text-slate-300">
                Live 3D Preview · Drag to orbit · Scroll to zoom
              </div>
            </div>
          )}
        </main>

        {/* Right Inspector: Section Geometry & Row Capacity Configurator */}
        <aside className="w-80 border-l border-white/10 bg-[#111722] overflow-y-auto p-4 shrink-0">
          {selectedSection ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
                <div>
                  <h3 className="text-sm font-semibold text-white">
                    {selectedSection.name}
                  </h3>
                  <p className="text-[11px] text-slate-400 font-mono-tabular">
                    Code {selectedSection.code} · {getSectionCapacity(selectedSection)} seats
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => stadium3DRef.current?.focusSection(selectedSection.id)}
                    className="p-1.5 rounded-md bg-[#1A2232] hover:bg-slate-700 text-slate-300"
                    title="Focus section in 3D"
                  >
                    <Eye className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDuplicateSection(selectedSection)}
                    className="p-1.5 rounded-md bg-[#1A2232] hover:bg-slate-700 text-slate-300"
                    title="Duplicate section"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteSection(selectedSection.id)}
                    className="p-1.5 rounded-md bg-[#1A2232] hover:bg-rose-900/60 text-rose-400"
                    title="Delete section"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Identity */}
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Section Name
                  </label>
                  <input
                    type="text"
                    value={selectedSection.name}
                    onChange={(e) =>
                      handleUpdateSection(selectedSection.id, { name: e.target.value })
                    }
                    className="w-full px-2.5 py-1.5 text-xs bg-[#0B0F17] border border-white/10 rounded-md text-white focus:outline-none focus:border-sky-400"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Code</label>
                  <input
                    type="text"
                    value={selectedSection.code}
                    onChange={(e) =>
                      handleUpdateSection(selectedSection.id, { code: e.target.value })
                    }
                    className="w-full px-2.5 py-1.5 text-xs bg-[#0B0F17] border border-white/10 rounded-md text-white font-mono-tabular focus:outline-none focus:border-sky-400"
                  />
                </div>
              </div>

              {/* Tier & Price Category */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Category
                  </label>
                  <select
                    value={selectedSection.category}
                    onChange={(e) => {
                      const cat = e.target.value as SeatCategory;
                      handleUpdateSection(selectedSection.id, {
                        category: cat,
                        price: config.categories[cat]?.price ?? selectedSection.price,
                      });
                    }}
                    className="w-full px-2 py-1.5 text-xs bg-[#0B0F17] border border-white/10 rounded-md text-white focus:outline-none focus:border-sky-400"
                  >
                    {(Object.keys(config.categories) as SeatCategory[]).map((cat) => (
                      <option key={cat} value={cat}>
                        {config.categories[cat].label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Ticket Price ({config.currency})
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={5000}
                    value={selectedSection.price}
                    onChange={(e) =>
                      handleUpdateSection(selectedSection.id, {
                        price: Math.max(0, Number(e.target.value)),
                      })
                    }
                    className="w-full px-2.5 py-1.5 text-xs bg-[#0B0F17] border border-white/10 rounded-md text-white font-mono-tabular focus:outline-none focus:border-sky-400"
                  />
                </div>
              </div>

              {/* Row & Seat Capacity Controls */}
              <div className="pt-3 border-t border-white/10 space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                  <Layers className="w-3.5 h-3.5 text-amber-400" />
                  Row & Seat Capacity
                </div>

                <div>
                  <div className="flex justify-between text-[11px] mb-1">
                    <span className="text-slate-400">Rows</span>
                    <span className="text-slate-200 font-mono-tabular">
                      {selectedSection.rows} rows
                    </span>
                  </div>
                  <input
                    type="range"
                    min={2}
                    max={26}
                    value={selectedSection.rows}
                    onChange={(e) =>
                      handleUpdateSection(selectedSection.id, {
                        rows: Number(e.target.value),
                      })
                    }
                    className="w-full accent-amber-400"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-[11px] mb-1">
                    <span className="text-slate-400">Seats Per Row</span>
                    <span className="text-slate-200 font-mono-tabular">
                      {selectedSection.seatsPerRow} seats
                    </span>
                  </div>
                  <input
                    type="range"
                    min={4}
                    max={40}
                    value={selectedSection.seatsPerRow}
                    onChange={(e) =>
                      handleUpdateSection(selectedSection.id, {
                        seatsPerRow: Number(e.target.value),
                      })
                    }
                    className="w-full accent-amber-400"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-[11px] mb-1">
                    <span className="text-slate-400">Upper Row Fan-Out Taper</span>
                    <span className="text-slate-200 font-mono-tabular">
                      +{selectedSection.rowTaper.toFixed(1)} / row
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1.5}
                    step={0.1}
                    value={selectedSection.rowTaper}
                    onChange={(e) =>
                      handleUpdateSection(selectedSection.id, {
                        rowTaper: Number(e.target.value),
                      })
                    }
                    className="w-full accent-sky-400"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-[11px] mb-1">
                    <span className="text-slate-400">Walkway Aisle Every</span>
                    <span className="text-slate-200 font-mono-tabular">
                      {selectedSection.aisleFrequency === 0
                        ? 'None'
                        : `${selectedSection.aisleFrequency} seats`}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={20}
                    step={1}
                    value={selectedSection.aisleFrequency}
                    onChange={(e) =>
                      handleUpdateSection(selectedSection.id, {
                        aisleFrequency: Number(e.target.value),
                      })
                    }
                    className="w-full accent-sky-400"
                  />
                </div>
              </div>

              {/* 3D Architectural Dimensions */}
              <div className="pt-3 border-t border-white/10 space-y-3">
                <div className="text-xs font-semibold text-slate-200">
                  3D Geometry & Sightline Rake
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-slate-400">Width</span>
                      <span className="font-mono-tabular">{selectedSection.width}m</span>
                    </div>
                    <input
                      type="range"
                      min={8}
                      max={42}
                      value={selectedSection.width}
                      onChange={(e) =>
                        handleUpdateSection(selectedSection.id, {
                          width: Number(e.target.value),
                        })
                      }
                      className="w-full accent-sky-400"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-slate-400">Depth</span>
                      <span className="font-mono-tabular">{selectedSection.depth}m</span>
                    </div>
                    <input
                      type="range"
                      min={5}
                      max={24}
                      value={selectedSection.depth}
                      onChange={(e) =>
                        handleUpdateSection(selectedSection.id, {
                          depth: Number(e.target.value),
                        })
                      }
                      className="w-full accent-sky-400"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-[11px] mb-1">
                    <span className="text-slate-400">Arc Curvature</span>
                    <span className="font-mono-tabular">
                      {Math.round(selectedSection.curvature * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={selectedSection.curvature}
                    onChange={(e) =>
                      handleUpdateSection(selectedSection.id, {
                        curvature: Number(e.target.value),
                      })
                    }
                    className="w-full accent-sky-400"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-slate-400">Elevation</span>
                      <span className="font-mono-tabular">
                        {selectedSection.baseElevation.toFixed(1)}m
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={18}
                      step={0.5}
                      value={selectedSection.baseElevation}
                      onChange={(e) =>
                        handleUpdateSection(selectedSection.id, {
                          baseElevation: Number(e.target.value),
                        })
                      }
                      className="w-full accent-sky-400"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-slate-400">Rake Slope</span>
                      <span className="font-mono-tabular">{selectedSection.slopeAngle}°</span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={40}
                      value={selectedSection.slopeAngle}
                      onChange={(e) =>
                        handleUpdateSection(selectedSection.id, {
                          slopeAngle: Number(e.target.value),
                        })
                      }
                      className="w-full accent-sky-400"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-[11px] mb-1">
                    <span className="text-slate-400">Pre-Sold Demo Occupancy</span>
                    <span className="font-mono-tabular">
                      {Math.round(selectedSection.demoOccupancy * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={0.9}
                    step={0.05}
                    value={selectedSection.demoOccupancy}
                    onChange={(e) =>
                      handleUpdateSection(selectedSection.id, {
                        demoOccupancy: Number(e.target.value),
                      })
                    }
                    className="w-full accent-amber-400"
                  />
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-white mb-1">
                  Ticket Categories & Pricing
                </h3>
                <p className="text-xs text-slate-400">
                  Click any section on the blueprint or 3D view to customize its rows, seat capacity, and geometry.
                </p>
              </div>

              <div className="space-y-2.5">
                {(Object.keys(config.categories) as SeatCategory[]).map((cat) => {
                  const meta = config.categories[cat];
                  return (
                    <div
                      key={cat}
                      className="p-2.5 rounded-lg bg-[#0B0F17] border border-white/10 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <input
                            type="color"
                            value={meta.color}
                            onChange={(e) => {
                              updateConfig({
                                categories: {
                                  ...config.categories,
                                  [cat]: { ...meta, color: e.target.value },
                                },
                              });
                            }}
                            className="w-5 h-5 rounded cursor-pointer bg-transparent border-0"
                          />
                          <span className="text-xs font-medium text-slate-200">
                            {meta.label}
                          </span>
                        </div>
                        <span className="text-xs font-mono-tabular text-amber-300">
                          {formatCurrency(meta.price, config.currency)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
