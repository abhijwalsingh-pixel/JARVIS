import {
  ChevronDown,
  ChevronUp,
  Layers,
  Pause,
  Play,
  RotateCcw,
  StepForward,
} from 'lucide-react';
import {
  type HologramSubjectId,
  type PhysicsParams,
  SUBJECTS,
  THEME_PRESETS,
  type TelemetrySnapshot,
  formatEngineeringValue,
} from '../simulation/physics';
import { type DockTab } from './TopBar';

interface BottomControlDockProps {
  open: boolean;
  activeTab: DockTab;
  subjectId: HologramSubjectId;
  themeColor: string;
  params: PhysicsParams;
  telemetry: TelemetrySnapshot;
  paused: boolean;
  exploded: boolean;
  onToggleOpen: () => void;
  onChangeTab: (tab: DockTab) => void;
  onSelectSubject: (id: HologramSubjectId) => void;
  onSelectThemeColor: (hex: string) => void;
  onUpdateParam: <K extends keyof PhysicsParams>(key: K, value: number) => void;
  onTogglePaused: () => void;
  onStep: () => void;
  onToggleExploded: () => void;
  onResetSimulation: () => void;
}

interface SliderControlConfig {
  key: keyof PhysicsParams;
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
}

const SLIDER_CONTROLS: SliderControlConfig[] = [
  { key: 'velocity', label: 'Velocity', unit: 'm/s', min: 0, max: 200, step: 1 },
  { key: 'gravity', label: 'Gravity (g)', unit: 'm/s²', min: 0, max: 25, step: 0.1 },
  { key: 'mass', label: 'Mass', unit: 'kg', min: 1, max: 500, step: 1 },
  { key: 'thermalOutput', label: 'Thermal Output', unit: 'K', min: 250, max: 3500, step: 10 },
  { key: 'fieldStrength', label: 'Magnetic Field', unit: 'T', min: 0, max: 10, step: 0.1 },
  { key: 'dragStress', label: 'Drag / Stress', unit: '', min: 0, max: 1, step: 0.01 },
  { key: 'launchAngleDeg', label: 'Trajectory Angle', unit: '°', min: 5, max: 85, step: 1 },
];

const GRAVITY_PRESETS = [
  { label: 'Zero-G', value: 0 },
  { label: 'Moon', value: 1.62 },
  { label: 'Mars', value: 3.72 },
  { label: 'Earth', value: 9.81 },
];

