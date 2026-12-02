import test from 'node:test';
import assert from 'node:assert/strict';
import {
  groundHeightAt,
  terrainSlopeAt,
  generateTurbineSites,
  generatePineSites,
  generateBoulderSites,
} from './terrain';

test('central fjord bay around (0,0) sits at or below sea-ice level', () => {
  assert.ok(groundHeightAt(0, 0) <= 0);
  assert.ok(groundHeightAt(4, 18) <= 0);
});

test('northern and flank mountain ridges rise significantly above the fjord', () => {
  const nw = groundHeightAt(-30, -24);
  const ne = groundHeightAt(32, -22);
  const north = groundHeightAt(2, -44);

  assert.ok(nw > 8, `expected NW ridge > 8m, got ${nw}`);
  assert.ok(ne > 8, `expected NE ridge > 8m, got ${ne}`);
  assert.ok(north > 10, `expected North crest > 10m, got ${north}`);
});

test('all generated wind turbines sit flush on terrain height and have positive MW capacity', () => {
  const turbines = generateTurbineSites();
  assert.ok(turbines.length >= 9, 'expected at least 9 wind turbines');

  for (const turbine of turbines) {
    const expectedY = groundHeightAt(turbine.x, turbine.z);
    assert.equal(turbine.y, expectedY);
    assert.ok(turbine.y > 1.5, `turbine ${turbine.id} should sit on elevated ridge`);
    assert.ok(turbine.ratedMw >= 5 && turbine.ratedMw <= 8);
  }
});

test('generated Nordic pine trees sit above fjord shoreline on gentle snow slopes', () => {
  const trees = generatePineSites(80);
  assert.equal(trees.length, 80);

  for (const tree of trees) {
    assert.ok(tree.y >= 0.65, 'trees must stay above fjord water/ice level');
    assert.equal(tree.y, groundHeightAt(tree.x, tree.z));
    assert.ok(terrainSlopeAt(tree.x, tree.z) < 0.7);
  }
});

test('generated glacial erratic boulders sit grounded along shorelines and talus aprons', () => {
  const boulders = generateBoulderSites(50);
  assert.equal(boulders.length, 50);

  for (const b of boulders) {
    const surfaceY = groundHeightAt(b.x, b.z);
    assert.ok(Math.abs(b.y - (surfaceY - 0.12)) < 1e-6);
    assert.ok(b.scaleX > 0.4 && b.scaleY > 0.25);
  }
});
