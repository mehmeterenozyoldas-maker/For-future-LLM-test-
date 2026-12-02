export interface WindSample {
  vx: number;
  vy: number;
  vz: number;
  speed: number;
  yawAngle: number;
}

/**
 * Computes a smooth, divergence-free-inspired 3D arctic wind vector field
 * flowing across the Norrland valley using trig curl potentials.
 */
export function sampleWindField(x: number, y: number, z: number, time: number): WindSample {
  const scale = 0.032;
  const px = x * scale;
  const pz = z * scale;

  // Stream-function derivatives for smooth swirling valley gusts
  const psiX = Math.sin(pz * 1.7 + time * 0.28) * Math.cos(px * 1.1 - time * 0.16);
  const psiZ = Math.cos(px * 1.5 - time * 0.22) * Math.sin(pz * 1.3 + time * 0.19);

  // Prevailing arctic wind blows gently from NW/N toward the valley & fjord (+z, +x)
  const altitudeBoost = 1 + Math.min(1.1, Math.max(0, y) * 0.035);
  const vx = (2.4 + psiX * 2.1) * altitudeBoost;
  const vz = (5.8 + psiZ * 2.4) * altitudeBoost;
  const vy = Math.sin(px * 2.2 + pz * 1.8 + time * 0.4) * 0.45;

  const speed = Math.hypot(vx, vy, vz);
  const yawAngle = Math.atan2(vx, vz);

  return { vx, vy, vz, speed, yawAngle };
}

/**
 * Aerodynamic wind-turbine power curve (cubic Betz-limited regime between cut-in 3 m/s and rated 12 m/s),
 * amplified temporarily by conductor pinch/surge excitation.
 */
export function computeTurbineOutputMw(
  windSpeed: number,
  ratedMw: number,
  surgeBoost = 0,
): number {
  const cutIn = 2.8;
  const ratedSpeed = 11.5;

  if (windSpeed <= cutIn) {
    return 0;
  }

  const normalized = Math.min(1, (windSpeed - cutIn) / (ratedSpeed - cutIn));
  const cubicFraction = 0.22 + 0.78 * (normalized * normalized * (3 - 2 * normalized));
  const surgeMultiplier = 1 + Math.max(0, surgeBoost) * 0.68;

  return ratedMw * cubicFraction * surgeMultiplier;
}
