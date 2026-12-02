import test from 'node:test';
import assert from 'node:assert/strict';
import { computeTurbineOutputMw, sampleWindField } from './windField';

test('sampleWindField increases wind speed with mountain altitude and stays finite', () => {
  const valley = sampleWindField(0, 2, 0, 1.5);
  const ridge = sampleWindField(0, 22, 0, 1.5);

  assert.ok(Number.isFinite(valley.speed) && valley.speed > 2);
  assert.ok(ridge.speed > valley.speed, 'mountain ridges must experience stronger winds than valley floor');
});

test('computeTurbineOutputMw follows cut-in, rated curve, and surge boost', () => {
  assert.equal(computeTurbineOutputMw(2.0, 6.5, 0), 0);

  const moderate = computeTurbineOutputMw(7.2, 6.5, 0);
  const high = computeTurbineOutputMw(12.0, 6.5, 0);
  const surged = computeTurbineOutputMw(12.0, 6.5, 1.0);

  assert.ok(moderate > 0 && moderate < 6.5);
  assert.ok(Math.abs(high - 6.5) < 1e-6);
  assert.ok(surged > high);
});
