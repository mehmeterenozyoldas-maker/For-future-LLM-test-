import * as THREE from 'three';
import type { CityGridHub, TurbineRig } from './assets';
import type { ProceduralTextures } from './materials';

interface StreamParticle {
  turbineIndex: number;
  progress: number;
  speed: number;
  radialOffset: THREE.Vector3;
}

interface BurstParticle {
  active: boolean;
  turbineIndex: number;
  progress: number;
  speed: number;
  jitter: THREE.Vector3;
  age: number;
}

interface ShockwaveShell {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  active: boolean;
  age: number;
  maxAge: number;
  maxScale: number;
}

export interface EnergyFlowSystem {
  group: THREE.Group;
  triggerTurbineBurst: (turbineId: string, induceNeighbors?: boolean) => void;
  triggerAllBursts: () => void;
  update: (dt: number, elapsed: number, rigs: TurbineRig[], hub: CityGridHub) => number;
  dispose: () => void;
}

const STREAM_PARTICLE_COUNT = 640;
const BURST_PARTICLE_COUNT = 460;
const SHOCKWAVE_POOL_SIZE = 16;

const CONDUIT_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const CONDUIT_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uBoost;
  uniform float uPhase;
  varying vec2 vUv;

  void main() {
    // Traveling electromagnetic HVDC wave packets from mountain (u=0) -> city hub (u=1)
    float speed = 0.55 + uBoost * 1.1;
    float wave1 = sin((vUv.x * 14.0 - uTime * speed * 6.0) + uPhase) * 0.5 + 0.5;
    float wave2 = pow(sin((vUv.x * 5.0 - uTime * speed * 3.5) + uPhase * 1.3) * 0.5 + 0.5, 4.0);

    vec3 baseCyan = vec3(0.14, 0.62, 0.96);
    vec3 surgeGold = vec3(0.42, 0.98, 0.78);
    vec3 hotCore = vec3(0.95, 0.98, 1.0);

    vec3 col = mix(baseCyan, surgeGold, clamp(uBoost * 0.8 + wave2 * 0.45, 0.0, 1.0));
    col = mix(col, hotCore, wave2 * (0.45 + uBoost * 0.5));

    float alpha = 0.22 + wave1 * 0.24 + wave2 * (0.45 + uBoost * 0.35);
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.95));
  }
`;

const SHOCKWAVE_VERTEX_SHADER = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewPos;
  void main() {
    vNormal = normalize(normalMatrix * normal);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const SHOCKWAVE_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec3 vNormal;
  varying vec3 vViewPos;
  void main() {
    vec3 viewDir = normalize(vViewPos);
    float fresnel = pow(1.0 - abs(dot(viewDir, vNormal)), 2.4);
    gl_FragColor = vec4(uColor * 1.4, fresnel * uOpacity);
  }
`;

