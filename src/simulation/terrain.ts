export interface TurbineSite {
  id: string;
  name: string;
  region: string;
  x: number;
  y: number;
  z: number;
  ratedMw: number;
  yawAngle: number;
  scale: number;
}

export interface TreeSite {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotationY: number;
  tint: number;
}

export interface BoulderSite {
  x: number;
  y: number;
  z: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  rotationY: number;
  rotationX: number;
  tint: number;
}

function hash2D(ix: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function smoothNoise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2D(ix, iz);
  const b = hash2D(ix + 1, iz);
  const c = hash2D(ix, iz + 1);
  const d = hash2D(ix + 1, iz + 1);

  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm2D(x: number, z: number, octaves = 5): number {
  let value = 0;
  let amplitude = 0.5;
  let freq = 1.0;
  for (let i = 0; i < octaves; i++) {
    value += amplitude * smoothNoise2D(x * freq, z * freq);
    freq *= 2.08;
    amplitude *= 0.48;
  }
  return value;
}

function ridgedFbm2D(x: number, z: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.52;
  let freq = 1.0;
  let weight = 1.0;
  for (let i = 0; i < octaves; i++) {
    const n = smoothNoise2D(x * freq, z * freq);
    let signal = 1.0 - Math.abs(n * 2.0 - 1.0);
    signal = signal * signal * weight;
    weight = Math.max(0, Math.min(1, signal * 1.75));
    sum += signal * amp;
    freq *= 2.15;
    amp *= 0.5;
  }
  return sum;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Computes domain-warped glacial Norrland alpine & fjord heightfield at world (x, z).
 * - Central fjord bay around (0, 0) & southern glacial inlet stay at/below sea-ice level (y <= 0).
 * - Gentle talus snow aprons rise smoothly from shoreline (radius 18m..30m) into
 *   jagged ridged-multifractal alpine massifs hosting the wind farms.
 */
export function groundHeightAt(x: number, z: number): number {
  const dist = Math.hypot(x, z);

  // Carved fjord bay + meandering southern glacial inlet (extends south for z > 2)
  const channelCenterX = Math.sin(z * 0.045) * 6.5;
  const inFjordBay = 1 - smoothstep(12.0, 18.5, dist);
  const southInlet =
    z > 0
      ? Math.exp(-((x - channelCenterX) ** 2) / 260) * smoothstep(0, 16, z)
      : 0;
  const waterMask = Math.max(inFjordBay, southInlet * 0.94);

  // Broad, concave-upward snow apron rising gently from shoreline (r = 16..38m)
  const tShore = smoothstep(15.5, 38.0, dist);
  const talusMask = tShore * (0.45 + 0.55 * tShore);

  // Domain warp for organic glacial cirques & carved ridges
  const warpX = (fbm2D(x * 0.022 + 3.1, z * 0.022 - 1.4, 3) - 0.5) * 15.0;
  const warpZ = (fbm2D(x * 0.022 - 5.2, z * 0.022 + 6.7, 3) - 0.5) * 15.0;

  const wx = x + warpX;
  const wz = z + warpZ;

  const northBias = smoothstep(38, -42, z) * 0.72 + 0.42;
  const radialProfile = smoothstep(16, 48, dist) * (1 - 0.1 * smoothstep(82, 135, dist));

  const mainRidges = ridgedFbm2D(wx * 0.025 + 2.4, wz * 0.025 - 1.8, 4);
  const microDetail = fbm2D(x * 0.1 - 4.0, z * 0.1 + 8.3, 3);

  // Sculpted alpine massifs hosting the three Norrland wind farms + high flanking peaks
  const nwMassif = Math.exp(-((x + 31) ** 2 + (z + 22) ** 2) / 680) * 15.5;
  const neMassif = Math.exp(-((x - 32) ** 2 + (z + 21) ** 2) / 680) * 16.0;
  const northCirque = Math.exp(-((x - 1) ** 2 + (z + 45) ** 2) / 860) * 19.5;
  const farPeakLeft = Math.exp(-((x + 56) ** 2 + (z + 48) ** 2) / 960) * 24.5;
  const farPeakRight = Math.exp(-((x - 58) ** 2 + (z + 46) ** 2) / 960) * 23.5;

  const mountainHeight =
    (mainRidges * 18.0 + microDetail * 2.4) * radialProfile * northBias +
    nwMassif +
    neMassif +
    northCirque +
    farPeakLeft +
    farPeakRight;

  // Keep shoreline gently suppressed across the southern inlet while leaving north foothills smooth
  const inletCarve = southInlet * 0.92;
  const rawLand = mountainHeight * talusMask * (1 - inletCarve);
  return rawLand - 0.52 * waterMask;
}

/**
 * Estimates local terrain slope magnitude (0 = flat, >1 = steep cliff).
 */
export function terrainSlopeAt(x: number, z: number, step = 1.0): number {
  const hL = groundHeightAt(x - step, z);
  const hR = groundHeightAt(x + step, z);
  const hD = groundHeightAt(x, z - step);
  const hU = groundHeightAt(x, z + step);
  const dx = (hR - hL) / (2 * step);
  const dz = (hU - hD) / (2 * step);
  return Math.hypot(dx, dz);
}

const TURBINE_BLUEPRINTS: Array<{
  id: string;
  name: string;
  region: string;
  x: number;
  z: number;
  ratedMw: number;
  scale: number;
}> = [
  { id: 't-nw-1', name: 'Pite Ridge 01', region: 'West Ridge', x: -34, z: -18, ratedMw: 6.4, scale: 1.04 },
  { id: 't-nw-2', name: 'Pite Ridge 02', region: 'West Ridge', x: -26, z: -27, ratedMw: 6.6, scale: 1.08 },
  { id: 't-nw-3', name: 'Pite Ridge 03', region: 'West Ridge', x: -40, z: -31, ratedMw: 6.0, scale: 0.98 },
  { id: 't-nw-4', name: 'Arctic Spur 04', region: 'West Ridge', x: -23, z: -12, ratedMw: 5.8, scale: 0.95 },

  { id: 't-n-1', name: 'Torne Crest 05', region: 'North Crest', x: -11, z: -41, ratedMw: 7.0, scale: 1.12 },
  { id: 't-n-2', name: 'Torne Crest 06', region: 'North Crest', x: 1, z: -45, ratedMw: 7.4, scale: 1.16 },
  { id: 't-n-3', name: 'Torne Crest 07', region: 'North Crest', x: 14, z: -40, ratedMw: 6.8, scale: 1.1 },

  { id: 't-ne-1', name: 'Kalix Peak 08', region: 'East Ridge', x: 27, z: -24, ratedMw: 6.5, scale: 1.05 },
  { id: 't-ne-2', name: 'Kalix Peak 09', region: 'East Ridge', x: 37, z: -17, ratedMw: 6.2, scale: 1.02 },
  { id: 't-ne-3', name: 'Kalix Peak 10', region: 'East Ridge', x: 40, z: -30, ratedMw: 6.1, scale: 0.98 },
  { id: 't-ne-4', name: 'Skellefte Spur 11', region: 'East Ridge', x: 23, z: -11, ratedMw: 5.7, scale: 0.94 },
];

export function generateTurbineSites(): TurbineSite[] {
  return TURBINE_BLUEPRINTS.map((bp, index) => {
    const y = groundHeightAt(bp.x, bp.z);
    const angleToHub = Math.atan2(-bp.x, -bp.z);
    const yawAngle = angleToHub * 0.35 + ((index % 3) - 1) * 0.08;
    return {
      ...bp,
      y,
      yawAngle,
    };
  });
}

export function generatePineSites(count = 175): TreeSite[] {
  const sites: TreeSite[] = [];
  let attempt = 0;

  while (sites.length < count && attempt < count * 12) {
    attempt++;
    const r1 = hash2D(attempt * 1.13, 17.3);
    const r2 = hash2D(attempt * 2.41, 53.9);
    const r3 = hash2D(attempt * 3.77, 91.1);

    const angle = r1 * Math.PI * 2;
    const radius = 18.5 + r2 * 52;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const y = groundHeightAt(x, z);
    const slope = terrainSlopeAt(x, z);

    // Stay strictly above fjord sea-ice shoreline (y >= 0.65) and below rocky alpine peaks
    if (y >= 0.65 && y <= 10.5 && slope < 0.65) {
      sites.push({
        x,
        y,
        z,
        scale: 0.85 + r3 * 0.3,
        rotationY: r2 * Math.PI * 2,
        tint: 0.82 + r1 * 0.36,
      });
    }
  }

  return sites;
}

/**
 * Generates glacial erratic granite boulders clustered along shorelines and talus aprons.
 */
export function generateBoulderSites(count = 95): BoulderSite[] {
  const sites: BoulderSite[] = [];
  let attempt = 0;

  while (sites.length < count && attempt < count * 16) {
    attempt++;
    const r1 = hash2D(attempt * 2.17, 31.7);
    const r2 = hash2D(attempt * 3.91, 67.3);
    const r3 = hash2D(attempt * 5.23, 109.1);
    const r4 = hash2D(attempt * 7.11, 13.9);

    const angle = r1 * Math.PI * 2;
    const radius = 16.5 + r2 * 50;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const y = groundHeightAt(x, z);
    const slope = terrainSlopeAt(x, z);

    // Cluster along snowy shoreline edge (y 0.08..1.2) or talus cliff aprons (slope 0.25..0.82)
    const isShoreline = y >= 0.05 && y <= 1.25;
    const isTalus = y > 1.25 && y <= 14.0 && slope >= 0.24 && slope <= 0.82;

    if (isShoreline || isTalus) {
      const base = 0.55 + r3 * 0.95;
      sites.push({
        x,
        y: y - 0.12, // embed slightly so boulders never float on slopes
        z,
        scaleX: base * (0.85 + r4 * 0.4),
        scaleY: base * (0.55 + r3 * 0.4),
        scaleZ: base * (0.8 + r1 * 0.45),
        rotationY: r2 * Math.PI * 2,
        rotationX: (r4 - 0.5) * 0.35,
        tint: 0.78 + r3 * 0.34,
      });
    }
  }

  return sites;
}
