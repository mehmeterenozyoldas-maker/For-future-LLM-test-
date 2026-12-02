import { useCallback, useEffect, useRef, useState } from 'react';
import { NordicAudio } from './audio/NordicAudio';
import { HandMonitorPanel } from './components/HandMonitorPanel';
import { InstallationHud } from './components/InstallationHud';
import type { ConductorPointer } from './simulation/gestures';
import {
  HandTracker,
  type HandTrackingSnapshot,
  type TrackerStatus,
} from './vision/HandTracker';
import {
  PulseWorld,
  type CameraPresetId,
  type WorldTelemetry,
} from './world/PulseWorld';

const INITIAL_TELEMETRY: WorldTelemetry = {
  gridMw: 58.4,
  windSpeedMs: 8.6,
  turbineCount: 11,
  hoveredTurbineName: null,
  hoveredTurbineRegion: null,
  hoveredTurbineMw: null,
  isPinching: false,
  auroraLevel: 'Calm',
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<PulseWorld | null>(null);
  const trackerRef = useRef<HandTracker | null>(null);
  const audioRef = useRef<NordicAudio | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastHudSyncRef = useRef(0);

  const [telemetry, setTelemetry] = useState<WorldTelemetry>(INITIAL_TELEMETRY);
  const [activePreset, setActivePreset] = useState<CameraPresetId>('overview');
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [webglLost, setWebglLost] = useState(false);

  const [trackerStatus, setTrackerStatus] = useState<TrackerStatus>('idle');
  const [trackerError, setTrackerError] = useState<string | null>(null);
  const [leftDetected, setLeftDetected] = useState(false);
  const [rightDetected, setRightDetected] = useState(false);
  const [conductor, setConductor] = useState<ConductorPointer | null>(null);

  useEffect(() => {
    const audio = new NordicAudio();
    audioRef.current = audio;

    const mount = canvasMountRef.current;
    if (!mount) return;

    const world = new PulseWorld(
      mount,
      (nextTelemetry) => {
        setTelemetry(nextTelemetry);
        audio.updateWind(nextTelemetry.windSpeedMs);
      },
      (intensity, pan) => {
        audio.playPulseChime(intensity, pan);
      },
      () => {
        setWebglLost(true);
      },
    );
    worldRef.current = world;

    return () => {
      world.dispose();
      worldRef.current = null;
      audio.dispose();
      audioRef.current = null;
    };
  }, []);

  useEffect(() => {
    const tracker = new HandTracker((frame: HandTrackingSnapshot) => {
      const world = worldRef.current;
      if (world) {
        world.setHandNavigation(frame.orbit);
        if (frame.conductor) {
          world.setConductorPointer(
            frame.conductor.ndcX,
            frame.conductor.ndcY,
            frame.conductor.isPinching,
          );
        } else {
          world.clearConductorPointer();
        }
      }

      const now = performance.now();
      if (frame.status !== 'active' || now - lastHudSyncRef.current > 60) {
        lastHudSyncRef.current = now;
        setTrackerStatus(frame.status);
        setTrackerError(frame.errorMessage);
        setLeftDetected(frame.leftHandDetected);
        setRightDetected(frame.rightHandDetected);
        setConductor(frame.conductor);
      }
    });

    trackerRef.current = tracker;
    return () => {
      tracker.dispose();
      trackerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const startHandTracking = useCallback(() => {
    const videoEl = videoRef.current;
    const canvasEl = overlayCanvasRef.current;
    const tracker = trackerRef.current;
    if (!videoEl || !canvasEl || !tracker) return;
    void tracker.start(videoEl, canvasEl);
  }, []);

  const stopHandTracking = useCallback(() => {
    trackerRef.current?.stop();
    worldRef.current?.setHandNavigation({
      azimuthDelta: 0,
      zoomDelta: 0,
      pitchDelta: 0,
      isActive: false,
    });
    worldRef.current?.clearConductorPointer();
    setTrackerStatus('idle');
    setTrackerError(null);
    setConductor(null);
  }, []);

  const handleToggleHandTracking = useCallback(() => {
    if (
      trackerStatus === 'active' ||
      trackerStatus === 'loading-ai' ||
      trackerStatus === 'requesting-camera'
    ) {
      stopHandTracking();
    } else {
      startHandTracking();
    }
  }, [trackerStatus, startHandTracking, stopHandTracking]);

  const handleToggleAudio = useCallback(async () => {
    if (!audioRef.current) return;
    const next = await audioRef.current.toggle();
    setAudioEnabled(next);
  }, []);

  const handleSelectPreset = useCallback((preset: CameraPresetId) => {
    setActivePreset(preset);
    worldRef.current?.setCameraPreset(preset);
  }, []);

  const handlePulseAll = useCallback(() => {
    worldRef.current?.pulseAllTurbines();
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#060d1a]">
      <div
        ref={canvasMountRef}
        data-testid="webgl-viewport"
        className="absolute inset-0 h-full w-full"
      />

      {webglLost && (
        <div
          role="alert"
          className="fixed inset-0 z-30 flex items-center justify-center bg-[#060d1a]/95 p-6 text-center"
        >
          <div className="max-w-sm rounded-xl border border-white/15 bg-[#0a1629] p-6">
            <h2 className="font-display text-lg font-semibold text-white">
              3D Graphics Context Interrupted
            </h2>
            <p className="mt-2 text-sm text-slate-300">
              Your browser suspended the WebGL context. Reload to restore the Norrland installation.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 rounded-lg bg-sky-400 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-300"
            >
              Reload Installation
            </button>
          </div>
        </div>
      )}

      <InstallationHud
        telemetry={telemetry}
        activePreset={activePreset}
        trackerStatus={trackerStatus}
        audioEnabled={audioEnabled}
        dockCollapsed={dockCollapsed}
        onSelectPreset={handleSelectPreset}
        onPulseAll={handlePulseAll}
        onToggleHandTracking={handleToggleHandTracking}
        onToggleAudio={() => void handleToggleAudio()}
        onToggleDock={() => setDockCollapsed((prev) => !prev)}
      />

      <HandMonitorPanel
        status={trackerStatus}
        errorMessage={trackerError}
        leftDetected={leftDetected}
        rightDetected={rightDetected}
        conductor={conductor}
        videoRef={videoRef}
        canvasRef={overlayCanvasRef}
        onDismissError={stopHandTracking}
        onRetry={startHandTracking}
      />
    </main>
  );
}
