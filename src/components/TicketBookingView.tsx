import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  Eye,
  RotateCcw,
  ShoppingBag,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { CameraPreset, HoverPayload } from '../three/Stadium3DEngine';
import {
  BookingSummary,
  SeatCategory,
  SelectedSeat,
  StadiumConfig,
} from '../types/stadium';
import {
  computeSectionSeats,
  formatCurrency,
  getStadiumStats,
} from '../utils/seatMath';
import { StadiumCanvas, StadiumCanvasHandle } from './StadiumCanvas';

interface TicketBookingViewProps {
  config: StadiumConfig;
  stadiumList?: StadiumConfig[];
  onSwitchStadium?: (stadiumId: string) => void;
  onSeatSelectionChange?: (seats: SelectedSeat[]) => void;
  onBookingComplete?: (summary: BookingSummary, updatedConfig: StadiumConfig) => void;
  embedded?: boolean;
  hideCheckout?: boolean;
  /** External imperative ref bridge for Embed SDK */
  externalHandleRef?: React.MutableRefObject<StadiumCanvasHandle | null>;
}

export function TicketBookingView({
  config,
  stadiumList,
  onSwitchStadium,
  onSeatSelectionChange,
  onBookingComplete,
  embedded = false,
  hideCheckout = false,
  externalHandleRef,
}: TicketBookingViewProps) {
  const canvasRef = useRef<StadiumCanvasHandle | null>(null);
  const [selectedSeats, setSelectedSeats] = useState<SelectedSeat[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [hoverInfo, setHoverInfo] = useState<HoverPayload | null>(null);
  const [seatViewActive, setSeatViewActive] = useState<SelectedSeat | null>(null);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [buyerName, setBuyerName] = useState('');
  const [buyerEmail, setBuyerEmail] = useState('');
  const [confirmedReceipt, setConfirmedReceipt] = useState<BookingSummary | null>(null);

  const stats = useMemo(() => getStadiumStats(config), [config]);

  const selectedKeys = useMemo(
    () => new Set(selectedSeats.map((s) => s.seatKey)),
    [selectedSeats]
  );

  // Sync external handle ref for SDK methods
  useEffect(() => {
    if (externalHandleRef) {
      externalHandleRef.current = canvasRef.current;
    }
  });

  // Reset selected seats if stadium ID changes
  useEffect(() => {
    setSelectedSeats([]);
    setSeatViewActive(null);
    setConfirmedReceipt(null);
  }, [config.id]);

  // Keyboard shortcut H to toggle HUD dock
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key.toLowerCase() === 'h' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'SELECT'
      ) {
        setDockCollapsed((c) => !c);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const updateSelection = (next: SelectedSeat[]) => {
    setSelectedSeats(next);
    onSeatSelectionChange?.(next);
  };

  const handleSeatClick = (seat: SelectedSeat) => {
    setConfirmedReceipt(null);
    const exists = selectedSeats.some((s) => s.seatKey === seat.seatKey);
    if (exists) {
      updateSelection(selectedSeats.filter((s) => s.seatKey !== seat.seatKey));
    } else {
      if (selectedSeats.length >= 10) return; // Max 10 tickets per order
      updateSelection([...selectedSeats, seat]);
    }
  };

  const handleFindBestPair = () => {
    const occupiedSet = new Set(config.occupiedSeats || []);
    const targetCat = categoryFilter !== 'all' ? categoryFilter : null;

    // Prefer Tier 1 middle rows
    for (const sec of config.sections) {
      if (targetCat && sec.category !== targetCat) continue;
      const seats = computeSectionSeats(sec, config, occupiedSet);
      for (let i = 0; i < seats.length - 1; i++) {
        const a = seats[i];
        const b = seats[i + 1];
        if (
          !a.occupied &&
          !b.occupied &&
          a.row === b.row &&
          b.seatNumber === a.seatNumber + 1 &&
          a.row >= Math.min(3, sec.rows)
        ) {
          const lookTarget: [number, number, number] =
            config.eventType === 'concert' ? [0, 3, -15] : [0, 0.5, 0];
          const pair: SelectedSeat[] = [a, b].map((s) => ({
            seatKey: s.seatKey,
            sectionId: s.sectionId,
            sectionCode: s.sectionCode,
            sectionName: s.sectionName,
            tier: s.tier,
            row: s.row,
            rowLabel: s.rowLabel,
            seatNumber: s.seatNumber,
            category: s.category,
            price: s.price,
            worldPosition: [s.worldX, s.worldY, s.worldZ],
            lookAtTarget: lookTarget,
          }));
          updateSelection(pair);
          canvasRef.current?.focusSection(sec.id);
          setDrawerOpen(true);
          return;
        }
      }
    }
  };

  const subtotal = useMemo(
    () => selectedSeats.reduce((acc, s) => acc + s.price, 0),
    [selectedSeats]
  );
  const serviceFee = Math.round(subtotal * 0.08);
  const total = subtotal + serviceFee;

  const handleCheckout = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedSeats.length === 0) return;

    const newOccupied = Array.from(
      new Set([
        ...(config.occupiedSeats || []),
        ...selectedSeats.map((s) => s.seatKey),
      ])
    );

    const updatedConfig: StadiumConfig = {
      ...config,
      occupiedSeats: newOccupied,
      updatedAt: new Date().toISOString(),
    };

    const summary: BookingSummary = {
      stadiumId: config.id,
      stadiumName: config.name,
      eventTitle: config.eventTitle,
      buyerName: buyerName.trim() || 'Guest Ticket Holder',
      buyerEmail: buyerEmail.trim() || 'tickets@stadiacraft.app',
      seats: selectedSeats,
      subtotal,
      serviceFee,
      total,
      currency: config.currency,
      bookedAt: new Date().toISOString(),
    };

    setConfirmedReceipt(summary);
    updateSelection([]);
    onBookingComplete?.(summary, updatedConfig);
  };

  return (
    <div className="relative w-full h-full bg-[#0B0F17] overflow-hidden select-none">
      {/* Unobstructed 3D Stadium Viewport */}
      <StadiumCanvas
        ref={canvasRef}
        config={config}
        selectedSeatKeys={selectedKeys}
        activeCategoryFilter={categoryFilter}
        onSeatClick={handleSeatClick}
        onHover={setHoverInfo}
        onSeatViewChange={setSeatViewActive}
      />

      {/* Top-Left Event Header Card (Solid dark surface, no backdrop-blur over WebGL) */}
      <div className="absolute top-4 left-4 z-10 max-w-md bg-[#111722]/95 border border-white/10 rounded-lg px-4 py-3 shadow-lg">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-white truncate">
              {config.eventTitle || config.name}
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400">
              <span className="text-slate-300">{config.name}</span>
              <span aria-hidden="true">·</span>
              <span>{config.eventDate}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular text-emerald-400">
                {stats.availableCount.toLocaleString()} seats open
              </span>
            </div>
          </div>

          {!embedded && stadiumList && stadiumList.length > 1 && onSwitchStadium && (
            <select
              value={config.id}
              onChange={(e) => onSwitchStadium(e.target.value)}
              aria-label="Select stadium"
              className="px-2 py-1 text-xs bg-[#0B0F17] border border-white/15 rounded-md text-slate-200 focus:outline-none focus:border-amber-400 shrink-0"
            >
              {stadiumList.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.name}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Top-Center Sightline View Banner when inspecting from a seat */}
      {seatViewActive && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 z-10 flex items-center gap-3 bg-[#111722]/95 border border-amber-400/50 rounded-lg px-4 py-2 shadow-lg">
          <Eye className="w-4 h-4 text-amber-400 shrink-0" />
          <span className="text-xs font-medium text-white whitespace-nowrap">
            Sightline View · Sec {seatViewActive.sectionCode} · Row {seatViewActive.rowLabel} · Seat{' '}
            {seatViewActive.seatNumber}
          </span>
          <button
            type="button"
            onClick={() => canvasRef.current?.exitSeatView()}
            className="px-2.5 py-1 text-xs font-semibold bg-amber-400 hover:bg-amber-300 text-slate-950 rounded-md whitespace-nowrap transition-colors"
          >
            Exit Seat View
          </button>
        </div>
      )}

      {/* Top-Right Compact Cart Button */}
      {!hideCheckout && (
        <div className="absolute top-4 right-4 z-10 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setDrawerOpen((o) => !o)}
            className="flex items-center gap-2.5 px-4 py-2.5 rounded-lg bg-[#111722]/95 hover:bg-[#192233] border border-white/15 text-sm font-medium text-white shadow-lg transition-colors whitespace-nowrap"
          >
            <ShoppingBag className="w-4 h-4 text-amber-400" />
            <span>Tickets</span>
            <span className="font-mono-tabular text-xs px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 font-semibold">
              {selectedSeats.length}
            </span>
            {selectedSeats.length > 0 && (
              <span className="font-mono-tabular text-xs text-slate-300">
                {formatCurrency(subtotal, config.currency)}
              </span>
            )}
          </button>
        </div>
      )}

      {/* Floating Cursor Tooltip on 3D Hover */}
      {hoverInfo && (hoverInfo.seat || hoverInfo.sectionName) && !drawerOpen && (
        <div
          className="pointer-events-none fixed z-30 bg-[#0B0F17]/95 border border-white/15 rounded-lg px-3 py-2 text-xs shadow-xl"
          style={{
            left: Math.min(window.innerWidth - 230, hoverInfo.clientX + 14),
            top: Math.max(12, hoverInfo.clientY - 56),
          }}
        >
          {hoverInfo.seat ? (
            <div className="space-y-0.5">
              <div className="font-semibold text-white">
                {hoverInfo.seat.sectionName} ({hoverInfo.seat.sectionCode})
              </div>
              <div className="text-slate-300 font-mono-tabular">
                Row {hoverInfo.seat.rowLabel} · Seat {hoverInfo.seat.seatNumber}
              </div>
              <div className="flex items-center gap-2 pt-0.5">
                <span className="font-mono-tabular font-semibold text-amber-300">
                  {formatCurrency(hoverInfo.seat.price, config.currency)}
                </span>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span
                  className={
                    hoverInfo.seat.occupied ? 'text-rose-400' : 'text-emerald-400'
                  }
                >
                  {hoverInfo.seat.occupied ? 'Sold' : 'Available — Click to select'}
                </span>
              </div>
            </div>
          ) : (
            <div>
              <div className="font-semibold text-white">
                {hoverInfo.sectionName} ({hoverInfo.sectionCode})
              </div>
              <div className="text-slate-400">Click to zoom into section seats</div>
            </div>
          )}
        </div>
      )}

      {/* Collapsible Bottom Control Dock */}
      <div
        className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-10 w-[min(940px,94vw)] transition-transform duration-200 ${
          dockCollapsed ? 'translate-y-[calc(100%+20px)]' : 'translate-y-0'
        }`}
      >
        <div className="flex justify-center mb-1.5">
          <button
            type="button"
            onClick={() => setDockCollapsed((c) => !c)}
            className="flex items-center gap-1.5 px-3 py-1 text-[11px] font-medium text-slate-300 bg-[#111722]/95 border border-white/10 rounded-md hover:text-white transition-colors"
          >
            {dockCollapsed ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                Show Controls
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                Hide Controls
              </>
            )}
          </button>
        </div>

        <div className="bg-[#111722]/95 border border-white/10 rounded-xl px-4 py-2.5 shadow-2xl flex flex-wrap items-center justify-between gap-3">
          {/* Camera Angles */}
          <div className="flex items-center gap-1">
            <Compass className="w-3.5 h-3.5 text-slate-400 mr-1" />
            {(
              [
                { id: 'overview', label: 'Bowl' },
                { id: 'sideline', label: 'Sideline' },
                { id: 'endzone', label: 'Endzone' },
                { id: 'topdown', label: 'Top' },
              ] as { id: CameraPreset; label: string }[]
            ).map((cam) => (
              <button
                key={cam.id}
                type="button"
                onClick={() => canvasRef.current?.setCameraPreset(cam.id)}
                className="px-2.5 py-1 text-xs font-medium text-slate-300 hover:text-white hover:bg-white/10 rounded-md whitespace-nowrap transition-colors"
              >
                {cam.label}
              </button>
            ))}
          </div>

          {/* Tier Price Filters */}
          <div className="flex items-center gap-1 bg-[#0B0F17] border border-white/10 rounded-lg p-0.5">
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className={`px-2.5 py-1 text-xs rounded-md whitespace-nowrap transition-colors ${
                categoryFilter === 'all'
                  ? 'bg-slate-800 text-white font-medium'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              All ({formatCurrency(stats.minPrice, config.currency)}+)
            </button>
            {(['vip', 'premium', 'standard', 'economy'] as SeatCategory[]).map((cat) => {
              const meta = config.categories[cat];
              if (!meta) return null;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md whitespace-nowrap transition-colors ${
                    categoryFilter === cat
                      ? 'bg-slate-800 text-white font-medium'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-xs shrink-0"
                    style={{ backgroundColor: meta.color }}
                  />
                  <span>{meta.label.split(' ')[0]}</span>
                </button>
              );
            })}
          </div>

          {/* Section Jump & Auto-Best Pair */}
          <div className="flex items-center gap-2">
            <select
              defaultValue=""
              onChange={(e) => {
                if (e.target.value) {
                  canvasRef.current?.focusSection(e.target.value);
                  e.target.value = '';
                }
              }}
              aria-label="Jump to section"
              className="px-2.5 py-1.5 text-xs bg-[#0B0F17] border border-white/10 rounded-md text-slate-200 focus:outline-none focus:border-amber-400"
            >
              <option value="" disabled>
                Jump to Section...
              </option>
              {config.sections.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} · {s.name} ({formatCurrency(s.price, config.currency)})
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleFindBestPair}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-amber-400 hover:bg-amber-300 text-slate-950 rounded-md whitespace-nowrap transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Best 2 Seats
            </button>
          </div>
        </div>
      </div>

      {/* Collapsed Dock Restore Button */}
      {dockCollapsed && (
        <button
          type="button"
          onClick={() => setDockCollapsed(false)}
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-10 flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-slate-200 bg-[#111722]/95 border border-white/15 rounded-lg shadow-lg"
        >
          <ChevronUp className="w-3.5 h-3.5" />
          Show Controls
        </button>
      )}

      {/* Slide-Over Selected Tickets & Checkout Drawer */}
      {drawerOpen && (
        <aside className="absolute top-0 right-0 bottom-0 z-20 w-96 max-w-full bg-[#111722] border-l border-white/10 flex flex-col shadow-2xl">
          <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
            <div>
              <h3 className="text-base font-semibold text-white">Your Tickets</h3>
              <p className="text-xs text-slate-400">
                Click any seat in 3D to add or remove
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/10"
              aria-label="Close ticket drawer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {confirmedReceipt ? (
              <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-3">
                <div className="flex items-center gap-2 text-emerald-300 font-semibold text-sm">
                  <CheckCircle2 className="w-4 h-4" />
                  Booking Confirmed
                </div>
                <p className="text-xs text-slate-300">
                  {confirmedReceipt.seats.length} ticket(s) reserved for{' '}
                  <span className="font-medium text-white">
                    {confirmedReceipt.buyerName}
                  </span>
                  . Those seats are now marked as sold in the 3D stadium.
                </p>
                <div className="pt-2 border-t border-emerald-500/20 text-xs font-mono-tabular text-slate-200 space-y-1">
                  {confirmedReceipt.seats.map((s) => (
                    <div key={s.seatKey} className="flex justify-between">
                      <span>
                        Sec {s.sectionCode} · Row {s.rowLabel} · Seat {s.seatNumber}
                      </span>
                      <span>{formatCurrency(s.price, confirmedReceipt.currency)}</span>
                    </div>
                  ))}
                  <div className="flex justify-between pt-2 font-semibold text-emerald-300">
                    <span>Total Paid</span>
                    <span>
                      {formatCurrency(confirmedReceipt.total, confirmedReceipt.currency)}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmedReceipt(null)}
                  className="w-full py-2 text-xs font-medium bg-[#0B0F17] border border-white/10 rounded-md text-slate-200 hover:bg-slate-900"
                >
                  Select More Seats
                </button>
              </div>
            ) : selectedSeats.length === 0 ? (
              <div className="py-12 text-center space-y-3">
                <p className="text-sm text-slate-300 font-medium">No seats selected yet</p>
                <p className="text-xs text-slate-400 max-w-xs mx-auto">
                  Click a stadium section to zoom in, then click any available 3D seat to reserve it or preview its sightline.
                </p>
                <button
                  type="button"
                  onClick={handleFindBestPair}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-amber-400 text-slate-950 rounded-md hover:bg-amber-300"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Find Best 2 Seats
                </button>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-400">
                    {selectedSeats.length} of 10 max seats selected
                  </span>
                  <button
                    type="button"
                    onClick={() => updateSelection([])}
                    className="flex items-center gap-1 text-xs text-rose-400 hover:text-rose-300"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Clear
                  </button>
                </div>

                <div className="space-y-2">
                  {selectedSeats.map((seat) => (
                    <div
                      key={seat.seatKey}
                      className="p-3 rounded-lg bg-[#0B0F17] border border-white/10 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white truncate">
                          {seat.sectionName} ({seat.sectionCode})
                        </div>
                        <div className="text-xs text-slate-400 font-mono-tabular">
                          Row {seat.rowLabel} · Seat {seat.seatNumber} · Tier {seat.tier}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-xs font-mono-tabular font-semibold text-amber-300">
                          {formatCurrency(seat.price, config.currency)}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            canvasRef.current?.previewFromSeat(seat);
                            setDrawerOpen(false);
                          }}
                          className="p-1.5 rounded bg-[#1A2232] hover:bg-sky-600 text-slate-200 transition-colors"
                          title="Preview 3D sightline from this seat"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateSelection(
                              selectedSeats.filter((s) => s.seatKey !== seat.seatKey)
                            )
                          }
                          className="p-1.5 rounded bg-[#1A2232] hover:bg-rose-900/60 text-slate-400 hover:text-rose-300 transition-colors"
                          title="Remove seat"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <form onSubmit={handleCheckout} className="pt-4 border-t border-white/10 space-y-3">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Ticket Holder Name
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Alex Morgan"
                      value={buyerName}
                      onChange={(e) => setBuyerName(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-[#0B0F17] border border-white/10 rounded-md text-white focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Confirmation Email
                    </label>
                    <input
                      type="email"
                      required
                      placeholder="alex@example.com"
                      value={buyerEmail}
                      onChange={(e) => setBuyerEmail(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-[#0B0F17] border border-white/10 rounded-md text-white focus:outline-none focus:border-amber-400"
                    />
                  </div>

                  <div className="pt-2 space-y-1.5 text-xs font-mono-tabular">
                    <div className="flex justify-between text-slate-400">
                      <span>Subtotal</span>
                      <span>{formatCurrency(subtotal, config.currency)}</span>
                    </div>
                    <div className="flex justify-between text-slate-400">
                      <span>Booking Fee (8%)</span>
                      <span>{formatCurrency(serviceFee, config.currency)}</span>
                    </div>
                    <div className="flex justify-between text-sm font-semibold text-white pt-1.5 border-t border-white/10">
                      <span>Total</span>
                      <span className="text-amber-300">
                        {formatCurrency(total, config.currency)}
                      </span>
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="w-full py-2.5 text-xs font-semibold bg-amber-400 hover:bg-amber-300 text-slate-950 rounded-lg transition-colors"
                  >
                    Confirm & Reserve Seats
                  </button>
                </form>
              </>
            )}
          </div>
        </aside>
      )}
    </div>
  );
}
