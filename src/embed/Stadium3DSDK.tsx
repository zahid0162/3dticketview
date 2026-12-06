import React, { useEffect, useRef, useState } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { AdminBuilder } from '../components/AdminBuilder';
import { StadiumCanvasHandle } from '../components/StadiumCanvas';
import { TicketBookingView } from '../components/TicketBookingView';
import {
  DEFAULT_CATEGORIES,
  STADIUM_PRESETS,
  generateBowlSections,
  getSuggestedRoofForShape,
} from '../data/presets';
import { CameraPreset } from '../three/Stadium3DEngine';
import {
  BookingSummary,
  EventType,
  SelectedSeat,
  StadiumConfig,
  StadiumShape,
} from '../types/stadium';

export interface AdminMountOptions {
  config?: StadiumConfig;
  onChange?: (config: StadiumConfig) => void;
  onSave?: (config: StadiumConfig) => void;
}

export interface AdminEmbedHandle {
  getConfig: () => StadiumConfig;
  setConfig: (config: StadiumConfig) => void;
  destroy: () => void;
}

export interface ViewerMountOptions {
  config?: StadiumConfig;
  onSeatSelect?: (seats: SelectedSeat[]) => void;
  onBookingComplete?: (summary: BookingSummary, updatedConfig: StadiumConfig) => void;
}

export interface ViewerEmbedHandle {
  getConfig: () => StadiumConfig;
  setConfig: (config: StadiumConfig) => void;
  getSelectedSeats: () => SelectedSeat[];
  focusSection: (sectionId: string) => void;
  previewFromSeat: (seat: SelectedSeat) => void;
  setCameraPreset: (preset: CameraPreset) => void;
  destroy: () => void;
}

function resolveContainer(target: string | HTMLElement): HTMLElement {
  if (typeof target === 'string') {
    const el = document.querySelector<HTMLElement>(target);
    if (!el) {
      throw new Error(`Stadium3D: container "${target}" was not found in DOM.`);
    }
    return el;
  }
  return target;
}

function EmbeddedAdminHost({
  initialConfig,
  onChange,
  onSave,
  bridgeRef,
}: {
  initialConfig: StadiumConfig;
  onChange?: (config: StadiumConfig) => void;
  onSave?: (config: StadiumConfig) => void;
  bridgeRef: React.MutableRefObject<{
    getConfig: () => StadiumConfig;
    setConfig: (c: StadiumConfig) => void;
  } | null>;
}) {
  const [config, setConfig] = useState<StadiumConfig>(initialConfig);
  const latestRef = useRef(config);
  latestRef.current = config;

  useEffect(() => {
    bridgeRef.current = {
      getConfig: () => latestRef.current,
      setConfig: (c: StadiumConfig) => setConfig(structuredClone(c)),
    };
  }, [bridgeRef]);

  return (
    <div className="w-full h-full min-h-[520px]">
      <AdminBuilder
        config={config}
        embedded
        onChange={(next) => {
          setConfig(next);
          onChange?.(next);
        }}
        onSave={(saved) => {
          setConfig(saved);
          onSave?.(saved);
        }}
      />
    </div>
  );
}

function EmbeddedViewerHost({
  initialConfig,
  onSeatSelect,
  onBookingComplete,
  bridgeRef,
}: {
  initialConfig: StadiumConfig;
  onSeatSelect?: (seats: SelectedSeat[]) => void;
  onBookingComplete?: (summary: BookingSummary, updatedConfig: StadiumConfig) => void;
  bridgeRef: React.MutableRefObject<{
    getConfig: () => StadiumConfig;
    setConfig: (c: StadiumConfig) => void;
    getSelectedSeats: () => SelectedSeat[];
    canvasRef: React.MutableRefObject<StadiumCanvasHandle | null>;
  } | null>;
}) {
  const [config, setConfig] = useState<StadiumConfig>(initialConfig);
  const latestConfigRef = useRef(config);
  latestConfigRef.current = config;
  const selectedRef = useRef<SelectedSeat[]>([]);
  const canvasRef = useRef<StadiumCanvasHandle | null>(null);

  useEffect(() => {
    bridgeRef.current = {
      getConfig: () => latestConfigRef.current,
      setConfig: (c: StadiumConfig) => setConfig(structuredClone(c)),
      getSelectedSeats: () => selectedRef.current,
      canvasRef,
    };
  }, [bridgeRef]);

  return (
    <div className="w-full h-full min-h-[480px]">
      <TicketBookingView
        config={config}
        embedded
        externalHandleRef={canvasRef}
        onSeatSelectionChange={(seats) => {
          selectedRef.current = seats;
          onSeatSelect?.(seats);
        }}
        onBookingComplete={(summary, updatedConfig) => {
          setConfig(updatedConfig);
          onBookingComplete?.(summary, updatedConfig);
        }}
      />
    </div>
  );
}

