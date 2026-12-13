export type HologramSubjectId =
  | 'arc_reactor'
  | 'supercar'
  | 'spacecraft'
  | 'human_heart'
  | 'exosuit'
  | 'magnetic_dipole';

export interface HologramSubjectMeta {
  id: HologramSubjectId;
  name: string;
  category: string;
  summary: string;
  defaultParams: Partial<PhysicsParams>;
}

export interface ThemePreset {
  id: string;
  name: string;
  hex: string;
}

export interface PhysicsParams {
  velocity: number;       // m/s (0 - 200)
  gravity: number;        // m/s^2 (0 - 25)
  mass: number;           // kg (1 - 500)
  thermalOutput: number;  // Kelvin (250 - 3500)
  fieldStrength: number;  // Tesla (0 - 10)
  dragStress: number;     // dimensionless drag/stress factor (0 - 1)
  launchAngleDeg: number; // degrees (5 - 85)
}

export interface TelemetrySnapshot {
  kineticEnergyJ: number;
  potentialEnergyJ: number;
  momentumKgMs: number;
  orbitalVelocityMs: number;
  maxHeightM: number;
  rangeM: number;
  flightTimeS: number;
  magneticFluxWb: number;
  structuralStressPct: number;
  thermalShiftRatio: number;
  simClockS: number;
}

export const THEME_PRESETS: ThemePreset[] = [
  { id: 'cyan', name: 'Cyan Blue', hex: '#00f0ff' },
  { id: 'gold', name: 'Solar Gold', hex: '#ffb800' },
  { id: 'crimson', name: 'Crimson', hex: '#ff2e55' },
  { id: 'emerald', name: 'Emerald', hex: '#10b981' },
  { id: 'violet', name: 'Violet', hex: '#a855f7' },
  { id: 'arctic', name: 'Arctic White', hex: '#e2f4ff' },
];

export const SUBJECTS: HologramSubjectMeta[] = [
  {
    id: 'arc_reactor',
    name: 'Arc Reactor',
    category: 'Energy Core',
    summary: 'Layered palladium containment ring, 10 radial coils, Fresnel glass housing, and plasma core.',
    defaultParams: { velocity: 48, gravity: 9.81, mass: 24, thermalOutput: 1150, fieldStrength: 6.4, dragStress: 0.18 },
  },
  {
    id: 'supercar',
    name: 'Aero Supercar',
    category: 'Aerodynamics',
    summary: 'Beveled aerodynamic chassis, canopy glass, 4 articulated wheel assemblies, and live airflow streamlines.',
    defaultParams: { velocity: 88, gravity: 9.81, mass: 145, thermalOutput: 640, fieldStrength: 1.5, dragStress: 0.28 },
  },
  {
    id: 'spacecraft',
    name: 'Orbital Craft',
    category: 'Aerospace',
    summary: 'Lathe-contoured hull, solar radiator wings, gimbaled thruster plume, and ballistic trajectory arc.',
    defaultParams: { velocity: 112, gravity: 3.72, mass: 280, thermalOutput: 1850, fieldStrength: 4.2, dragStress: 0.12 },
  },
  {
    id: 'human_heart',
    name: 'Human Heart',
    category: 'Anatomy',
    summary: 'Four-chamber cardiac cutaway, aortic arch, pulmonary vessels, valve rings, and animated flow markers.',
    defaultParams: { velocity: 22, gravity: 9.81, mass: 12, thermalOutput: 310, fieldStrength: 0.8, dragStress: 0.15 },
  },
  {
    id: 'exosuit',
    name: 'Exosuit Frame',
    category: 'Robotics',
    summary: 'Articulated chestplate, shoulder pauldrons, dual mechanical arms, core node, and stress indicator frame.',
    defaultParams: { velocity: 36, gravity: 9.81, mass: 110, thermalOutput: 780, fieldStrength: 5.0, dragStress: 0.34 },
  },
  {
    id: 'magnetic_dipole',
    name: 'Dipole & Trajectory',
    category: 'Electromagnetism',
    summary: 'Copper-core electromagnet, 3D dipole flux tubes, and live test-mass trajectory under field & gravity.',
    defaultParams: { velocity: 42, gravity: 9.81, mass: 18, thermalOutput: 520, fieldStrength: 7.5, dragStress: 0.1 },
  },
];

