import type { RefObject } from 'react';
import { AlertCircle, Loader2, X } from 'lucide-react';
import type { ConductorPointer } from '../simulation/gestures';
import type { TrackerStatus } from '../vision/HandTracker';

interface HandMonitorPanelProps {
  status: TrackerStatus;
  errorMessage: string | null;
  leftDetected: boolean;
  rightDetected: boolean;
  conductor: ConductorPointer | null;
  videoRef: RefObject<HTMLVideoElement | null>;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  onDismissError: () => void;
  onRetry: () => void;
}

export function HandMonitorPanel({
  status,
  errorMessage,
  leftDetected,
  rightDetected,
  conductor,
  videoRef,
  canvasRef,
  onDismissError,
  onRetry,
}: HandMonitorPanelProps) {
  const showCornerBox = status !== 'idle';

  return (
    <>
      {/* Screen-Space Conductor Cursor Overlay (Right Hand Index Finger) */}
      {status === 'active' && conductor && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed z-20 -translate-x-1/2 -translate-y-1/2 transition-transform duration-75"
          style={{
            left: `${conductor.viewportX}%`,
            top: `${conductor.viewportY}%`,
          }}
        >
          <div
            className={`flex h-9 w-9 items-center justify-center rounded-full border-2 ${
              conductor.isPinching
                ? 'scale-75 border-amber-300 bg-amber-300/25'
                : 'border-sky-300 bg-sky-400/15'
            }`}
          >
            <div
              className={`h-2 w-2 rounded-full ${
                conductor.isPinching ? 'bg-amber-300' : 'bg-sky-200'
              }`}
            />
          </div>
        </div>
      )}

      {/* Corner Webcam & Hand Skeleton Monitor (only visible when Hand Tracking is started) */}
      <div
        className={`pointer-events-auto fixed right-5 bottom-24 z-20 w-60 overflow-hidden rounded-xl border border-white/15 bg-[#071120]/95 shadow-2xl transition-opacity ${
          showCornerBox ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
        aria-hidden={!showCornerBox}
      >
        <div className="relative aspect-video w-full bg-[#040a14]">
          <video
            ref={videoRef}
            playsInline
            muted
            className="h-full w-full -scale-x-100 object-cover opacity-80"
          />
          <canvas
            ref={canvasRef}
            className="pointer-events-none absolute inset-0 h-full w-full"
          />

          {(status === 'loading-ai' || status === 'requesting-camera') && (
            <div
              role="status"
              data-testid="ai-loading-overlay"
              className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#060e1c]/92 p-3 text-center"
            >
              <Loader2 className="h-5 w-5 animate-spin text-sky-300" aria-hidden="true" />
              <span className="text-xs font-medium text-sky-100">
                {status === 'loading-ai'
                  ? 'Loading AI Hand Landmarker...'
                  : 'Requesting Webcam Access...'}
              </span>
            </div>
          )}

          {status === 'error' && errorMessage && (
            <div
              role="alert"
              data-testid="webcam-error-panel"
              className="absolute inset-0 flex flex-col justify-between bg-[#081222]/96 p-3 text-left"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                  <p className="text-[11px] leading-snug text-slate-200">{errorMessage}</p>
                </div>
                <button
                  type="button"
                  onClick={onDismissError}
                  aria-label="Dismiss webcam error"
                  className="rounded p-0.5 text-slate-400 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={onRetry}
                  className="rounded-md bg-white/10 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-white/20"
                >
                  Retry Camera
                </button>
              </div>
            </div>
          )}
        </div>

        {status === 'active' && (
          <div className="flex items-center justify-between border-t border-white/10 px-2.5 py-1.5 text-[11px]">
            <span className={leftDetected ? 'font-medium text-emerald-300' : 'text-slate-400'}>
              L: Orbit {leftDetected ? 'Active' : 'Wait'}
            </span>
            <span className={rightDetected ? 'font-medium text-sky-300' : 'text-slate-400'}>
              R: {conductor?.isPinching ? 'Pinching' : rightDetected ? 'Aiming' : 'Wait'}
            </span>
          </div>
        )}
      </div>
    </>
  );
}
