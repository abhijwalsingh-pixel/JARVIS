import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PHYSICS_PARAMS,
  applyStudioDirective,
  computeTelemetry,
  computeThermalColorHex,
  computeTrajectoryCurve,
  formatEngineeringValue,
  resolveThemeHex,
  sanitizePhysicsParams,
} from './physics';

test('resolveThemeHex maps named colors, aliases, and valid hex codes with cyan default', () => {
  assert.equal(resolveThemeHex(undefined), '#00f0ff');
  assert.equal(resolveThemeHex('gold'), '#ffb800');
  assert.equal(resolveThemeHex('Crimson'), '#ff2e55');
  assert.equal(resolveThemeHex('emerald'), '#10b981');
  assert.equal(resolveThemeHex('#abc'), '#aabbcc');
  assert.equal(resolveThemeHex('#123456'), '#123456');
  assert.equal(resolveThemeHex('not-a-color'), '#00f0ff');
});

test('sanitizePhysicsParams clamps out-of-range inputs safely', () => {
  const clamped = sanitizePhysicsParams({
    velocity: 999,
    gravity: -5,
    mass: 0,
    thermalOutput: 10000,
    fieldStrength: 42,
    dragStress: 2.5,
    launchAngleDeg: 1,
  });
  assert.equal(clamped.velocity, 200);
  assert.equal(clamped.gravity, 0);
  assert.equal(clamped.mass, 1);
  assert.equal(clamped.thermalOutput, 3500);
  assert.equal(clamped.fieldStrength, 10);
  assert.equal(clamped.dragStress, 1);
  assert.equal(clamped.launchAngleDeg, 5);
});

test('computeTelemetry returns accurate kinetic energy, range, and stress scaling', () => {
  const zeroDrag = computeTelemetry({
    ...DEFAULT_PHYSICS_PARAMS,
    velocity: 20,
    gravity: 10,
    mass: 10,
    dragStress: 0,
    launchAngleDeg: 45,
  });
  assert.equal(Math.round(zeroDrag.kineticEnergyJ), 2000);
  assert.ok(Math.abs(zeroDrag.rangeM - 40) < 0.05);
  assert.ok(zeroDrag.maxHeightM > 9.9 && zeroDrag.maxHeightM < 10.1);

  const highStress = computeTelemetry({
    ...DEFAULT_PHYSICS_PARAMS,
    velocity: 180,
    gravity: 20,
    mass: 400,
    dragStress: 0.9,
  });
  assert.ok(highStress.structuralStressPct > zeroDrag.structuralStressPct);
  assert.ok(highStress.structuralStressPct <= 100);
});

test('computeThermalColorHex stays base color at cool temps and shifts warm at high temps', () => {
  assert.equal(computeThermalColorHex('#00f0ff', 300), '#00f0ff');
  const hot = computeThermalColorHex('#00f0ff', 3200);
  assert.notEqual(hot, '#00f0ff');
  // Red channel rises significantly at high thermal output
  const red = parseInt(hot.slice(1, 3), 16);
  assert.ok(red > 200);
});

test('computeTrajectoryCurve generates a valid ballistic arc that reacts to gravity and field strength', () => {
  const earthCurve = computeTrajectoryCurve({
    ...DEFAULT_PHYSICS_PARAMS,
    velocity: 90,
    gravity: 9.81,
    fieldStrength: 0,
  });
  const moonCurve = computeTrajectoryCurve({
    ...DEFAULT_PHYSICS_PARAMS,
    velocity: 90,
    gravity: 1.62,
    fieldStrength: 0,
  });
  const magneticCurve = computeTrajectoryCurve({
    ...DEFAULT_PHYSICS_PARAMS,
    velocity: 90,
    gravity: 9.81,
    fieldStrength: 9.5,
  });

  assert.ok(earthCurve.length >= 4);
  const earthPeakY = Math.max(...earthCurve.map((pt) => pt.y));
  const moonPeakY = Math.max(...moonCurve.map((pt) => pt.y));
  assert.ok(moonPeakY > earthPeakY);

  const maxZNoField = Math.max(...earthCurve.map((pt) => Math.abs(pt.z)));
  const maxZWithField = Math.max(...magneticCurve.map((pt) => Math.abs(pt.z)));
  assert.equal(maxZNoField, 0);
  assert.ok(maxZWithField > 0);
});

test('applyStudioDirective applies subject defaults, theme color, and clamped overrides', () => {
  const initial = {
    subject: 'arc_reactor' as const,
    themeColor: '#00f0ff',
    params: { ...DEFAULT_PHYSICS_PARAMS },
    paused: false,
    exploded: false,
  };
  const updated = applyStudioDirective(initial, {
    subject: 'supercar',
    themeColor: 'crimson',
    velocity: 145,
    gravity: 3.72,
    thermalOutput: 2400,
    exploded: true,
  });
  assert.equal(updated.subject, 'supercar');
  assert.equal(updated.themeColor, '#ff2e55');
  assert.equal(updated.params.velocity, 145);
  assert.equal(updated.params.gravity, 3.72);
  assert.equal(updated.params.thermalOutput, 2400);
  assert.equal(updated.params.mass, 145); // supercar default mass
  assert.equal(updated.exploded, true);

  assert.equal(formatEngineeringValue(2450, 'J'), '2.45 kJ');
  assert.equal(formatEngineeringValue(1_500_000, 'J'), '1.50 MJ');
});

