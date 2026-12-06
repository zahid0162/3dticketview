import { useEffect, useMemo, useRef, useState } from 'react';
import { AdminBuilder } from './components/AdminBuilder';
import { EmbedDocsView } from './components/EmbedDocsView';
import { StadiumCanvasHandle } from './components/StadiumCanvas';
import { TicketBookingView } from './components/TicketBookingView';
import {
  DEFAULT_CATEGORIES,
  generateBowlSections,
  getStoredActiveStadiumId,
  getSuggestedRoofForShape,
  loadSavedStadiums,
  saveStadiumList,
  setStoredActiveStadiumId,
} from './data/presets';
import { registerGlobalStadiumSDK } from './embed/Stadium3DSDK';
import {
  BookingSummary,
  EventType,
  StadiumConfig,
  StadiumShape,
} from './types/stadium';

type AppPage = 'booking' | 'admin' | 'embed';

export default function App() {
  const [stadiums, setStadiums] = useState<StadiumConfig[]>(() => loadSavedStadiums());
  const [activeId, setActiveId] = useState<string>(() => getStoredActiveStadiumId());
  const [page, setPage] = useState<AppPage>('booking');
  const [showNewModal, setShowNewModal] = useState(false);
  const [newName, setNewName] = useState('Horizon Grand Arena');
  const [newShape, setNewShape] = useState<StadiumShape>('oval');
  const [newEvent, setNewEvent] = useState<EventType>('football');
  const [embedConfig, setEmbedConfig] = useState<StadiumConfig | null>(null);
  const viewerHandleRef = useRef<StadiumCanvasHandle | null>(null);

  // Detect URL embed mode: ?embed=viewer or ?embed=admin
  const embedParams = useMemo(() => {
    if (typeof window === 'undefined') {
      return { mode: null, stadiumId: null, hideCheckout: false };
    }
    const sp = new URLSearchParams(window.location.search);
    return {
      mode: sp.get('embed') as 'viewer' | 'admin' | null,
      stadiumId: sp.get('stadiumId'),
      hideCheckout: sp.get('hideCheckout') === '1',
    };
  }, []);

  useEffect(() => {
    registerGlobalStadiumSDK();
  }, []);

  // Bidirectional postMessage bridge for iframe embeds (sdk.js)
  useEffect(() => {
    if (!embedParams.mode) return;

    const onMessage = (event: MessageEvent) => {
      const data = event.data;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'STADIUM3D_SET_CONFIG' && data.config) {
        setEmbedConfig(data.config as StadiumConfig);
      } else if (data.type === 'STADIUM3D_FOCUS_SECTION' && data.sectionId) {
        viewerHandleRef.current?.focusSection(String(data.sectionId));
      } else if (data.type === 'STADIUM3D_SET_CAMERA' && data.preset) {
        viewerHandleRef.current?.setCameraPreset(data.preset);
      } else if (data.type === 'STADIUM3D_PREVIEW_SEAT' && data.seat) {
        viewerHandleRef.current?.previewFromSeat(data.seat);
      } else if (data.type === 'STADIUM3D_EXIT_SEAT_VIEW') {
        viewerHandleRef.current?.exitSeatView();
      }
    };

    window.addEventListener('message', onMessage);
    if (window.parent !== window) {
      window.parent.postMessage({ type: 'STADIUM3D_READY', mode: embedParams.mode }, '*');
    }
    return () => window.removeEventListener('message', onMessage);
  }, [embedParams.mode]);

  const activeStadium = useMemo(() => {
    if (embedParams.mode && embedConfig) return embedConfig;
    const targetId = embedParams.stadiumId || activeId;
    return stadiums.find((s) => s.id === targetId) ?? stadiums[0];
  }, [stadiums, activeId, embedParams.stadiumId, embedParams.mode, embedConfig]);

  const handleSelectStadium = (id: string) => {
    setActiveId(id);
    setStoredActiveStadiumId(id);
  };

  const handleUpdateDraft = (next: StadiumConfig) => {
    setStadiums((prev) => prev.map((s) => (s.id === next.id ? next : s)));
  };

  const handleSaveStadium = (cfg: StadiumConfig) => {
    setStadiums((prev) => {
      const exists = prev.some((s) => s.id === cfg.id);
      const nextList = exists
        ? prev.map((s) => (s.id === cfg.id ? cfg : s))
        : [cfg, ...prev];
      saveStadiumList(nextList);
      return nextList;
    });
    setActiveId(cfg.id);
    setStoredActiveStadiumId(cfg.id);

    if (embedParams.mode === 'admin' && window.parent !== window) {
      window.parent.postMessage({ type: 'STADIUM3D_SAVE', config: cfg }, '*');
    }
  };

  const handleBookingComplete = (
    summary: BookingSummary,
    updatedConfig: StadiumConfig
  ) => {
    handleSaveStadium(updatedConfig);
    if (embedParams.mode === 'viewer' && window.parent !== window) {
      window.parent.postMessage(
        { type: 'STADIUM3D_BOOKING_COMPLETE', summary, config: updatedConfig },
        '*'
      );
    }
  };

  const handleCreateNewStadium = (e: React.FormEvent) => {
    e.preventDefault();
    const created: StadiumConfig = {
      id: `stadium-${Date.now()}`,
      name: newName.trim() || 'Custom Stadium',
      venueLocation: 'Custom Venue',
      eventTitle: `${newName.trim() || 'Custom Stadium'} Opening Night`,
      eventDate: 'Sat, Jan 30 · 20:00',
      currency: 'USD',
      shape: newShape,
      eventType: newEvent,
      roofType: getSuggestedRoofForShape(newShape),
      lightingMode: 'night-floodlight',
      fieldScale: 1,
      categories: structuredClone(DEFAULT_CATEGORIES),
      sections: generateBowlSections(newShape, newEvent),
      occupiedSeats: [],
      updatedAt: new Date().toISOString(),
    };
    const nextList = [created, ...stadiums];
    setStadiums(nextList);
    saveStadiumList(nextList);
    setActiveId(created.id);
    setStoredActiveStadiumId(created.id);
    setShowNewModal(false);
    setPage('admin');
  };

  // Pure Iframe Embed Mode (Zero Chrome)
  if (embedParams.mode === 'viewer') {
    return (
      <div className="h-screen w-screen overflow-hidden bg-[#0B0F17]">
        <TicketBookingView
          config={activeStadium}
          embedded
          hideCheckout={embedParams.hideCheckout}
          externalHandleRef={viewerHandleRef}
          onSeatSelectionChange={(seats) => {
            if (window.parent !== window) {
              window.parent.postMessage({ type: 'STADIUM3D_SEAT_SELECT', seats }, '*');
            }
          }}
          onBookingComplete={(summary, updatedConfig) => {
            setEmbedConfig(updatedConfig);
            handleBookingComplete(summary, updatedConfig);
          }}
        />
      </div>
    );
  }

  if (embedParams.mode === 'admin') {
    return (
      <div className="h-screen w-screen overflow-hidden bg-[#0B0F17]">
        <AdminBuilder
          config={activeStadium}
          embedded
          onChange={(next) => {
            setEmbedConfig(next);
            handleUpdateDraft(next);
            if (window.parent !== window) {
              window.parent.postMessage({ type: 'STADIUM3D_CHANGE', config: next }, '*');
            }
          }}
          onSave={(saved) => {
            setEmbedConfig(saved);
            handleSaveStadium(saved);
          }}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden bg-[#0B0F17] text-[#F3F6FB]">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="flex items-center justify-between gap-8 px-6 py-3 border-b border-white/10 bg-[#0E141F] shrink-0">
        {/* Zone 1: Single text wordmark */}
        <button
          type="button"
          onClick={() => setPage('booking')}
          className="text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 font-display"
        >
          StadiaCraft
        </button>

        {/* Zone 2: Clean single-line text links */}
        <nav className="flex items-center gap-6 text-sm font-medium">
          <button
            type="button"
            onClick={() => setPage('booking')}
            className={`whitespace-nowrap shrink-0 pb-0.5 border-b-2 transition-colors ${
              page === 'booking'
                ? 'text-white border-amber-400'
                : 'text-slate-400 border-transparent hover:text-slate-100'
            }`}
          >
            Ticket Booking
          </button>
          <button
            type="button"
            onClick={() => setPage('admin')}
            className={`whitespace-nowrap shrink-0 pb-0.5 border-b-2 transition-colors ${
              page === 'admin'
                ? 'text-white border-amber-400'
                : 'text-slate-400 border-transparent hover:text-slate-100'
            }`}
          >
            Stadium Builder
          </button>
          <button
            type="button"
            onClick={() => setPage('embed')}
            className={`whitespace-nowrap shrink-0 pb-0.5 border-b-2 transition-colors ${
              page === 'embed'
                ? 'text-white border-amber-400'
                : 'text-slate-400 border-transparent hover:text-slate-100'
            }`}
          >
            Embed SDK
          </button>
          <button
            type="button"
            onClick={() => setShowNewModal(true)}
            className="whitespace-nowrap shrink-0 pb-0.5 border-b-2 border-transparent text-slate-400 hover:text-slate-100 transition-colors"
          >
            New Stadium
          </button>
        </nav>

        {/* Zone 3: 1 primary CTA */}
        <div className="flex items-center shrink-0">
          {page === 'admin' ? (
            <button
              type="button"
              onClick={() => {
                handleSaveStadium(activeStadium);
                setPage('booking');
              }}
              className="px-4 py-2 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Book Seats View
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setPage('admin')}
              className="px-4 py-2 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Design Stadium
            </button>
          )}
        </div>
      </header>

      {/* Main Page Content */}
      <div className="flex-1 min-h-0 overflow-hidden">
        {page === 'booking' && (
          <TicketBookingView
            config={activeStadium}
            stadiumList={stadiums}
            onSwitchStadium={handleSelectStadium}
            onBookingComplete={handleBookingComplete}
          />
        )}

        {page === 'admin' && (
          <AdminBuilder
            config={activeStadium}
            onChange={handleUpdateDraft}
            onSave={handleSaveStadium}
            onPreviewBooking={() => setPage('booking')}
          />
        )}

        {page === 'embed' && <EmbedDocsView activeConfig={activeStadium} />}
      </div>

      {/* Create New Custom Stadium Modal */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form
            onSubmit={handleCreateNewStadium}
            className="w-full max-w-md bg-[#111722] border border-white/15 rounded-xl p-6 space-y-4 shadow-2xl"
          >
            <h2 className="text-lg font-semibold text-white">Create New Stadium</h2>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Stadium Name</label>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#0B0F17] border border-white/15 rounded-lg text-white focus:outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Bowl Shape</label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    ['oval', 'Oval'],
                    ['rectangle', 'Rectangle'],
                    ['horseshoe', 'Horseshoe'],
                    ['octagon', 'Octagon'],
                    ['amphitheater', 'Amphitheater'],
                  ] as [StadiumShape, string][]
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setNewShape(id)}
                    className={`px-2.5 py-2 text-xs rounded-lg border transition-colors ${
                      newShape === id
                        ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                        : 'bg-[#0B0F17] border-white/10 text-slate-300'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Center Surface</label>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ['football', 'Football Pitch'],
                    ['cricket', 'Cricket Oval'],
                    ['basketball', 'Basketball Court'],
                    ['concert', 'Concert Stage'],
                    ['baseball', 'Baseball Diamond'],
                  ] as [EventType, string][]
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setNewEvent(id)}
                    className={`px-2.5 py-2 text-xs rounded-lg border transition-colors ${
                      newEvent === id
                        ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                        : 'bg-[#0B0F17] border-white/10 text-slate-300'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="px-4 py-2 text-xs font-medium text-slate-300 hover:text-white bg-[#0B0F17] border border-white/10 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg"
              >
                Open in Builder
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
