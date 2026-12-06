import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import {
  CameraPreset,
  HoverPayload,
  Stadium3DEngine,
  StadiumEngineCallbacks,
} from '../three/Stadium3DEngine';
import { SeatCoordinate, SelectedSeat, StadiumConfig } from '../types/stadium';

export interface StadiumCanvasHandle {
  setCameraPreset: (preset: CameraPreset) => void;
  focusSection: (sectionId: string) => void;
  previewFromSeat: (seat: SelectedSeat) => void;
  exitSeatView: () => void;
  getSeats: () => SeatCoordinate[];
}

interface StadiumCanvasProps {
  config: StadiumConfig;
  selectedSeatKeys?: Set<string>;
  activeCategoryFilter?: string | null;
  interactive?: boolean;
  onSeatClick?: (seat: SelectedSeat) => void;
  onSectionClick?: (sectionId: string) => void;
  onHover?: (payload: HoverPayload) => void;
  onSeatViewChange?: (activeSeat: SelectedSeat | null) => void;
  className?: string;
}

export const StadiumCanvas = forwardRef<StadiumCanvasHandle, StadiumCanvasProps>(
  function StadiumCanvas(
    {
      config,
      selectedSeatKeys,
      activeCategoryFilter = null,
      interactive = true,
      onSeatClick,
      onSectionClick,
      onHover,
      onSeatViewChange,
      className = 'w-full h-full',
    },
    ref
  ) {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const engineRef = useRef<Stadium3DEngine | null>(null);
    const [contextError, setContextError] = useState<string | null>(null);

    const callbacksRef = useRef<StadiumEngineCallbacks>({});
    callbacksRef.current = {
      onSeatClick,
      onSectionClick,
      onHover,
      onSeatViewChange,
      onContextError: setContextError,
    };

    // Initialize Three.js engine once
    useEffect(() => {
      const el = mountRef.current;
      if (!el) return;

      const engine = new Stadium3DEngine(
        el,
        {
          onSeatClick: (seat) => callbacksRef.current.onSeatClick?.(seat),
          onSectionClick: (secId) => callbacksRef.current.onSectionClick?.(secId),
          onHover: (payload) => callbacksRef.current.onHover?.(payload),
          onSeatViewChange: (seat) => callbacksRef.current.onSeatViewChange?.(seat),
          onContextError: (msg) => callbacksRef.current.onContextError?.(msg),
        },
        { interactive }
      );

      engineRef.current = engine;
      return () => {
        engine.dispose();
        engineRef.current = null;
      };
    }, [interactive]);

    // Sync stadium geometry & configuration
    useEffect(() => {
      engineRef.current?.setConfig(config);
    }, [config]);

    // Sync selected seats & category filter without rebuilding geometry
    useEffect(() => {
      engineRef.current?.setSelectionState(
        selectedSeatKeys ?? new Set<string>(),
        activeCategoryFilter
      );
    }, [selectedSeatKeys, activeCategoryFilter]);

    useImperativeHandle(ref, () => ({
      setCameraPreset: (preset) => engineRef.current?.setCameraPreset(preset),
      focusSection: (secId) => engineRef.current?.focusSection(secId),
      previewFromSeat: (seat) => engineRef.current?.previewFromSeat(seat),
      exitSeatView: () => engineRef.current?.exitSeatView(),
      getSeats: () => engineRef.current?.getSeats() ?? [],
    }));

    return (
      <div className={`relative overflow-hidden bg-[#0B0F17] ${className}`}>
        <div ref={mountRef} className="w-full h-full" />
        {contextError && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#0B0F17]/90 text-sm text-slate-300 z-20 px-6 text-center">
            {contextError}
          </div>
        )}
      </div>
    );
  }
);
