export interface NormalizedLandmark2D {
  x: number;
  y: number;
  z?: number;
}

export interface HandednessCategory {
  categoryName?: string;
  displayName?: string;
}

export interface OrbitControlVector {
  azimuthDelta: number;
  zoomDelta: number;
  pitchDelta: number;
  isActive: boolean;
}

export interface ConductorPointer {
  ndcX: number;
  ndcY: number;
  viewportX: number;
  viewportY: number;
  pinchDistance: number;
  isPinching: boolean;
}

export interface ClassifiedHands {
  leftHand: NormalizedLandmark2D[] | null;
  rightHand: NormalizedLandmark2D[] | null;
}

const PINCH_ENTER_THRESHOLD = 0.052;
const PINCH_EXIT_THRESHOLD = 0.072;

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Applies a symmetric deadzone around 0 and rescales the remaining range to [-1, 1].
 */
export function applyDeadzone(value: number, deadzone = 0.16): number {
  const clamped = clamp(value, -1, 1);
  if (Math.abs(clamped) <= deadzone) {
    return 0;
  }
  const sign = Math.sign(clamped);
  return sign * ((Math.abs(clamped) - deadzone) / (1 - deadzone));
}

/**
 * Computes pinch state with hysteresis so small tracking jitter doesn't cause
 * rapid pinch on/off flickering.
 */
export function computePinchState(
  thumbTip: NormalizedLandmark2D,
  indexTip: NormalizedLandmark2D,
  wasPinching: boolean,
  enterThreshold = PINCH_ENTER_THRESHOLD,
  exitThreshold = PINCH_EXIT_THRESHOLD,
): { isPinching: boolean; distance: number } {
  const dx = thumbTip.x - indexTip.x;
  const dy = thumbTip.y - indexTip.y;
  const dz = (thumbTip.z ?? 0) - (indexTip.z ?? 0);
  const distance = Math.hypot(dx, dy, dz * 0.5);

  const isPinching = wasPinching
    ? distance < exitThreshold
    : distance < enterThreshold;

  return { isPinching, distance };
}

/**
 * Maps Left Hand palm/wrist position to virtual joystick camera orbit & zoom deltas.
 * On an unmirrored front-facing webcam, moving physical left hand left increases raw x
 * (so we invert x when mirrored = true so moving hand right orbits right).
 */
export function mapLeftHandToOrbitControls(
  landmarks: NormalizedLandmark2D[] | null,
  mirrored = true,
  deadzone = 0.16,
): OrbitControlVector {
  if (!landmarks || landmarks.length < 10) {
    return { azimuthDelta: 0, zoomDelta: 0, pitchDelta: 0, isActive: false };
  }

  // Average wrist (0) and middle MCP (9) for stable palm center
  const wrist = landmarks[0];
  const palm = landmarks[9];
  const rawX = (wrist.x + palm.x) * 0.5;
  const rawY = (wrist.y + palm.y) * 0.5;

  const screenX = mirrored ? 1 - rawX : rawX;
  const normalizedX = (screenX - 0.5) * 2; // [-1, 1], right is +1
  const normalizedY = (rawY - 0.5) * 2; // [-1, 1], down is +1

  const azimuthDelta = applyDeadzone(normalizedX, deadzone);
  const vertical = applyDeadzone(normalizedY, deadzone);

  // Moving hand up (negative vertical) zooms closer & tilts slightly lower; down zooms out
  return {
    azimuthDelta,
    zoomDelta: vertical,
    pitchDelta: vertical * 0.65,
    isActive: true,
  };
}

/**
 * Maps Right Hand index fingertip (landmark 8) + thumb tip (landmark 4)
 * to screen-space NDC [-1, 1] for Three.js Raycaster and viewport % [0, 100].
 */
export function mapRightHandToConductor(
  landmarks: NormalizedLandmark2D[] | null,
  wasPinching: boolean,
  mirrored = true,
): ConductorPointer | null {
  if (!landmarks || landmarks.length <= 8) {
    return null;
  }

  const thumbTip = landmarks[4];
  const indexTip = landmarks[8];

  const screenX = clamp(mirrored ? 1 - indexTip.x : indexTip.x, 0, 1);
  const screenY = clamp(indexTip.y, 0, 1);

  const ndcX = screenX * 2 - 1;
  const ndcY = -(screenY * 2 - 1);

  const pinch = computePinchState(thumbTip, indexTip, wasPinching);

  return {
    ndcX,
    ndcY,
    viewportX: screenX * 100,
    viewportY: screenY * 100,
    pinchDistance: pinch.distance,
    isPinching: pinch.isPinching,
  };
}

/**
 * Separates MediaPipe detected hands into Left Hand (Navigation) and Right Hand (Conductor).
 * Note: MediaPipe returns subject-centric handedness on unmirrored webcam frames
 * ("Left" = user's physical left hand; "Right" = user's physical right hand).
 */
export function classifyHands(
  landmarksList: NormalizedLandmark2D[][],
  handednessList: HandednessCategory[][],
): ClassifiedHands {
  let leftHand: NormalizedLandmark2D[] | null = null;
  let rightHand: NormalizedLandmark2D[] | null = null;

  for (let i = 0; i < landmarksList.length; i++) {
    const landmarks = landmarksList[i];
    const label = (
      handednessList[i]?.[0]?.categoryName ??
      handednessList[i]?.[0]?.displayName ??
      ''
    ).toLowerCase();

    if (label === 'left' && !leftHand) {
      leftHand = landmarks;
    } else if (label === 'right' && !rightHand) {
      rightHand = landmarks;
    } else if (!rightHand) {
      rightHand = landmarks;
    } else if (!leftHand) {
      leftHand = landmarks;
    }
  }

  return { leftHand, rightHand };
}