export function BottomControlDock({
  open,
  activeTab,
  subjectId,
  themeColor,
  params,
  telemetry,
  paused,
  exploded,
  onToggleOpen,
  onChangeTab,
  onSelectSubject,
  onSelectThemeColor,
  onUpdateParam,
  onTogglePaused,
  onStep,
  onToggleExploded,
  onResetSimulation,
}: BottomControlDockProps) {
  return (
    <section
      aria-label="Hologram and Physics Control Dock"
      className="shrink-0 border-t border-slate-800/90 bg-[#050c18] z-20"
    >
      {/* Compact dock header bar */}
      <div className="px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/60">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              onChangeTab('physics');
              if (!open) onToggleOpen();
            }}
            className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
              open && activeTab === 'physics'
                ? 'bg-slate-800 text-white border-slate-600'
                : 'text-slate-300 hover:text-white bg-slate-900/50 border-slate-800 hover:border-slate-700'
            }`}
          >
            Physics Controls
          </button>
          <button
            type="button"
            onClick={() => {
              onChangeTab('subjects');
              if (!open) onToggleOpen();
            }}
            className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
              open && activeTab === 'subjects'
                ? 'bg-slate-800 text-white border-slate-600'
                : 'text-slate-300 hover:text-white bg-slate-900/50 border-slate-800 hover:border-slate-700'
            }`}
          >
            3D Subjects &amp; Theme
          </button>
        </div>

        {/* Simulation transport controls */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onTogglePaused}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border border-slate-700 bg-slate-900/90 text-slate-200 hover:bg-slate-800 cursor-pointer"
          >
            {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            <span>{paused ? 'Resume' : 'Pause'}</span>
          </button>

          <button
            type="button"
            onClick={onStep}
            title="Step simulation forward"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium border border-slate-700 bg-slate-900/90 text-slate-200 hover:bg-slate-800 cursor-pointer"
          >
            <StepForward className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Step</span>
          </button>

          <button
            type="button"
            onClick={onToggleExploded}
            aria-pressed={exploded}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
              exploded
                ? 'bg-slate-700 text-white border-slate-500'
                : 'border-slate-700 bg-slate-900/90 text-slate-200 hover:bg-slate-800'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>{exploded ? 'Assemble' : 'Explode'}</span>
          </button>

          <button
            type="button"
            onClick={onResetSimulation}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium border border-slate-700 bg-slate-900/90 text-slate-200 hover:bg-slate-800 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Reset</span>
          </button>

          <button
            type="button"
            onClick={onToggleOpen}
            aria-expanded={open}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            <span>{open ? 'Hide Controls' : 'Show Controls'}</span>
          </button>
        </div>
      </div>

      {open && (
        <div className="px-4 sm:px-6 py-3 max-h-[38vh] overflow-y-auto">
          {activeTab === 'physics' ? (
            <div className="space-y-3">
              {/* Sliders grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {SLIDER_CONTROLS.map((ctrl) => {
                  const val = params[ctrl.key];
                  const sliderId = `slider-${ctrl.key}`;
                  return (
                    <div
                      key={ctrl.key}
                      className="rounded-md border border-slate-800 bg-[#081222] px-3 py-2"
                    >
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <label
                          htmlFor={sliderId}
                          className="text-xs font-medium text-slate-300"
                        >
                          {ctrl.label}
                        </label>
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            aria-label={`${ctrl.label} numeric value`}
                            value={val}
                            min={ctrl.min}
                            max={ctrl.max}
                            step={ctrl.step}
                            onChange={(e) => {
                              const parsed = parseFloat(e.target.value);
                              if (!Number.isNaN(parsed)) {
                                onUpdateParam(ctrl.key, parsed);
                              }
                            }}
                            className="w-16 rounded border border-slate-700 bg-[#040a14] px-1.5 py-0.5 text-right font-mono-tabular text-xs text-slate-100 focus:outline-none focus:border-slate-500"
                          />
                          {ctrl.unit && (
                            <span className="font-mono-tabular text-[11px] text-slate-400">
                              {ctrl.unit}
                            </span>
                          )}
                        </div>
                      </div>
                      <input
                        id={sliderId}
                        type="range"
                        min={ctrl.min}
                        max={ctrl.max}
                        step={ctrl.step}
                        value={val}
                        onChange={(e) => onUpdateParam(ctrl.key, parseFloat(e.target.value))}
                        className="holo-slider w-full"
                      />
                    </div>
                  );
                })}

                {/* Quick Gravity Presets + Live Physics Readout card */}
                <div className="rounded-md border border-slate-800 bg-[#081222] px-3 py-2 flex flex-col justify-between">
                  <div>
                    <div className="text-xs font-medium text-slate-300 mb-1.5">
                      Gravity Presets
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {GRAVITY_PRESETS.map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => onUpdateParam('gravity', preset.value)}
                          className={`flex-1 min-w-[46px] px-1.5 py-1 rounded text-[11px] font-medium border whitespace-nowrap transition-colors cursor-pointer ${
                            Math.abs(params.gravity - preset.value) < 0.05
                              ? 'bg-slate-700 text-white border-slate-500'
                              : 'bg-[#040a14] text-slate-300 border-slate-800 hover:border-slate-600'
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="mt-2 pt-1.5 border-t border-slate-800/80 grid grid-cols-3 gap-1 text-center font-mono-tabular">
                    <div>
                      <div className="text-[10px] text-slate-400">Peak</div>
                      <div className="text-xs text-slate-100 whitespace-nowrap">{telemetry.maxHeightM.toFixed(0)} m</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">Range</div>
                      <div className="text-xs text-slate-100 whitespace-nowrap">{telemetry.rangeM.toFixed(0)} m</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">Flux</div>
                      <div className="text-xs text-slate-100 whitespace-nowrap">{telemetry.magneticFluxWb.toFixed(1)} Wb</div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Telemetry summary strip */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-1 text-xs font-mono-tabular">
                <div className="rounded border border-slate-800/80 bg-[#040a14] px-2.5 py-1.5 flex items-center justify-between">
                  <span className="text-slate-400">Kinetic</span>
                  <span className="text-slate-100 font-semibold">
                    {formatEngineeringValue(telemetry.kineticEnergyJ, 'J')}
                  </span>
                </div>
                <div className="rounded border border-slate-800/80 bg-[#040a14] px-2.5 py-1.5 flex items-center justify-between">
                  <span className="text-slate-400">Potential</span>
                  <span className="text-slate-100 font-semibold">
                    {formatEngineeringValue(telemetry.potentialEnergyJ, 'J')}
                  </span>
                </div>
                <div className="rounded border border-slate-800/80 bg-[#040a14] px-2.5 py-1.5 flex items-center justify-between">
                  <span className="text-slate-400">Momentum</span>
                  <span className="text-slate-100 font-semibold">
                    {formatEngineeringValue(telemetry.momentumKgMs, 'N·s')}
                  </span>
                </div>
                <div className="rounded border border-slate-800/80 bg-[#040a14] px-2.5 py-1.5 flex items-center justify-between">
                  <span className="text-slate-400">Flight Time</span>
                  <span className="text-slate-100 font-semibold">
                    {telemetry.flightTimeS.toFixed(2)} s
                  </span>
                </div>
                <div className="rounded border border-slate-800/80 bg-[#040a14] px-2.5 py-1.5 flex items-center justify-between col-span-2 sm:col-span-1">
                  <span className="text-slate-400">Stress</span>
                  <span className="text-slate-100 font-semibold">
                    {telemetry.structuralStressPct.toFixed(1)}%
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* 3D Subject Selection */}
              <div className="lg:col-span-8">
                <div className="text-xs font-medium text-slate-300 mb-2">
                  Layered 3D Assemblies
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {SUBJECTS.map((subj) => {
                    const selected = subj.id === subjectId;
                    return (
                      <button
                        key={subj.id}
                        type="button"
                        onClick={() => onSelectSubject(subj.id)}
                        aria-pressed={selected}
                        className={`text-left rounded-md border px-3 py-2 transition-colors cursor-pointer ${
                          selected
                            ? 'bg-slate-800/95 border-slate-400 text-white'
                            : 'bg-[#081222] border-slate-800 text-slate-300 hover:border-slate-600 hover:text-white'
                        }`}
                      >
                        <div className="text-[10px] uppercase tracking-wider text-slate-400">
                          {subj.category}
                        </div>
                        <div className="font-display text-sm font-semibold mt-0.5">
                          {subj.name}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Dynamic Hologram Color Theme Switcher */}
              <div className="lg:col-span-4 rounded-md border border-slate-800 bg-[#081222] p-3">
                <div className="text-xs font-medium text-slate-300 mb-2">
                  Hologram Wavelength Theme
                </div>
                <div className="grid grid-cols-3 gap-1.5 mb-3">
                  {THEME_PRESETS.map((preset) => {
                    const active = themeColor.toLowerCase() === preset.hex.toLowerCase();
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => onSelectThemeColor(preset.hex)}
                        aria-pressed={active}
                        className={`flex items-center gap-1.5 rounded-md border px-2 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                          active
                            ? 'bg-slate-800 border-slate-400 text-white'
                            : 'bg-[#040a14] border-slate-800 text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        <span
                          className="w-3 h-3 rounded-xs shrink-0"
                          style={{ backgroundColor: preset.hex }}
                          aria-hidden="true"
                        />
                        <span className="truncate">{preset.name}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-2">
                  <label htmlFor="custom-hex-picker" className="text-xs text-slate-400 shrink-0">
                    Custom Hex
                  </label>
                  <input
                    id="custom-hex-picker"
                    type="color"
                    value={themeColor}
                    onChange={(e) => onSelectThemeColor(e.target.value)}
                    className="h-7 w-9 rounded border border-slate-700 bg-transparent cursor-pointer"
                  />
                  <input
                    type="text"
                    aria-label="Custom hologram hex code"
                    value={themeColor}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (/^#[0-9a-fA-F]{6}$/.test(val)) {
                        onSelectThemeColor(val);
                      }
                    }}
                    className="flex-1 rounded border border-slate-700 bg-[#040a14] px-2 py-1 font-mono-tabular text-xs text-slate-100"
                    placeholder="#00f0ff"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