export const DEFAULT_PHYSICS_PARAMS: PhysicsParams = {
  velocity: 48,
  gravity: 9.81,
  mass: 24,
  thermalOutput: 1150,
  fieldStrength: 6.4,
  dragStress: 0.18,
  launchAngleDeg: 48,
};

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function sanitizePhysicsParams(input: Partial<PhysicsParams>): PhysicsParams {
  return {
    velocity: clamp(Number(input.velocity ?? DEFAULT_PHYSICS_PARAMS.velocity), 0, 200),
    gravity: clamp(Number(input.gravity ?? DEFAULT_PHYSICS_PARAMS.gravity), 0, 25),
    mass: clamp(Number(input.mass ?? DEFAULT_PHYSICS_PARAMS.mass), 1, 500),
    thermalOutput: clamp(Number(input.thermalOutput ?? DEFAULT_PHYSICS_PARAMS.thermalOutput), 250, 3500),
    fieldStrength: clamp(Number(input.fieldStrength ?? DEFAULT_PHYSICS_PARAMS.fieldStrength), 0, 10),
    dragStress: clamp(Number(input.dragStress ?? DEFAULT_PHYSICS_PARAMS.dragStress), 0, 1),
    launchAngleDeg: clamp(Number(input.launchAngleDeg ?? DEFAULT_PHYSICS_PARAMS.launchAngleDeg), 5, 85),
  };
}

