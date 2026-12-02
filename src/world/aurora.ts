import * as THREE from 'three';

export interface AuroraSystem {
  group: THREE.Group;
  update: (elapsedTime: number, pulseBoost: number) => void;
  dispose: () => void;
}

const AURORA_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uPhase;
  varying vec2 vUv;
  varying float vFold;

  void main() {
    vUv = uv;
    vec3 pos = position;

    float heightRatio = smoothstep(0.0, 0.85, uv.y);
    float waveA = sin(uv.x * 9.0 + uTime * 0.26 + uPhase) * 5.2;
    float waveB = cos(uv.x * 17.0 - uTime * 0.19 + uPhase * 1.4) * 2.6;
    float waveC = sin(uv.x * 29.0 + uTime * 0.34 - uPhase * 0.8) * 1.1;

    float displacement = waveA + waveB + waveC;
    pos.z += displacement * (0.45 + heightRatio * 0.85);
    pos.x += cos(uv.x * 11.0 + uTime * 0.21 + uPhase) * 2.4 * heightRatio;
    pos.y += sin(uv.x * 6.0 + uTime * 0.16 + uPhase) * 2.1 * heightRatio;

    vFold = displacement;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const AURORA_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uPhase;
  uniform float uIntensity;
  varying vec2 vUv;
  varying float vFold;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = p * 2.04 + vec2(1.7, 9.2);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    // Domain-warped geomagnetic field-aligned vertical ionization striations
    float warp = fbm(vec2(vUv.x * 8.0 + uTime * 0.05 + uPhase, vUv.y * 1.4));
    float rayFine = noise(vec2(vUv.x * 68.0 + warp * 4.5 - uTime * 0.18 + uPhase, vUv.y * 0.85));
    float rayCoarse = noise(vec2(vUv.x * 22.0 - uTime * 0.11 + uPhase * 1.6, vUv.y * 1.3));

    float curtain = smoothstep(0.24, 0.88, rayFine * 0.58 + rayCoarse * 0.42);
    // Sharp bright lower emission boundary (E-layer ~105km) tapering upward into corona
    float lowerEdge = smoothstep(0.0, 0.14, vUv.y) * (1.35 - smoothstep(0.08, 0.42, vUv.y) * 0.45);
    float upperFade = pow(1.0 - smoothstep(0.22, 1.0, vUv.y), 1.45);
    float sideFade = smoothstep(0.0, 0.14, vUv.x) * (1.0 - smoothstep(0.86, 1.0, vUv.x));

    // Atmospheric spectral lines: 557.7nm oxygen green -> 427.8nm nitrogen cyan -> 630nm violet/crimson
    vec3 oxygenGreen = vec3(0.08, 0.98, 0.56);
    vec3 nitrogenCyan = vec3(0.18, 0.82, 1.0);
    vec3 upperViolet = vec3(0.68, 0.24, 0.96);

    float foldShimmer = clamp(0.5 + vFold * 0.06, 0.0, 1.0);
    vec3 lowCol = mix(oxygenGreen, nitrogenCyan, smoothstep(0.08, 0.45, vUv.y) * 0.65 + foldShimmer * 0.2);
    vec3 color = mix(lowCol, upperViolet, smoothstep(0.36, 0.88, vUv.y));

    float brilliance = 1.15 + uIntensity * 0.55 + pow(rayFine, 2.0) * 0.45;
    float alpha = curtain * lowerEdge * upperFade * sideFade * uIntensity;

    gl_FragColor = vec4(color * brilliance, clamp(alpha, 0.0, 0.88));
  }
`;

export function createAuroraSystem(): AuroraSystem {
  const group = new THREE.Group();
  group.name = 'AuroraBorealis';

  const materials: THREE.ShaderMaterial[] = [];
  const geometries: THREE.BufferGeometry[] = [];

  const ribbons = [
    { radius: 84, height: 34, y: 31, zOffset: -18, arc: Math.PI * 1.16, phase: 0.0, baseIntensity: 0.58 },
    { radius: 96, height: 38, y: 35, zOffset: -24, arc: Math.PI * 1.02, phase: 1.85, baseIntensity: 0.48 },
    { radius: 108, height: 42, y: 39, zOffset: -30, arc: Math.PI * 0.88, phase: 3.7, baseIntensity: 0.38 },
    { radius: 74, height: 28, y: 28, zOffset: -14, arc: Math.PI * 0.92, phase: 5.1, baseIntensity: 0.44 },
    { radius: 120, height: 44, y: 42, zOffset: -36, arc: Math.PI * 0.78, phase: 2.9, baseIntensity: 0.32 },
  ];

  for (const cfg of ribbons) {
    const geom = new THREE.CylinderGeometry(
      cfg.radius,
      cfg.radius * 0.95,
      cfg.height,
      96,
      16,
      true,
      Math.PI - cfg.arc * 0.5,
      cfg.arc,
    );
    geometries.push(geom);

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPhase: { value: cfg.phase },
        uIntensity: { value: cfg.baseIntensity },
      },
      vertexShader: AURORA_VERTEX_SHADER,
      fragmentShader: AURORA_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    mat.userData.baseIntensity = cfg.baseIntensity;
    materials.push(mat);

    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.set(0, cfg.y, cfg.zOffset);
    mesh.rotation.x = 0.09;
    group.add(mesh);
  }

  return {
    group,
    update: (elapsedTime: number, pulseBoost: number) => {
      for (const mat of materials) {
        mat.uniforms.uTime.value = elapsedTime;
        const base = mat.userData.baseIntensity as number;
        mat.uniforms.uIntensity.value = base + Math.min(0.45, pulseBoost * 0.42);
      }
    },
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
