import { type RefObject } from 'react';
import {
  type HologramSubjectMeta,
  type PhysicsParams,
  type TelemetrySnapshot,
  formatEngineeringValue,
} from '../simulation/physics';

interface HologramViewportProps {
  mountRef: RefObject<HTMLDivElement | null>;
  subject: HologramSubjectMeta;
  themeColor: string;
  params: PhysicsParams;
  telemetry: TelemetrySnapshot;
  paused: boolean;
  exploded: boolean;
  webglError: string | null;
}

export function HologramViewport({
  mountRef,
  subject,
  themeColor,
  params,
  telemetry,
  paused,
  exploded,
  webglError,
}: HologramViewportProps) {
  return (
    <div
      className="relative flex-1 min-h-0 bg-[#030811] overflow-hidden"
      data-subject={subject.id}
      data-theme-color={themeColor}
      data-paused={String(paused)}
      data-exploded={String(exploded)}
    >
      <div
        ref={mountRef}
        data-testid="hologram-canvas"
        className="absolute inset-0 w-full h-full"
      />

      {webglError && (
        <div
          role="alert"
          className="absolute inset-0 flex items-center justify-center p-6 bg-[#030811]/95 z-20"
        >
          <div className="max-w-md rounded-lg border border-slate-700 bg-[#081222] p-5 text-center">
            <h2 className="font-display text-lg font-semibold text-white">
              3D WebGL Viewport Unavailable
            </h2>
            <p className="mt-2 text-sm text-slate-300">{webglError}</p>
          </div>
        </div>
      )}

      {/* Minimal top-left subject caption — leaves center 3D scene open */}
      <div className="pointer-events-none absolute top-3 left-4 z-10 max-w-xs sm:max-w-sm">
        <div className="inline-block rounded-md border border-slate-800/90 bg-[#050c18]/88 px-3 py-2">
          <div className="flex items-center gap-2">
            <span
              className="inline-block w-2 h-2 rounded-xs"
              style={{ backgroundColor: themeColor }}
              aria-hidden="true"
            />
            <span className="text-[11px] uppercase tracking-widest text-slate-400 font-medium">
              {subject.category}
            </span>
          </div>
          <h1 className="font-display text-base sm:text-lg font-semibold text-slate-100 leading-tight mt-0.5">
            {subject.name}
          </h1>
          <p className="hidden sm:block text-xs text-slate-400 mt-0.5 leading-snug">
            {subject.summary}
          </p>
        </div>
      </div>

      {/* Compact top-right live tabular telemetry readout */}
      <div
        className="pointer-events-none absolute top-3 right-4 z-10 rounded-md border border-slate-800/90 bg-[#050c18]/88 px-3 py-2"
        data-testid="telemetry-hud"
      >
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-1 text-right">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Velocity</div>
            <div className="font-mono-tabular text-xs sm:text-sm font-semibold text-slate-100">
              {params.velocity.toFixed(1)} m/s
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Kinetic</div>
            <div className="font-mono-tabular text-xs sm:text-sm font-semibold text-slate-100">
              {formatEngineeringValue(telemetry.kineticEnergyJ, 'J')}
            </div>
          </div>
          <div className="hidden sm:block">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Thermal</div>
            <div className="font-mono-tabular text-xs sm:text-sm font-semibold text-slate-100">
              {params.thermalOutput.toFixed(0)} K
            </div>
          </div>
          <div className="hidden sm:block">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Stress</div>
            <div className="font-mono-tabular text-xs sm:text-sm font-semibold text-slate-100">
              {telemetry.structuralStressPct.toFixed(0)}%
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
