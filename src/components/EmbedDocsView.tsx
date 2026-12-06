import { useEffect, useRef, useState } from 'react';
import { Check, Code2, Copy, Play, Square } from 'lucide-react';
import {
  AdminEmbedHandle,
  Stadium3DSDK,
  ViewerEmbedHandle,
} from '../embed/Stadium3DSDK';
import { StadiumConfig } from '../types/stadium';

interface EmbedDocsViewProps {
  activeConfig: StadiumConfig;
}

export function EmbedDocsView({ activeConfig }: EmbedDocsViewProps) {
  const [embedTab, setEmbedTab] = useState<'viewer' | 'admin' | 'iframe'>('viewer');
  const [copied, setCopied] = useState(false);

  // Live Sandbox State
  const sandboxHostRef = useRef<HTMLDivElement | null>(null);
  const activeHandleRef = useRef<ViewerEmbedHandle | AdminEmbedHandle | null>(null);
  const [mountedKind, setMountedKind] = useState<'none' | 'viewer' | 'admin'>('none');
  const [eventLog, setEventLog] = useState<string[]>([]);

  const pushLog = (msg: string) => {
    setEventLog((prev) => [`${new Date().toLocaleTimeString()} · ${msg}`, ...prev].slice(0, 12));
  };

  const unmountSandbox = () => {
    if (activeHandleRef.current) {
      activeHandleRef.current.destroy();
      activeHandleRef.current = null;
    }
    setMountedKind('none');
  };

  useEffect(() => {
    return () => {
      activeHandleRef.current?.destroy();
    };
  }, []);

  const mountLiveSandbox = (kind: 'viewer' | 'admin') => {
    unmountSandbox();
    const el = sandboxHostRef.current;
    if (!el) return;

    if (kind === 'viewer') {
      const handle = Stadium3DSDK.mountViewer(el, {
        config: activeConfig,
        onSeatSelect: (seats) => {
          pushLog(
            `onSeatSelect: ${seats.length} seat(s) [${seats
              .map((s) => `${s.sectionCode}-${s.rowLabel}${s.seatNumber}`)
              .join(', ')}]`
          );
        },
        onBookingComplete: (summary) => {
          pushLog(
            `onBookingComplete: ${summary.seats.length} ticket(s) reserved ($${summary.total})`
          );
        },
      });
      activeHandleRef.current = handle;
      setMountedKind('viewer');
      pushLog(`Mounted Stadium3D.mountViewer() for "${activeConfig.name}"`);
    } else {
      const handle = Stadium3DSDK.mountAdmin(el, {
        config: activeConfig,
        onChange: (cfg) => {
          pushLog(`onChange: ${cfg.sections.length} sections`);
        },
        onSave: (cfg) => {
          pushLog(`onSave: saved "${cfg.name}" (${cfg.sections.length} sections)`);
        },
      });
      activeHandleRef.current = handle;
      setMountedKind('admin');
      pushLog(`Mounted Stadium3D.mountAdmin() for "${activeConfig.name}"`);
    }
  };

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://your-domain.com';

  const viewerSnippet = `<!-- 1. Add a container anywhere in your HTML/CSS -->
<div id="ticket-stadium-root" style="width: 100%; height: 640px;"></div>

<script type="module">
  // 2. Mount the 3D Seat Selection View using window.Stadium3D
  const stadiumConfig = ${JSON.stringify(
    {
      id: activeConfig.id,
      name: activeConfig.name,
      shape: activeConfig.shape,
      eventType: activeConfig.eventType,
      sectionsCount: activeConfig.sections.length,
    },
    null,
    2
  )}; // Pass full saved config JSON

  const viewer = window.Stadium3D.mountViewer('#ticket-stadium-root', {
    config: fullSavedConfig,
    onSeatSelect: (seats) => {
      console.log('Selected seats:', seats);
    },
    onBookingComplete: (summary, updatedConfig) => {
      console.log('Order confirmed:', summary);
    }
  });

  // 3. Programmatic methods for your platform UI:
  // viewer.focusSection('${activeConfig.sections[0]?.id ?? 'sec-1'}');
  // viewer.setCameraPreset('sideline'); // 'overview' | 'sideline' | 'endzone' | 'topdown'
  // const selected = viewer.getSelectedSeats();
  // viewer.destroy();
</script>`;

  const adminSnippet = `<!-- 1. Add a container in your Admin Dashboard HTML/CSS -->
<div id="stadium-builder-root" style="width: 100%; height: 760px;"></div>

<script type="module">
  // 2. Mount the Drag-and-Drop 3D Stadium Admin Designer
  const admin = window.Stadium3D.mountAdmin('#stadium-builder-root', {
    config: window.Stadium3D.createStadium('oval', 'football', 'Metro Arena'),
    onChange: (draftConfig) => {
      console.log('Sections count:', draftConfig.sections.length);
    },
    onSave: async (finalConfig) => {
      // Persist finalConfig JSON to your backend API or database
      await fetch('/api/stadiums', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(finalConfig),
      });
    }
  });

  // 3. Imperative methods:
  // const json = admin.getConfig();
  // admin.setConfig(loadedFromDb);
  // admin.destroy();
</script>`;

  const iframeSnippet = `<!-- Embeddable in ANY HTML/CSS page via iframe + postMessage -->
<iframe
  id="stadia-frame"
  src="${origin}/?embed=viewer&stadiumId=${activeConfig.id}"
  style="width: 100%; height: 680px; border: 1px solid #1e293b; border-radius: 12px;"
  allow="webgl"
></iframe>

<!-- Or embed the Admin Drag-and-Drop Stadium Builder: -->
<iframe
  src="${origin}/?embed=admin&stadiumId=${activeConfig.id}"
  style="width: 100%; height: 780px; border: 1px solid #1e293b; border-radius: 12px;"
  allow="webgl"
></iframe>

<script>
  window.addEventListener('message', (event) => {
    if (event.data?.type === 'STADIUM3D_SEAT_SELECT') {
      console.log('Seats selected:', event.data.seats);
    }
    if (event.data?.type === 'STADIUM3D_SAVE') {
      console.log('Admin saved stadium:', event.data.config);
    }
  });
</script>`;

  const activeCode =
    embedTab === 'viewer'
      ? viewerSnippet
      : embedTab === 'admin'
        ? adminSnippet
        : iframeSnippet;

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(activeCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  return (
    <div className="h-full w-full overflow-y-auto bg-[#0B0F17] text-slate-100 p-6 lg:p-8">
      <div className="max-w-7xl mx-auto space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-5">
          <div>
            <h1 className="text-2xl font-semibold text-white">
              Embeddable SDK & Methods
            </h1>
            <p className="mt-1 text-sm text-slate-400 max-w-2xl">
              Drop the 3D Ticket Selection View or Drag-and-Drop Admin Stadium Designer into any HTML/CSS page using programmatic DOM methods or iframe URLs.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#111722] border border-white/10 rounded-lg">
            <button
              type="button"
              onClick={() => setEmbedTab('viewer')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                embedTab === 'viewer'
                  ? 'bg-amber-400 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              mountViewer()
            </button>
            <button
              type="button"
              onClick={() => setEmbedTab('admin')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                embedTab === 'admin'
                  ? 'bg-amber-400 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              mountAdmin()
            </button>
            <button
              type="button"
              onClick={() => setEmbedTab('iframe')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                embedTab === 'iframe'
                  ? 'bg-amber-400 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              HTML Iframe
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Code Snippet Card */}
          <div className="lg:col-span-6 bg-[#111722] border border-white/10 rounded-xl overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 bg-[#151D2B]">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-200">
                <Code2 className="w-4 h-4 text-amber-400" />
                <span>
                  {embedTab === 'viewer'
                    ? 'Ticket Selection View SDK'
                    : embedTab === 'admin'
                      ? 'Admin Stadium Designer SDK'
                      : 'Standalone HTML / CSS Iframe Embed'}
                </span>
              </div>
              <button
                type="button"
                onClick={copyCode}
                className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium bg-[#0B0F17] border border-white/10 rounded-md text-slate-200 hover:text-white"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy Code
                  </>
                )}
              </button>
            </div>
            <pre className="p-4 text-xs font-mono-tabular text-slate-300 overflow-x-auto leading-relaxed max-h-[460px]">
              <code>{activeCode}</code>
            </pre>
          </div>

          {/* Live Embed Sandbox */}
          <div className="lg:col-span-6 bg-[#111722] border border-white/10 rounded-xl overflow-hidden flex flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-white/10 bg-[#151D2B]">
              <span className="text-xs font-medium text-slate-200">
                Live DOM Mount Sandbox (#sdk-sandbox)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => mountLiveSandbox('viewer')}
                  className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold bg-sky-500 hover:bg-sky-400 text-slate-950 rounded-md transition-colors"
                >
                  <Play className="w-3 h-3" />
                  Mount Viewer
                </button>
                <button
                  type="button"
                  onClick={() => mountLiveSandbox('admin')}
                  className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold bg-amber-400 hover:bg-amber-300 text-slate-950 rounded-md transition-colors"
                >
                  <Play className="w-3 h-3" />
                  Mount Admin
                </button>
                {mountedKind !== 'none' && (
                  <button
                    type="button"
                    onClick={unmountSandbox}
                    className="flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-rose-500/20 text-rose-300 border border-rose-500/30 rounded-md hover:bg-rose-500/30"
                  >
                    <Square className="w-3 h-3" />
                    destroy()
                  </button>
                )}
              </div>
            </div>

            <div className="relative h-[380px] bg-[#0B0F17]">
              <div ref={sandboxHostRef} className="w-full h-full" />
              {mountedKind === 'none' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center space-y-2">
                  <p className="text-sm font-medium text-slate-300">
                    Click Mount Viewer or Mount Admin above
                  </p>
                  <p className="text-xs text-slate-400 max-w-sm">
                    Tests mounting the standalone SDK directly into an isolated HTML element and streams live callback events below.
                  </p>
                </div>
              )}
            </div>

            {/* Callback Event Stream */}
            <div className="border-t border-white/10 bg-[#0D131D] p-3 h-28 overflow-y-auto">
              <div className="text-[11px] font-medium text-slate-400 mb-1">
                SDK Callback Events
              </div>
              {eventLog.length === 0 ? (
                <div className="text-xs text-slate-500 font-mono-tabular">
                  Waiting for mount or seat interaction...
                </div>
              ) : (
                <div className="space-y-0.5 text-xs font-mono-tabular text-emerald-300">
                  {eventLog.map((line, idx) => (
                    <div key={idx}>{line}</div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