export function createEnergyFlowSystem(
  rigs: TurbineRig[],
  hub: CityGridHub,
  textures: ProceduralTextures,
): EnergyFlowSystem {
  const group = new THREE.Group();
  group.name = 'ElectricEnergyFlow';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const curves: THREE.CatmullRomCurve3[] = [];
  const conduitMaterials: THREE.ShaderMaterial[] = [];

  rigs.forEach((rig, idx) => {
    const start = rig.nacelleWorldPos.clone();

    let bestReceiver = hub.receiverPositions[0];
    let bestDist = Infinity;
    for (const rec of hub.receiverPositions) {
      const d = start.distanceToSquared(rec);
      if (d < bestDist) {
        bestDist = d;
        bestReceiver = rec;
      }
    }

    const mid1 = start.clone().lerp(bestReceiver, 0.34);
    mid1.y += 3.6;
    const mid2 = start.clone().lerp(bestReceiver, 0.72);
    mid2.y = Math.max(mid2.y, bestReceiver.y + 2.2);

    const curve = new THREE.CatmullRomCurve3([
      start,
      mid1,
      mid2,
      bestReceiver.clone(),
      hub.hubCenterWorld.clone(),
    ]);
    curves.push(curve);

    // Sculpted luminous HVDC flux conduit tube with custom phase-wave shader
    const tubeGeom = new THREE.TubeGeometry(curve, 44, 0.085, 6, false);
    geometries.push(tubeGeom);

    const conduitMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uBoost: { value: 0 },
        uPhase: { value: idx * 0.92 },
      },
      vertexShader: CONDUIT_VERTEX_SHADER,
      fragmentShader: CONDUIT_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    materials.push(conduitMat);
    conduitMaterials.push(conduitMat);

    group.add(new THREE.Mesh(tubeGeom, conduitMat));
  });

  // 1. High-speed Continuous Electric Flux Particles
  const streamPositions = new Float32Array(STREAM_PARTICLE_COUNT * 3);
  const streamColors = new Float32Array(STREAM_PARTICLE_COUNT * 3);
  const streamParticles: StreamParticle[] = [];

  const colorCyan = new THREE.Color('#38bdf8');
  const colorWhite = new THREE.Color('#f0f9ff');
  const colorAurora = new THREE.Color('#34d399');

  for (let i = 0; i < STREAM_PARTICLE_COUNT; i++) {
    const turbineIndex = i % rigs.length;
    const progress = (i / STREAM_PARTICLE_COUNT + Math.random() * 0.14) % 1;
    streamParticles.push({
      turbineIndex,
      progress,
      speed: 0.36 + Math.random() * 0.24,
      radialOffset: new THREE.Vector3(
        (Math.random() - 0.5) * 0.42,
        (Math.random() - 0.5) * 0.42,
        (Math.random() - 0.5) * 0.42,
      ),
    });

    const c = i % 5 === 0 ? colorWhite : i % 3 === 0 ? colorAurora : colorCyan;
    streamColors[i * 3] = c.r;
    streamColors[i * 3 + 1] = c.g;
    streamColors[i * 3 + 2] = c.b;
  }

  const streamGeom = new THREE.BufferGeometry();
  streamGeom.setAttribute('position', new THREE.BufferAttribute(streamPositions, 3));
  streamGeom.setAttribute('color', new THREE.BufferAttribute(streamColors, 3));
  geometries.push(streamGeom);

  const streamMat = new THREE.PointsMaterial({
    size: 1.28,
    map: textures.glowSprite,
    vertexColors: true,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  materials.push(streamMat);

  const streamPoints = new THREE.Points(streamGeom, streamMat);
  streamPoints.frustumCulled = false;
  group.add(streamPoints);

  // 2. Pinch / Pulse Plasma Surge Packet Pool
  const burstPositions = new Float32Array(BURST_PARTICLE_COUNT * 3);
  const burstColors = new Float32Array(BURST_PARTICLE_COUNT * 3);
  const burstParticles: BurstParticle[] = [];

  const surgeGold = new THREE.Color('#fde047');
  const surgeWhite = new THREE.Color('#ffffff');
  const surgeEmerald = new THREE.Color('#34d399');

  for (let i = 0; i < BURST_PARTICLE_COUNT; i++) {
    burstParticles.push({
      active: false,
      turbineIndex: 0,
      progress: 0,
      speed: 0.95,
      jitter: new THREE.Vector3(),
      age: 0,
    });
    burstPositions[i * 3 + 1] = -999;
    const c = i % 3 === 0 ? surgeGold : i % 2 === 0 ? surgeWhite : surgeEmerald;
    burstColors[i * 3] = c.r;
    burstColors[i * 3 + 1] = c.g;
    burstColors[i * 3 + 2] = c.b;
  }

  const burstGeom = new THREE.BufferGeometry();
  burstGeom.setAttribute('position', new THREE.BufferAttribute(burstPositions, 3));
  burstGeom.setAttribute('color', new THREE.BufferAttribute(burstColors, 3));
  geometries.push(burstGeom);

  const burstMat = new THREE.PointsMaterial({
    size: 2.45,
    map: textures.glowSprite,
    vertexColors: true,
    transparent: true,
    opacity: 1.0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  materials.push(burstMat);

  const burstPoints = new THREE.Points(burstGeom, burstMat);
  burstPoints.frustumCulled = false;
  group.add(burstPoints);

  // 3. Spherical Fresnel Electromagnetic Shockwave Shells
  const shellGeom = new THREE.SphereGeometry(1.0, 24, 16);
  geometries.push(shellGeom);
  const shockwaves: ShockwaveShell[] = [];
  for (let i = 0; i < SHOCKWAVE_POOL_SIZE; i++) {
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color('#34d399') },
        uOpacity: { value: 0 },
      },
      vertexShader: SHOCKWAVE_VERTEX_SHADER,
      fragmentShader: SHOCKWAVE_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    materials.push(mat);
    const mesh = new THREE.Mesh(shellGeom, mat);
    mesh.visible = false;
    group.add(mesh);
    shockwaves.push({ mesh, material: mat, active: false, age: 0, maxAge: 0.9, maxScale: 6.5 });
  }

  const _pt = new THREE.Vector3();

  function spawnShockwave(pos: THREE.Vector3, colorHex = '#34d399', maxAge = 0.85, maxScale = 6.2) {
    const shell = shockwaves.find((s) => !s.active) ?? shockwaves[0];
    shell.active = true;
    shell.age = 0;
    shell.maxAge = maxAge;
    shell.maxScale = maxScale;
    shell.mesh.visible = true;
    shell.mesh.position.copy(pos);
    shell.mesh.scale.setScalar(1);
    shell.material.uniforms.uColor.value.set(colorHex);
    shell.material.uniforms.uOpacity.value = 0.95;
  }

  function triggerTurbineBurstByIndex(turbineIndex: number, count = 42, induceNeighbors = false) {
    const rig = rigs[turbineIndex];
    if (!rig) return;

    rig.boostEnergy = Math.min(1.6, rig.boostEnergy + 1.05);
    spawnShockwave(rig.nacelleWorldPos, '#34d399', 0.85, 6.8);

    // Sympathetic harmonic induction across same-region turbines
    if (induceNeighbors) {
      rigs.forEach((other, j) => {
        if (j !== turbineIndex && other.site.region === rig.site.region) {
          other.boostEnergy = Math.min(1.4, other.boostEnergy + 0.45);
        }
      });
    }

    let spawned = 0;
    for (let i = 0; i < BURST_PARTICLE_COUNT && spawned < count; i++) {
      const p = burstParticles[i];
      if (!p.active) {
        p.active = true;
        p.turbineIndex = turbineIndex;
        p.progress = Math.random() * 0.05;
        p.speed = 0.82 + Math.random() * 0.48;
        p.age = 0;
        p.jitter.set(
          (Math.random() - 0.5) * 1.1,
          (Math.random() - 0.5) * 1.1,
          (Math.random() - 0.5) * 1.1,
        );
        spawned++;
      }
    }
  }

  function triggerTurbineBurst(turbineId: string, induceNeighbors = true) {
    const idx = rigs.findIndex((r) => r.site.id === turbineId);
    if (idx !== -1) {
      triggerTurbineBurstByIndex(idx, 48, induceNeighbors);
    }
  }

  function triggerAllBursts() {
    rigs.forEach((_, idx) => triggerTurbineBurstByIndex(idx, 28, false));
    spawnShockwave(hub.hubCenterWorld, '#fde047', 1.25, 11.5);
  }

  function update(dt: number, elapsed: number, currentRigs: TurbineRig[], currentHub: CityGridHub): number {
    let activeSurgeCount = 0;
    const clampedDt = Math.min(dt, 0.05);

    // Update luminous HVDC flux conduit shaders
    for (let i = 0; i < conduitMaterials.length; i++) {
      conduitMaterials[i].uniforms.uTime.value = elapsed;
      conduitMaterials[i].uniforms.uBoost.value = currentRigs[i]?.boostEnergy ?? 0;
    }

    // Continuous flux particles
    const sPos = streamGeom.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < STREAM_PARTICLE_COUNT; i++) {
      const p = streamParticles[i];
      const rig = currentRigs[p.turbineIndex];
      const speedMult = 1 + (rig?.boostEnergy ?? 0) * 1.45;
      p.progress += clampedDt * p.speed * speedMult;
      if (p.progress >= 1) p.progress -= 1;

      const curve = curves[p.turbineIndex];
      curve.getPointAt(p.progress, _pt);
      const envelope = Math.sin(p.progress * Math.PI);
      sPos.setXYZ(
        i,
        _pt.x + p.radialOffset.x * envelope,
        _pt.y + p.radialOffset.y * envelope,
        _pt.z + p.radialOffset.z * envelope,
      );
    }
    sPos.needsUpdate = true;

    // Burst plasma packets
    const bPos = burstGeom.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < BURST_PARTICLE_COUNT; i++) {
      const p = burstParticles[i];
      if (!p.active) continue;

      activeSurgeCount++;
      p.progress += clampedDt * p.speed;
      p.age += clampedDt;

      if (p.progress >= 1) {
        p.active = false;
        bPos.setXYZ(i, 0, -999, 0);
        currentHub.surgeFlash = Math.min(1.6, currentHub.surgeFlash + 0.045);
        continue;
      }

      const curve = curves[p.turbineIndex];
      curve.getPointAt(p.progress, _pt);
      const scatter = (1 - p.progress) * Math.sin(p.progress * Math.PI);
      bPos.setXYZ(
        i,
        _pt.x + p.jitter.x * scatter,
        _pt.y + p.jitter.y * scatter,
        _pt.z + p.jitter.z * scatter,
      );
    }
    bPos.needsUpdate = true;

    // Spherical Fresnel shockwave shells
    for (const shell of shockwaves) {
      if (!shell.active) continue;
      shell.age += clampedDt;
      const t = shell.age / shell.maxAge;
      if (t >= 1) {
        shell.active = false;
        shell.mesh.visible = false;
        continue;
      }
      const easeOut = 1 - (1 - t) * (1 - t);
      shell.mesh.scale.setScalar(1 + easeOut * shell.maxScale);
      shell.material.uniforms.uOpacity.value = (1 - t) * (1 - t) * 0.92;
    }

    // City Hub Core, Toroidal Containment Rings & Skyline Illumination Surge
    currentHub.surgeFlash = Math.max(0, currentHub.surgeFlash - clampedDt * 1.25);
    currentHub.coreMaterial.emissiveIntensity = 2.0 + currentHub.surgeFlash * 2.8;
    currentHub.buildingMaterial.emissiveIntensity = 0.85 + currentHub.surgeFlash * 1.15;
    currentHub.ringMaterial.opacity = 0.65 + Math.min(0.35, currentHub.surgeFlash * 0.35);

    if (currentHub.torusRings[0]) {
      currentHub.torusRings[0].rotation.y += clampedDt * (0.9 + currentHub.surgeFlash * 2.2);
    }
    if (currentHub.torusRings[1]) {
      currentHub.torusRings[1].rotation.y -= clampedDt * (1.2 + currentHub.surgeFlash * 2.6);
    }

    return activeSurgeCount;
  }

  return {
    group,
    triggerTurbineBurst,
    triggerAllBursts,
    update,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
