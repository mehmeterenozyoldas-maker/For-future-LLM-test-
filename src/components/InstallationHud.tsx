import { useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Compass,
  HelpCircle,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import type { CameraPresetId, WorldTelemetry } from '../world/PulseWorld';
import type { TrackerStatus } from '../vision/HandTracker';

interface InstallationHudProps {
  telemetry: WorldTelemetry;
  activePreset: CameraPresetId;
  trackerStatus: TrackerStatus;
  audioEnabled: boolean;
  dockCollapsed: boolean;
  onSelectPreset: (preset: CameraPresetId) => void;
  onPulseAll: () => void;
  onToggleHandTracking: () => void;
  onToggleAudio: () => void;
  onToggleDock: () => void;
}

const PRESETS: Array<{ id: CameraPresetId; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'ridge', label: 'Ridge Farm' },
  { id: 'hub', label: 'Grid Hub' },
];

export function InstallationHud({
  telemetry,
  activePreset,
  trackerStatus,
  audioEnabled,
  dockCollapsed,
  onSelectPreset,
  onPulseAll,
  onToggleHandTracking,
  onToggleAudio,
  onToggleDock,
}: InstallationHudProps) {
  const [showGuide, setShowGuide] = useState(false);

  const isTrackerBusy =
    trackerStatus === 'loading-ai' || trackerStatus === 'requesting-camera';
  const isTrackerActive = trackerStatus === 'active';

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-3 sm:p-6">
      {/* Top Row: Minimal Title & Live Grid Telemetry */}
      <div className="flex flex-wrap items-start justify-between gap-2.5 sm:gap-4">
        <header className="pointer-events-auto rounded-xl border border-white/12 bg-[#071120]/90 px-3.5 py-2 sm:px-4 sm:py-2.5 shadow-lg">
          <h1 className="font-display text-lg sm:text-2xl font-semibold tracking-tight text-white whitespace-nowrap">
            The Pulse of the North
          </h1>
          <p className="mt-0.5 text-[11px] sm:text-xs text-sky-200/80 whitespace-nowrap">
            Norrland Clean Grid · Wind to City HVDC
          </p>
        </header>

        <aside
          aria-label="Live grid telemetry"
          data-testid="grid-telemetry"
          className="pointer-events-auto flex items-center gap-3.5 sm:gap-5 rounded-xl border border-white/12 bg-[#071120]/90 px-3.5 py-2 sm:px-4 sm:py-2.5 shadow-lg"
        >
          <div>
            <div className="text-[10px] sm:text-[11px] font-medium text-sky-200/70 whitespace-nowrap">
              Grid Output
            </div>
            <div
              data-testid="grid-mw-value"
              className="font-mono-tabular text-sm sm:text-lg font-semibold text-sky-300 whitespace-nowrap"
            >
              {telemetry.gridMw.toFixed(1)} MW
            </div>
          </div>
          <div className="h-6 sm:h-7 w-px bg-white/10" aria-hidden="true" />
          <div className="hidden md:block">
            <div className="text-[11px] font-medium text-sky-200/70 whitespace-nowrap">
              Arctic Wind
            </div>
            <div className="font-mono-tabular text-base font-medium text-white whitespace-nowrap">
              {telemetry.windSpeedMs.toFixed(1)} m/s
            </div>
          </div>
          <div className="hidden md:block h-7 w-px bg-white/10" aria-hidden="true" />
          <div>
            <div className="text-[10px] sm:text-[11px] font-medium text-sky-200/70 whitespace-nowrap">
              Aurora
            </div>
            <div
              data-testid="aurora-level"
              className={`text-xs sm:text-base font-medium whitespace-nowrap ${
                telemetry.auroraLevel === 'Surging'
                  ? 'text-emerald-300'
                  : telemetry.auroraLevel === 'Vibrant'
                    ? 'text-sky-300'
                    : 'text-slate-200'
              }`}
            >
              {telemetry.auroraLevel}
            </div>
          </div>
        </aside>
      </div>

      {/* Bottom Area: Focused Turbine Readout + Collapsible Unified Dock */}
      <div className="flex flex-col items-center gap-2">
        {telemetry.hoveredTurbineName && (
          <div
            data-testid="hovered-turbine-callout"
            className="pointer-events-none flex items-center gap-2.5 rounded-lg border border-sky-400/35 bg-[#071120]/92 px-3.5 py-1.5 text-xs text-slate-100 shadow-md"
          >
            <span className="font-semibold text-white">{telemetry.hoveredTurbineName}</span>
            <span className="text-sky-200/60" aria-hidden="true">·</span>
            <span className="text-sky-200/80">{telemetry.hoveredTurbineRegion}</span>
            <span className="text-sky-200/60" aria-hidden="true">·</span>
            <span className="font-mono-tabular font-medium text-emerald-300">
              {telemetry.hoveredTurbineMw?.toFixed(1)} MW
            </span>
            <span className="hidden sm:inline text-sky-200/60" aria-hidden="true">·</span>
            <span className="hidden sm:inline text-amber-200">Click or Pinch to Pulse</span>
          </div>
        )}

        {showGuide && !dockCollapsed && (
          <div
            role="region"
            aria-label="Gesture and pointer controls guide"
            className="pointer-events-auto w-full max-w-2xl rounded-xl border border-white/12 bg-[#071120]/95 p-4 text-xs text-slate-200 shadow-xl"
          >
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <div className="font-semibold text-emerald-300">Left Hand (Navigation)</div>
                <p className="mt-1 leading-relaxed text-slate-300">
                  Move left or right to orbit the Norrland peaks. Move up or down to zoom and tilt.
                </p>
              </div>
              <div>
                <div className="font-semibold text-sky-300">Right Hand (Conductor)</div>
                <p className="mt-1 leading-relaxed text-slate-300">
                  Aim your index finger at any wind turbine and pinch thumb to index to fire an HVDC surge.
                </p>
              </div>
              <div>
                <div className="font-semibold text-amber-200">Pointer &amp; Keyboard</div>
                <p className="mt-1 leading-relaxed text-slate-300">
                  Drag to orbit, scroll to zoom, WASD/Arrows to navigate, click a turbine or press Space to pulse.
                </p>
              </div>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={onToggleDock}
          aria-expanded={!dockCollapsed}
          aria-label={dockCollapsed ? 'Show Controls' : 'Hide Controls'}
          className="pointer-events-auto inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#071120]/90 px-3 py-1 text-xs font-medium text-slate-200 transition-colors hover:border-white/25 hover:text-white focus-visible:outline-2 focus-visible:outline-sky-400 whitespace-nowrap shrink-0"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Show Controls</span>
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Hide Controls</span>
            </>
          )}
        </button>

        {!dockCollapsed && (
          <nav
            aria-label="Installation controls"
            data-testid="control-dock"
            className="pointer-events-auto flex items-center gap-2 overflow-x-auto rounded-2xl border border-white/12 bg-[#071120]/92 px-2.5 py-2 shadow-2xl max-w-[94vw]"
          >
            <div className="flex items-center gap-1 rounded-xl bg-white/5 p-1 shrink-0">
              <Compass className="ml-1.5 mr-0.5 h-3.5 w-3.5 text-sky-300/80 shrink-0" aria-hidden="true" />
              {PRESETS.map((preset) => {
                const isActive = activePreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onSelectPreset(preset.id)}
                    aria-pressed={isActive}
                    className={`rounded-lg px-2.5 sm:px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-sky-400 ${
                      isActive
                        ? 'bg-sky-400 text-slate-950'
                        : 'text-slate-300 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <div className="h-6 w-px bg-white/12 shrink-0" aria-hidden="true" />

            <button
              type="button"
              onClick={onPulseAll}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-400 px-3.5 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-300 focus-visible:outline-2 focus-visible:outline-emerald-300 whitespace-nowrap shrink-0"
            >
              <Zap className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Pulse Grid</span>
            </button>

            <button
              type="button"
              onClick={onToggleHandTracking}
              disabled={isTrackerBusy}
              aria-pressed={isTrackerActive}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-sky-400 ${
                isTrackerActive
                  ? 'border-sky-400/60 bg-sky-500/20 text-sky-200 hover:bg-sky-500/30'
                  : 'border-white/15 bg-white/5 text-slate-100 hover:bg-white/12'
              } disabled:opacity-60`}
            >
              <Camera className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {trackerStatus === 'loading-ai'
                  ? 'Loading AI...'
                  : trackerStatus === 'requesting-camera'
                    ? 'Starting Camera...'
                    : isTrackerActive
                      ? 'Stop Hand Tracking'
                      : 'Hand Tracking'}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleAudio}
              aria-pressed={audioEnabled}
              aria-label={audioEnabled ? 'Mute Sound' : 'Enable Sound'}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-sky-400 ${
                audioEnabled
                  ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                  : 'border-white/12 bg-transparent text-slate-300 hover:bg-white/8 hover:text-white'
              }`}
            >
              {audioEnabled ? (
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">{audioEnabled ? 'Sound On' : 'Sound'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowGuide((prev) => !prev)}
              aria-expanded={showGuide}
              aria-label="Toggle controls guide"
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-sky-400 ${
                showGuide
                  ? 'border-sky-400/50 bg-white/12 text-white'
                  : 'border-white/12 bg-transparent text-slate-300 hover:bg-white/8 hover:text-white'
              }`}
            >
              <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Controls</span>
            </button>
          </nav>
        )}
      </div>
    </div>
  );
}