export const Stadium3DSDK = {
  mountAdmin(
    target: string | HTMLElement,
    options: AdminMountOptions = {}
  ): AdminEmbedHandle {
    const container = resolveContainer(target);
    const initial = structuredClone(options.config ?? STADIUM_PRESETS[0]);
    const bridgeRef: React.MutableRefObject<{
      getConfig: () => StadiumConfig;
      setConfig: (c: StadiumConfig) => void;
    } | null> = { current: null };

    const root: Root = createRoot(container);
    root.render(
      <EmbeddedAdminHost
        initialConfig={initial}
        onChange={options.onChange}
        onSave={options.onSave}
        bridgeRef={bridgeRef}
      />
    );

    return {
      getConfig: () => bridgeRef.current?.getConfig() ?? initial,
      setConfig: (next) => bridgeRef.current?.setConfig(next),
      destroy: () => root.unmount(),
    };
  },

  mountViewer(
    target: string | HTMLElement,
    options: ViewerMountOptions = {}
  ): ViewerEmbedHandle {
    const container = resolveContainer(target);
    const initial = structuredClone(options.config ?? STADIUM_PRESETS[0]);
    const bridgeRef: React.MutableRefObject<{
      getConfig: () => StadiumConfig;
      setConfig: (c: StadiumConfig) => void;
      getSelectedSeats: () => SelectedSeat[];
      canvasRef: React.MutableRefObject<StadiumCanvasHandle | null>;
    } | null> = { current: null };

    const root: Root = createRoot(container);
    root.render(
      <EmbeddedViewerHost
        initialConfig={initial}
        onSeatSelect={options.onSeatSelect}
        onBookingComplete={options.onBookingComplete}
        bridgeRef={bridgeRef}
      />
    );

    return {
      getConfig: () => bridgeRef.current?.getConfig() ?? initial,
      setConfig: (next) => bridgeRef.current?.setConfig(next),
      getSelectedSeats: () => bridgeRef.current?.getSelectedSeats() ?? [],
      focusSection: (sectionId) =>
        bridgeRef.current?.canvasRef.current?.focusSection(sectionId),
      previewFromSeat: (seat) =>
        bridgeRef.current?.canvasRef.current?.previewFromSeat(seat),
      setCameraPreset: (preset) =>
        bridgeRef.current?.canvasRef.current?.setCameraPreset(preset),
      destroy: () => root.unmount(),
    };
  },

  getPresets(): StadiumConfig[] {
    return STADIUM_PRESETS.map((p) => structuredClone(p));
  },

  createStadium(
    shape: StadiumShape = 'oval',
    eventType: EventType = 'football',
    name = 'Custom Stadium'
  ): StadiumConfig {
    return {
      id: `stadium-${Date.now()}`,
      name,
      venueLocation: 'Custom Venue',
      eventTitle: `${name} Live Event`,
      eventDate: 'Upcoming',
      currency: 'USD',
      shape,
      eventType,
      roofType: getSuggestedRoofForShape(shape),
      lightingMode: 'night-floodlight',
      fieldScale: 1,
      categories: structuredClone(DEFAULT_CATEGORIES),
      sections: generateBowlSections(shape, eventType),
      occupiedSeats: [],
      updatedAt: new Date().toISOString(),
    };
  },
};

declare global {
  interface Window {
    Stadium3D?: typeof Stadium3DSDK;
  }
}

export function registerGlobalStadiumSDK(): void {
  if (typeof window !== 'undefined') {
    window.Stadium3D = Stadium3DSDK;
  }
}