export function resolveThemeHex(colorInput: string | undefined): string {
  if (!colorInput) return '#00f0ff';
  const trimmed = colorInput.trim().toLowerCase();
  const preset = THEME_PRESETS.find(
    (p) => p.id === trimmed || p.name.toLowerCase() === trimmed || p.hex === trimmed
  );
  if (preset) return preset.hex;

  const aliases: Record<string, string> = {
    cyan: '#00f0ff',
    'cyan-blue': '#00f0ff',
    blue: '#00a8ff',
    gold: '#ffb800',
    amber: '#f59e0b',
    crimson: '#ff2e55',
    red: '#ef4444',
    emerald: '#10b981',
    green: '#10b981',
    violet: '#a855f7',
    purple: '#a855f7',
    white: '#e2f4ff',
    'arctic white': '#e2f4ff',
  };
  if (aliases[trimmed]) return aliases[trimmed];

  if (/^#[0-9a-f]{6}$/i.test(trimmed)) return trimmed;
  if (/^#[0-9a-f]{3}$/i.test(trimmed)) {
    const [, r, g, b] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return '#00f0ff';
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = resolveThemeHex(hex).slice(1);
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

/**
 * Computes a thermal-shifted hex color blending the base hologram accent
 * toward hot orange/amber/white-hot as thermalOutput climbs above 900K.
 */
export function computeThermalColorHex(baseHex: string, thermalKelvin: number): string {
  const ratio = clamp((thermalKelvin - 600) / (3500 - 600), 0, 1);
  const base = hexToRgb(baseHex);
  // Target hot spectrum: amber-orange (#ff7a18) at mid heat, incandescent white-gold (#fff1c9) at extreme heat
  const target =
    ratio < 0.65
      ? { r: 255, g: 122, b: 24 }
      : { r: 255, g: 232, b: 185 };
  const blend = ratio < 0.65 ? ratio / 0.65 * 0.72 : 0.72 + ((ratio - 0.65) / 0.35) * 0.28;
  const r = Math.round(base.r + (target.r - base.r) * blend);
  const g = Math.round(base.g + (target.g - base.g) * blend);
  const b = Math.round(base.b + (target.b - base.b) * blend);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

export interface TrajectoryPoint {
  x: number;
  y: number;
  z: number;
  speed: number;
}

/**
 * Computes a 3D ballistic trajectory curve under gravity, quadratic drag,
 * and cross-axis magnetic deflection.
 */
export function computeTrajectoryCurve(
  params: PhysicsParams,
  steps = 48
): TrajectoryPoint[] {
  const p = sanitizePhysicsParams(params);
  const angle = (p.launchAngleDeg * Math.PI) / 180;
  const g = Math.max(0.1, p.gravity);
  const dragCoeff = p.dragStress * 0.018;
  const dt = 0.09;

  let x = -3.2;
  let y = 0.15;
  let z = 0;
  let vx = p.velocity * 0.085 * Math.cos(angle);
  let vy = p.velocity * 0.085 * Math.sin(angle);
  let vz = 0;

  const points: TrajectoryPoint[] = [];
  for (let i = 0; i < steps; i++) {
    const speed = Math.hypot(vx, vy, vz);
    points.push({ x, y, z, speed });
    const dragFactor = Math.max(0, 1 - (dragCoeff * speed * dt) / Math.max(1, p.mass * 0.08));
    const lorentzZ = (p.fieldStrength * 0.012 * vx) / Math.max(2, p.mass * 0.1);
    vx = vx * dragFactor;
    vy = (vy - g * 0.085 * dt) * dragFactor;
    vz = (vz + lorentzZ * dt) * dragFactor;
    x += vx * dt;
    y += vy * dt;
    z += vz * dt;
    if (y < 0.05 && i > 2) {
      points.push({ x, y: 0.05, z, speed: Math.hypot(vx, vy, vz) });
      break;
    }
  }
  return points;
}

export function computeTelemetry(params: PhysicsParams, simClockS = 0): TelemetrySnapshot {
  const p = sanitizePhysicsParams(params);
  const effectiveSpeed = p.velocity * Math.max(0.25, 1 - p.dragStress * 0.35);
  const kineticEnergyJ = 0.5 * p.mass * effectiveSpeed * effectiveSpeed;
  const momentumKgMs = p.mass * effectiveSpeed;

  const angleRad = (p.launchAngleDeg * Math.PI) / 180;
  const vY = effectiveSpeed * Math.sin(angleRad);
  const vX = effectiveSpeed * Math.cos(angleRad);
  const gSafe = Math.max(0.2, p.gravity);

  const flightTimeS = (2 * vY) / gSafe;
  const maxHeightM = (vY * vY) / (2 * gSafe);
  const rangeM = vX * flightTimeS;
  const potentialEnergyJ = p.mass * p.gravity * Math.min(maxHeightM, 200);

  // Scaled orbital velocity reference around a nominal 2.4e13 G*M benchmark
  const orbitalVelocityMs = Math.sqrt(Math.max(0, p.gravity) * 420);
  const magneticFluxWb = p.fieldStrength * 0.42;

  // Structural stress percentage combines weight (m*g), dynamic load, and user stress factor
  const weightLoad = (p.mass * p.gravity) / 4500;
  const dynamicLoad = (effectiveSpeed * p.dragStress) / 140;
  const structuralStressPct = clamp((weightLoad + dynamicLoad + p.dragStress * 0.45) * 100, 0, 100);

  const thermalShiftRatio = clamp((p.thermalOutput - 250) / (3500 - 250), 0, 1);

  return {
    kineticEnergyJ,
    potentialEnergyJ,
    momentumKgMs,
    orbitalVelocityMs,
    maxHeightM,
    rangeM,
    flightTimeS,
    magneticFluxWb,
    structuralStressPct,
    thermalShiftRatio,
    simClockS,
  };
}

export interface StudioState {
  subject: HologramSubjectId;
  themeColor: string;
  params: PhysicsParams;
  paused: boolean;
  exploded: boolean;
}

export interface StudioDirectiveInput {
  subject?: string;
  themeColor?: string;
  velocity?: number;
  gravity?: number;
  mass?: number;
  thermalOutput?: number;
  fieldStrength?: number;
  dragStress?: number;
  launchAngleDeg?: number;
  paused?: boolean;
  exploded?: boolean;
  resetSimulation?: boolean;
}

export function isValidSubjectId(value: string | undefined): value is HologramSubjectId {
  return SUBJECTS.some((subject) => subject.id === value);
}

export function applyStudioDirective(
  current: StudioState,
  directive: StudioDirectiveInput
): StudioState {
  let nextSubject = current.subject;
  let nextParams = { ...current.params };

  if (directive.subject && isValidSubjectId(directive.subject)) {
    nextSubject = directive.subject;
    const meta = SUBJECTS.find((s) => s.id === directive.subject);
    if (meta) {
      nextParams = sanitizePhysicsParams({
        ...nextParams,
        ...meta.defaultParams,
      });
    }
  }

  nextParams = sanitizePhysicsParams({
    ...nextParams,
    ...(typeof directive.velocity === 'number' ? { velocity: directive.velocity } : {}),
    ...(typeof directive.gravity === 'number' ? { gravity: directive.gravity } : {}),
    ...(typeof directive.mass === 'number' ? { mass: directive.mass } : {}),
    ...(typeof directive.thermalOutput === 'number'
      ? { thermalOutput: directive.thermalOutput }
      : {}),
    ...(typeof directive.fieldStrength === 'number'
      ? { fieldStrength: directive.fieldStrength }
      : {}),
    ...(typeof directive.dragStress === 'number' ? { dragStress: directive.dragStress } : {}),
    ...(typeof directive.launchAngleDeg === 'number'
      ? { launchAngleDeg: directive.launchAngleDeg }
      : {}),
  });

  return {
    subject: nextSubject,
    themeColor: directive.themeColor ? resolveThemeHex(directive.themeColor) : current.themeColor,
    params: nextParams,
    paused: typeof directive.paused === 'boolean' ? directive.paused : current.paused,
    exploded: typeof directive.exploded === 'boolean' ? directive.exploded : current.exploded,
  };
}

export function formatEngineeringValue(value: number, unit: string): string {
  if (!Number.isFinite(value)) return `0 ${unit}`;
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(2)} M${unit}`;
  if (abs >= 1_000) return `${(value / 1_000).toFixed(2)} k${unit}`;
  if (abs >= 100) return `${value.toFixed(0)} ${unit}`;
  if (abs >= 10) return `${value.toFixed(1)} ${unit}`;
  return `${value.toFixed(2)} ${unit}`;
}

