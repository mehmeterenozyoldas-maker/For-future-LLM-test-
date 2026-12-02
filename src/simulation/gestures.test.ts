import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyDeadzone,
  computePinchState,
  mapLeftHandToOrbitControls,
  mapRightHandToConductor,
  classifyHands,
  type NormalizedLandmark2D,
} from './gestures';

function makeHand(x: number, y: number, thumbOffset = 0.1): NormalizedLandmark2D[] {
  const pts: NormalizedLandmark2D[] = Array.from({ length: 21 }, () => ({ x, y, z: 0 }));
  pts[0] = { x, y: y + 0.05, z: 0 };
  pts[9] = { x, y: y - 0.05, z: 0 };
  pts[4] = { x: x - thumbOffset, y, z: 0 };
  pts[8] = { x, y, z: 0 };
  return pts;
}

test('applyDeadzone zeroes values inside deadzone and rescales edges smoothly', () => {
  assert.equal(applyDeadzone(0.1, 0.2), 0);
  assert.equal(applyDeadzone(-0.19, 0.2), 0);
  assert.equal(applyDeadzone(1, 0.2), 1);
  assert.equal(applyDeadzone(-1, 0.2), -1);
  assert.ok(Math.abs(applyDeadzone(0.6, 0.2) - 0.5) < 1e-6);
});

test('computePinchState respects hysteresis thresholds', () => {
  const thumb = { x: 0.5, y: 0.5, z: 0 };
  const closeIndex = { x: 0.52, y: 0.51, z: 0 }; // dist ~0.022
  const midIndex = { x: 0.56, y: 0.5, z: 0 }; // dist 0.06 (between 0.052 and 0.072)
  const farIndex = { x: 0.65, y: 0.5, z: 0 }; // dist 0.15

  assert.equal(computePinchState(thumb, closeIndex, false).isPinching, true);
  assert.equal(computePinchState(thumb, midIndex, false).isPinching, false);
  assert.equal(computePinchState(thumb, midIndex, true).isPinching, true);
  assert.equal(computePinchState(thumb, farIndex, true).isPinching, false);
});

test('mapLeftHandToOrbitControls maps palm movement around deadzone', () => {
  const centered = mapLeftHandToOrbitControls(makeHand(0.5, 0.5), true);
  assert.equal(centered.isActive, true);
  assert.equal(centered.azimuthDelta, 0);
  assert.equal(centered.zoomDelta, 0);

  // On mirrored view, raw x=0.1 corresponds to screenX=0.9 (right side -> positive orbit)
  const movedRight = mapLeftHandToOrbitControls(makeHand(0.1, 0.2), true);
  assert.ok(movedRight.azimuthDelta > 0.7);
  assert.ok(movedRight.zoomDelta < -0.5);
});

test('mapRightHandToConductor produces accurate NDC and pinch trigger', () => {
  // Raw x=0.25 -> mirrored screenX=0.75 -> ndcX=0.5, y=0.25 -> ndcY=0.5
  const hand = makeHand(0.25, 0.25, 0.02);
  const conductor = mapRightHandToConductor(hand, false, true);
  assert.ok(conductor !== null);
  assert.ok(Math.abs(conductor.ndcX - 0.5) < 1e-6);
  assert.ok(Math.abs(conductor.ndcY - 0.5) < 1e-6);
  assert.equal(conductor.isPinching, true);
});

test('classifyHands separates Left and Right MediaPipe hands cleanly', () => {
  const left = makeHand(0.7, 0.5);
  const right = makeHand(0.3, 0.5);
  const classified = classifyHands(
    [right, left],
    [[{ categoryName: 'Right' }], [{ categoryName: 'Left' }]],
  );
  assert.equal(classified.leftHand, left);
  assert.equal(classified.rightHand, right);
});
