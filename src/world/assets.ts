import * as THREE from 'three';
import {
  groundHeightAt,
  terrainSlopeAt,
  type BoulderSite,
  type TurbineSite,
  type TreeSite,
} from '../simulation/terrain';
import type { ProceduralTextures } from './materials';
import { applyAlpineTerrainShader } from './shaders';

export interface TurbineRig {
  site: TurbineSite;
  group: THREE.Group;
  rotorGroup: THREE.Group;
  nacellePivot: THREE.Group;
  beaconMaterial: THREE.MeshStandardMaterial;
  strobeMaterial: THREE.MeshStandardMaterial;
  haloRing: THREE.Mesh;
  haloMaterial: THREE.MeshBasicMaterial;
  collider: THREE.Mesh;
  nacelleWorldPos: THREE.Vector3;
  baseRpm: number;
  boostEnergy: number;
  isHovered: boolean;
}

export interface CityGridHub {
  group: THREE.Group;
  coreMaterial: THREE.MeshStandardMaterial;
  buildingMaterial: THREE.MeshStandardMaterial;
  ringMaterial: THREE.MeshBasicMaterial;
  torusRings: THREE.Mesh[];
  receiverPositions: THREE.Vector3[];
  hubCenterWorld: THREE.Vector3;
  surgeFlash: number;
}

/**
 * Builds high-resolution Norrland glacial alpine terrain with domain-warped ridges
 * and custom onBeforeCompile sastrugi snow, granite strata, and valley mist shader.
 */
export function createSnowTerrainMesh(
  textures: ProceduralTextures,
  timeUniform: { value: number },
): {
  mesh: THREE.Mesh;
  dispose: () => void;
} {
  const size = 220;
  const segments = 176;
  const geometry = new THREE.PlaneGeometry(size, size, segments, segments);
  geometry.rotateX(-Math.PI / 2);

  const posAttr = geometry.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);

  const iceColor = new THREE.Color('#3b628c');
  const valleySnow = new THREE.Color('#7fa3ca');
  const highSnow = new THREE.Color('#c8ddf2');
  const ridgeRock = new THREE.Color('#223248');
  const tmpColor = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = groundHeightAt(x, z);
    posAttr.setY(i, y);

    const slope = terrainSlopeAt(x, z, 1.1);
    const dist = Math.hypot(x, z);

    if (y < 0.15) {
      const lakeBlend = Math.min(1, dist / 20.0);
      tmpColor.lerpColors(iceColor, valleySnow, lakeBlend * 0.65);
    } else {
      const heightRatio = Math.min(1, Math.max(0, y) / 20);
      tmpColor.lerpColors(valleySnow, highSnow, heightRatio);
      const altMask = Math.max(0, Math.min(1, (y - 3.8) / 3.8));
      const rockMix = Math.max(0, Math.min(0.78, (slope - 0.44) * 1.4)) * altMask;
      tmpColor.lerp(ridgeRock, rockMix);
    }

    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();

  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.78,
    metalness: 0.05,
    bumpMap: textures.snowBump,
    bumpScale: 0.28,
  });
  applyAlpineTerrainShader(material, timeUniform);

  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.name = 'NorrlandTerrain';

  return {
    mesh,
    dispose: () => {
      geometry.dispose();
      material.dispose();
    },
  };
}

/**
 * Parametric lofted NACA-inspired twisted airfoil blade BufferGeometry.
 * Lofts 14 radial stations with chord taper, camber, and aerodynamic pitch twist.
 */
function createLoftedAirfoilBladeGeometry(): THREE.BufferGeometry {
  const spanStations = 14;
  const profilePoints = 14;
  const bladeLength = 5.45;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let s = 0; s <= spanStations; s++) {
    const t = s / spanStations;
    const y = 0.24 + t * bladeLength;

    const rootBlend = Math.min(1, t / 0.18);
    const tipTaper = Math.pow(1 - Math.max(0, (t - 0.16) / 0.84), 0.72);
    const chord = 0.14 + rootBlend * 0.36 * tipTaper;
    const thickness = 0.14 * (1 - t * 0.78);
    const twist = (1 - t) * 0.38 + 0.06;
    const sweepBack = Math.pow(t, 2.2) * 0.25;

    const cosT = Math.cos(twist);
    const sinT = Math.sin(twist);

    for (let p = 0; p <= profilePoints; p++) {
      const u = p / profilePoints;
      const theta = u * Math.PI * 2;
      const rawX = Math.cos(theta) * chord * 0.5;
      const camber = (1 - Math.cos(theta)) * 0.065 * rootBlend * (1 - t * 0.5);
      const rawZ = Math.sin(theta) * thickness * (0.65 + 0.35 * Math.cos(theta * 0.5)) + camber;

      const x = rawX * cosT - rawZ * sinT - sweepBack * 0.45;
      const z = rawX * sinT + rawZ * cosT;

      positions.push(x, y, z);
      uvs.push(u, t);
    }
  }

  const rowStride = profilePoints + 1;
  for (let s = 0; s < spanStations; s++) {
    for (let p = 0; p < profilePoints; p++) {
      const a = s * rowStride + p;
      const b = a + 1;
      const c = (s + 1) * rowStride + p;
      const d = c + 1;

      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds composite 14-part Industrial Engineering Wind Turbines with calibrated CMF:
 * - Cast basalt concrete caisson + Signal-Amber maintenance safety collar
 * - Steel access door + warm amber bulkhead work light + perimeter handrail ring
 * - Brushed tubular mast with bolted flange rings & panel-seam micro-relief
 * - Aerodynamic nacelle fairing + side transformer blisters + graphite cooling radiators
 * - Rooftop helipad crane rail + ultrasonic anemometer + dual red/cyan aviation beacons
 * - Machined titanium pitch-bearing collars + lofted NACA blades with Arctic Signal-Red tips
 */
export function createWindTurbines(
  sites: TurbineSite[],
  textures: ProceduralTextures,
): {
  rigs: TurbineRig[];
  group: THREE.Group;
  colliders: THREE.Mesh[];
  dispose: () => void;
} {
  const group = new THREE.Group();
  group.name = 'WindFarms';

  // 1. Foundation & Base Transition Assemblies
  const plinthGeom = new THREE.CylinderGeometry(1.22, 1.58, 0.72, 8);
  plinthGeom.translate(0, 0.36, 0);

  const safetyCollarGeom = new THREE.CylinderGeometry(0.84, 0.88, 0.24, 16);
  safetyCollarGeom.translate(0, 0.84, 0);

  const collarGeom = new THREE.CylinderGeometry(0.64, 0.82, 1.55, 16);
  collarGeom.translate(0, 1.72, 0);

  const deckRingGeom = new THREE.CylinderGeometry(1.04, 1.04, 0.1, 16);
  deckRingGeom.translate(0, 2.48, 0);

  const handrailGeom = new THREE.TorusGeometry(1.0, 0.028, 6, 20);
  handrailGeom.rotateX(Math.PI / 2);
  handrailGeom.translate(0, 2.86, 0);

  const accessDoorGeom = new THREE.BoxGeometry(0.36, 0.88, 0.14);
  const doorLightGeom = new THREE.BoxGeometry(0.18, 0.06, 0.08);

  // 2. Tubular Tower Mast + Structural Bolted Flange Collars
  const towerGeom = new THREE.CylinderGeometry(0.33, 0.62, 11.4, 20);
  towerGeom.translate(0, 8.15, 0);

  const flangeGeom = new THREE.TorusGeometry(0.5, 0.032, 6, 20);
  flangeGeom.rotateX(Math.PI / 2);

  // 3. Industrial Nacelle Cowling, Side Gearbox Blisters, Cooling Louvers & Roof Rails
  const nacShape = new THREE.Shape();
  nacShape.moveTo(-0.5, -0.44);
  nacShape.lineTo(0.5, -0.44);
  nacShape.lineTo(0.44, 0.46);
  nacShape.lineTo(-0.44, 0.46);
  nacShape.closePath();

  const nacelleGeom = new THREE.ExtrudeGeometry(nacShape, {
    depth: 2.35,
    bevelEnabled: true,
    bevelSegments: 3,
    steps: 1,
    bevelSize: 0.14,
    bevelThickness: 0.16,
  });
  nacelleGeom.translate(0, 0, -1.3);

  const blisterGeom = new THREE.BoxGeometry(0.24, 0.46, 1.35);
  const louverGeom = new THREE.BoxGeometry(0.98, 0.34, 0.78);
  const roofRailGeom = new THREE.BoxGeometry(0.03, 0.24, 1.45);
  const sensorMastGeom = new THREE.CylinderGeometry(0.03, 0.04, 0.92, 6);
  const yawCollarGeom = new THREE.CylinderGeometry(0.42, 0.44, 0.32, 16);

  // 4. Lathe Ogive Nose Cone + Machined Titanium Blade-Root Pitch Bearings + Lofted Blades
  const spinnerPoints: THREE.Vector2[] = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const r = Math.sin((1 - t) * Math.PI * 0.5) * 0.46;
    const y = t * 1.18;
    spinnerPoints.push(new THREE.Vector2(r, y));
  }
  const spinnerGeom = new THREE.LatheGeometry(spinnerPoints, 20);
  spinnerGeom.rotateX(Math.PI / 2);

  const pitchBearingGeom = new THREE.CylinderGeometry(0.16, 0.2, 0.32, 12);
  pitchBearingGeom.translate(0, 0.22, 0);

  const bladeGeom = createLoftedAirfoilBladeGeometry();

  const shadowGeom = new THREE.CircleGeometry(3.0, 20);
  shadowGeom.rotateX(-Math.PI / 2);
  const haloGeom = new THREE.RingGeometry(1.55, 1.92, 36);
  const colliderGeom = new THREE.CylinderGeometry(3.2, 2.5, 17.8, 10);
  colliderGeom.translate(0, 8.9, 0);
  const beaconGeom = new THREE.SphereGeometry(0.15, 10, 10);

  // Calibrated Industrial CMF Materials
  const concreteMat = new THREE.MeshStandardMaterial({
    color: '#526275',
    roughness: 0.9,
    metalness: 0.06,
  });
  const safetyAmberMat = new THREE.MeshStandardMaterial({
    color: '#f59e0b',
    roughness: 0.4,
    metalness: 0.18,
  });
  const titaniumMat = new THREE.MeshStandardMaterial({
    color: '#334155',
    roughness: 0.28,
    metalness: 0.84,
  });
  const towerMat = new THREE.MeshStandardMaterial({
    color: '#e8eff7',
    roughness: 0.44,
    metalness: 0.16,
    bumpMap: textures.turbinePanelBump,
    bumpScale: 0.035,
  });
  const nacelleMat = new THREE.MeshPhysicalMaterial({
    color: '#f8fafc',
    roughness: 0.22,
    metalness: 0.18,
    clearcoat: 0.55,
    clearcoatRoughness: 0.24,
  });
  const graphiteMat = new THREE.MeshStandardMaterial({
    color: '#111827',
    roughness: 0.38,
    metalness: 0.85,
  });
  const warmWorkLightMat = new THREE.MeshStandardMaterial({
    color: '#fde68a',
    emissive: '#f59e0b',
    emissiveIntensity: 1.5,
    roughness: 0.3,
  });
  const spinnerMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    roughness: 0.18,
    metalness: 0.2,
    clearcoat: 0.65,
    clearcoatRoughness: 0.18,
  });
  const bladeMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    map: textures.bladeCmfMap,
    roughness: 0.26,
    metalness: 0.12,
    clearcoat: 0.5,
    clearcoatRoughness: 0.22,
  });
  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadow,
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
  });
  const colliderMat = new THREE.MeshBasicMaterial({ visible: false });

  const rigs: TurbineRig[] = [];
  const colliders: THREE.Mesh[] = [];
  const perTurbineMaterials: THREE.Material[] = [];

  sites.forEach((site, idx) => {
    const turbineGroup = new THREE.Group();
    turbineGroup.position.set(site.x, site.y, site.z);
    turbineGroup.scale.setScalar(site.scale);
    turbineGroup.name = site.id;

    // Foundation, Safety Collar, Steel Transition & Maintenance Platform
    const plinth = new THREE.Mesh(plinthGeom, concreteMat);
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    turbineGroup.add(plinth);

    const safetyCollar = new THREE.Mesh(safetyCollarGeom, safetyAmberMat);
    turbineGroup.add(safetyCollar);

    const collar = new THREE.Mesh(collarGeom, titaniumMat);
    collar.castShadow = true;
    turbineGroup.add(collar);

    const deck = new THREE.Mesh(deckRingGeom, graphiteMat);
    turbineGroup.add(deck);

    const handrail = new THREE.Mesh(handrailGeom, safetyAmberMat);
    turbineGroup.add(handrail);

    const door = new THREE.Mesh(accessDoorGeom, titaniumMat);
    door.position.set(0, 1.55, 0.72);
    turbineGroup.add(door);

    const doorLight = new THREE.Mesh(doorLightGeom, warmWorkLightMat);
    doorLight.position.set(0, 2.08, 0.76);
    turbineGroup.add(doorLight);

    // Tapered Mast + Bolted Section Flanges
    const tower = new THREE.Mesh(towerGeom, towerMat);
    tower.castShadow = true;
    tower.receiveShadow = true;
    turbineGroup.add(tower);

    [5.6, 8.8, 11.8].forEach((fy, fi) => {
      const flange = new THREE.Mesh(flangeGeom, titaniumMat);
      flange.position.y = fy;
      flange.scale.setScalar(1.06 - fi * 0.16);
      turbineGroup.add(flange);
    });

    // Yawing Nacelle Pivot
    const nacellePivot = new THREE.Group();
    nacellePivot.position.set(0, 13.95, 0);
    nacellePivot.rotation.y = site.yawAngle;

    const yawCollar = new THREE.Mesh(yawCollarGeom, titaniumMat);
    yawCollar.position.set(0, -0.35, 0);
    nacellePivot.add(yawCollar);

    const nacelle = new THREE.Mesh(nacelleGeom, nacelleMat);
    nacelle.castShadow = true;
    nacellePivot.add(nacelle);

    // Side gearbox blisters
    const blisterL = new THREE.Mesh(blisterGeom, titaniumMat);
    blisterL.position.set(-0.58, -0.05, -0.2);
    const blisterR = new THREE.Mesh(blisterGeom, titaniumMat);
    blisterR.position.set(0.58, -0.05, -0.2);
    nacellePivot.add(blisterL, blisterR);

    // Graphite cooling radiator housing
    const louver = new THREE.Mesh(louverGeom, graphiteMat);
    louver.position.set(0, 0.38, -0.88);
    nacellePivot.add(louver);

    // Rooftop helipad crane safety rails
    const railL = new THREE.Mesh(roofRailGeom, safetyAmberMat);
    railL.position.set(-0.36, 0.7, -0.2);
    const railR = new THREE.Mesh(roofRailGeom, safetyAmberMat);
    railR.position.set(0.36, 0.7, -0.2);
    nacellePivot.add(railL, railR);

    const sensorMast = new THREE.Mesh(sensorMastGeom, graphiteMat);
    sensorMast.position.set(0.2, 0.74, -1.08);
    nacellePivot.add(sensorMast);

    // Dual Beacons: Cyan Energy Pulse Beacon + Red Aviation Warning Strobe
    const beaconMaterial = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#0ea5e9',
      emissiveIntensity: 1.7,
      roughness: 0.2,
      metalness: 0.15,
    });
    perTurbineMaterials.push(beaconMaterial);
    const beacon = new THREE.Mesh(beaconGeom, beaconMaterial);
    beacon.position.set(-0.22, 0.72, -1.08);
    nacellePivot.add(beacon);

    const strobeMaterial = new THREE.MeshStandardMaterial({
      color: '#f87171',
      emissive: '#ef4444',
      emissiveIntensity: 1.3,
      roughness: 0.2,
      metalness: 0.1,
    });
    perTurbineMaterials.push(strobeMaterial);
    const strobe = new THREE.Mesh(beaconGeom, strobeMaterial);
    strobe.position.set(0.2, 1.22, -1.08);
    strobe.scale.setScalar(0.8);
    nacellePivot.add(strobe);

    // Rotor Hub + Ogive Spinner + Pitch Bearings + 3 Lofted Airfoil Blades
    const rotorGroup = new THREE.Group();
    rotorGroup.position.set(0, 0, 1.18);
    rotorGroup.rotation.z = idx * 0.84;

    const spinner = new THREE.Mesh(spinnerGeom, spinnerMat);
    spinner.position.set(0, 0, -0.05);
    rotorGroup.add(spinner);

    for (let b = 0; b < 3; b++) {
      const bladePivot = new THREE.Group();
      bladePivot.rotation.z = (b * Math.PI * 2) / 3;

      const bearing = new THREE.Mesh(pitchBearingGeom, titaniumMat);
      bladePivot.add(bearing);

      const blade = new THREE.Mesh(bladeGeom, bladeMat);
      blade.castShadow = true;
      bladePivot.add(blade);
      rotorGroup.add(bladePivot);
    }
    nacellePivot.add(rotorGroup);

    // Conductor highlight halo
    const haloMaterial = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    perTurbineMaterials.push(haloMaterial);

    const haloRing = new THREE.Mesh(haloGeom, haloMaterial);
    haloRing.position.set(0, 0, 1.26);
    nacellePivot.add(haloRing);

    turbineGroup.add(nacellePivot);

    const contactDisc = new THREE.Mesh(shadowGeom, shadowMat);
    contactDisc.position.set(0, 0.04, 0);
    turbineGroup.add(contactDisc);

    // Layer 1 Proxy Collider
    const collider = new THREE.Mesh(colliderGeom, colliderMat);
    collider.layers.set(1);
    collider.userData.turbineId = site.id;
    turbineGroup.add(collider);
    colliders.push(collider);

    group.add(turbineGroup);

    const nacelleWorldPos = new THREE.Vector3(0, 13.95, 0.2)
      .multiplyScalar(site.scale)
      .applyAxisAngle(new THREE.Vector3(0, 1, 0), site.yawAngle)
      .add(new THREE.Vector3(site.x, site.y, site.z));

    rigs.push({
      site,
      group: turbineGroup,
      rotorGroup,
      nacellePivot,
      beaconMaterial,
      strobeMaterial,
      haloRing,
      haloMaterial,
      collider,
      nacelleWorldPos,
      baseRpm: 1.35 + (idx % 3) * 0.22,
      boostEnergy: 0,
      isHovered: false,
    });
  });

  return {
    rigs,
    group,
    colliders,
    dispose: () => {
      plinthGeom.dispose();
      safetyCollarGeom.dispose();
      collarGeom.dispose();
      deckRingGeom.dispose();
      handrailGeom.dispose();
      accessDoorGeom.dispose();
      doorLightGeom.dispose();
      towerGeom.dispose();
      flangeGeom.dispose();
      nacelleGeom.dispose();
      blisterGeom.dispose();
      louverGeom.dispose();
      roofRailGeom.dispose();
      sensorMastGeom.dispose();
      yawCollarGeom.dispose();
      spinnerGeom.dispose();
      pitchBearingGeom.dispose();
      bladeGeom.dispose();
      shadowGeom.dispose();
      haloGeom.dispose();
      colliderGeom.dispose();
      beaconGeom.dispose();

      concreteMat.dispose();
      safetyAmberMat.dispose();
      titaniumMat.dispose();
      towerMat.dispose();
      nacelleMat.dispose();
      graphiteMat.dispose();
      warmWorkLightMat.dispose();
      spinnerMat.dispose();
      bladeMat.dispose();
      shadowMat.dispose();
      colliderMat.dispose();
      perTurbineMaterials.forEach((m) => m.dispose());
    },
  };
}

/**
 * Builds the Nordic Smart-Grid Metropolis & HVDC Substation Hub with industrial
 * transformer banks, glazed ceramic insulator stacks, and multi-material CMF skyline.
 */
export function createCityGridHub(textures: ProceduralTextures): {
  hub: CityGridHub;
  dispose: () => void;
} {
  const group = new THREE.Group();
  group.name = 'CentralCityGridHub';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  // 1. Dodecagonal Coastal Peninsula Quay + Bridge Causeways
  const quayGeom = new THREE.CylinderGeometry(11.6, 12.6, 0.52, 12);
  quayGeom.translate(0, 0.26, 0);
  geometries.push(quayGeom);
  const quayMat = new THREE.MeshStandardMaterial({
    color: '#132033',
    roughness: 0.68,
    metalness: 0.28,
  });
  materials.push(quayMat);
  const quay = new THREE.Mesh(quayGeom, quayMat);
  quay.receiveShadow = true;
  group.add(quay);

  const ringGeom = new THREE.RingGeometry(4.4, 4.9, 48);
  ringGeom.rotateX(-Math.PI / 2);
  geometries.push(ringGeom);
  const ringMaterial = new THREE.MeshBasicMaterial({
    color: '#38bdf8',
    transparent: true,
    opacity: 0.8,
    side: THREE.DoubleSide,
  });
  materials.push(ringMaterial);
  const powerRing = new THREE.Mesh(ringGeom, ringMaterial);
  powerRing.position.y = 0.54;
  group.add(powerRing);

  const causewayGeom = new THREE.BoxGeometry(2.1, 0.36, 9.5);
  geometries.push(causewayGeom);
  const causewaySouth = new THREE.Mesh(causewayGeom, quayMat);
  causewaySouth.position.set(0, 0.2, 15.2);
  group.add(causewaySouth);

  const causewayWest = new THREE.Mesh(causewayGeom, quayMat);
  causewayWest.rotation.y = Math.PI * 0.52;
  causewayWest.position.set(-14.5, 0.2, 2.2);
  group.add(causewayWest);

  // 2. Central HVDC Substation Core + Copper-Finned Transformer Banks + Toroidal Containment
  const basePedestalGeom = new THREE.CylinderGeometry(2.2, 2.75, 1.35, 12);
  basePedestalGeom.translate(0, 1.18, 0);
  geometries.push(basePedestalGeom);
  const pedestalMat = new THREE.MeshStandardMaterial({
    color: '#2c3d55',
    roughness: 0.34,
    metalness: 0.8,
  });
  materials.push(pedestalMat);
  group.add(new THREE.Mesh(basePedestalGeom, pedestalMat));

  // 4 Industrial Copper-Wound HVDC Step-Down Transformer Units around substation base
  const transformerGeom = new THREE.BoxGeometry(0.95, 0.85, 0.72);
  const finGeom = new THREE.BoxGeometry(1.12, 0.58, 0.52);
  const copperMat = new THREE.MeshStandardMaterial({
    color: '#b46b43',
    roughness: 0.36,
    metalness: 0.82,
  });
  geometries.push(transformerGeom, finGeom);
  materials.push(copperMat);

  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI * 0.25;
    const tx = Math.cos(a) * 3.1;
    const tz = Math.sin(a) * 3.1;
    const unit = new THREE.Mesh(transformerGeom, pedestalMat);
    unit.position.set(tx, 0.94, tz);
    unit.rotation.y = -a;
    group.add(unit);

    const coil = new THREE.Mesh(finGeom, copperMat);
    coil.position.set(tx, 0.92, tz);
    coil.rotation.y = -a;
    group.add(coil);
  }

  const coreGeom = new THREE.OctahedronGeometry(1.35, 1);
  geometries.push(coreGeom);
  const coreMaterial = new THREE.MeshStandardMaterial({
    color: '#7dd3fc',
    emissive: '#0ea5e9',
    emissiveIntensity: 2.2,
    roughness: 0.14,
    metalness: 0.25,
  });
  materials.push(coreMaterial);
  const coreMesh = new THREE.Mesh(coreGeom, coreMaterial);
  coreMesh.position.y = 3.55;
  coreMesh.scale.set(1, 1.55, 1);
  group.add(coreMesh);

  const latticeGeom = new THREE.IcosahedronGeometry(2.45, 1);
  geometries.push(latticeGeom);
  const latticeMat = new THREE.MeshBasicMaterial({
    color: '#34d399',
    wireframe: true,
    transparent: true,
    opacity: 0.38,
  });
  materials.push(latticeMat);
  const latticeDome = new THREE.Mesh(latticeGeom, latticeMat);
  latticeDome.position.y = 3.55;
  group.add(latticeDome);

  const torusRings: THREE.Mesh[] = [];
  const torusSpecs = [
    { radius: 2.95, tube: 0.055, tiltX: 0.45, tiltZ: 0.2, color: '#38bdf8' },
    { radius: 3.35, tube: 0.045, tiltX: -0.55, tiltZ: 0.45, color: '#34d399' },
  ];
  for (const spec of torusSpecs) {
    const tGeom = new THREE.TorusGeometry(spec.radius, spec.tube, 10, 48);
    geometries.push(tGeom);
    const tMat = new THREE.MeshBasicMaterial({
      color: spec.color,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
    });
    materials.push(tMat);
    const torus = new THREE.Mesh(tGeom, tMat);
    torus.position.y = 3.55;
    torus.rotation.set(spec.tiltX, 0, spec.tiltZ);
    group.add(torus);
    torusRings.push(torus);
  }

  // 3. Stepped Scandinavian Architectural Skyline (Titanium, Glass & Nordic Timber accents)
  const buildingMaterial = new THREE.MeshPhysicalMaterial({
    color: '#192940',
    emissive: '#ffffff',
    emissiveMap: textures.windowEmissive,
    emissiveIntensity: 0.9,
    roughness: 0.34,
    metalness: 0.48,
    clearcoat: 0.35,
  });
  materials.push(buildingMaterial);

  const timberTrimMat = new THREE.MeshStandardMaterial({
    color: '#8f5c3e',
    roughness: 0.68,
    metalness: 0.08,
  });
  materials.push(timberTrimMat);

  const roofMat = new THREE.MeshStandardMaterial({
    color: '#c9dff4',
    roughness: 0.82,
    metalness: 0.06,
  });
  materials.push(roofMat);

  const trimBeaconMat = new THREE.MeshBasicMaterial({ color: '#38bdf8' });
  materials.push(trimBeaconMat);

  const towerSpecs = [
    { x: -6.1, z: -3.2, rTop: 1.25, rBot: 1.4, h: 5.4, segs: 4, setback: true, timber: false },
    { x: -6.5, z: 0.8, rTop: 1.15, rBot: 1.3, h: 3.8, segs: 6, setback: false, timber: true },
    { x: -5.2, z: 4.3, rTop: 1.2, rBot: 1.4, h: 6.1, segs: 4, setback: true, timber: false },
    { x: -2.0, z: 6.4, rTop: 1.3, rBot: 1.45, h: 4.5, segs: 4, setback: false, timber: true },
    { x: 2.4, z: 6.2, rTop: 1.25, rBot: 1.45, h: 6.8, segs: 4, setback: true, timber: false },
    { x: 5.8, z: 3.9, rTop: 1.2, rBot: 1.35, h: 4.7, segs: 6, setback: false, timber: false },
    { x: 6.6, z: -0.4, rTop: 1.3, rBot: 1.5, h: 7.2, segs: 4, setback: true, timber: false },
    { x: 5.3, z: -4.4, rTop: 1.25, rBot: 1.4, h: 4.9, segs: 4, setback: false, timber: true },
    { x: 1.9, z: -6.5, rTop: 1.2, rBot: 1.35, h: 5.8, segs: 6, setback: true, timber: false },
    { x: -2.3, z: -6.3, rTop: 1.15, rBot: 1.3, h: 4.2, segs: 4, setback: false, timber: false },
    { x: -8.6, z: -2.0, rTop: 0.95, rBot: 1.1, h: 3.2, segs: 4, setback: false, timber: true },
    { x: -8.1, z: 3.2, rTop: 1.0, rBot: 1.15, h: 2.9, segs: 6, setback: false, timber: false },
    { x: 8.6, z: 2.3, rTop: 0.95, rBot: 1.15, h: 3.6, segs: 4, setback: false, timber: false },
    { x: 8.2, z: -3.2, rTop: 1.0, rBot: 1.1, h: 3.1, segs: 6, setback: false, timber: true },
    { x: 0.1, z: 8.8, rTop: 1.1, rBot: 1.3, h: 3.4, segs: 4, setback: false, timber: false },
    { x: -0.2, z: -8.9, rTop: 1.1, rBot: 1.25, h: 3.9, segs: 4, setback: false, timber: false },
  ];

  towerSpecs.forEach((b, idx) => {
    const bodyGeom = new THREE.CylinderGeometry(b.rTop, b.rBot, b.h, b.segs);
    geometries.push(bodyGeom);
    const mesh = new THREE.Mesh(bodyGeom, buildingMaterial);
    mesh.position.set(b.x, 0.52 + b.h * 0.5, b.z);
    mesh.rotation.y = (idx % 4) * 0.35 + Math.PI * 0.25;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);

    if (b.timber) {
      const podiumGeom = new THREE.CylinderGeometry(b.rBot * 1.06, b.rBot * 1.08, 0.65, b.segs);
      geometries.push(podiumGeom);
      const podium = new THREE.Mesh(podiumGeom, timberTrimMat);
      podium.position.set(b.x, 0.84, b.z);
      podium.rotation.y = mesh.rotation.y;
      group.add(podium);
    }

    if (b.setback) {
      const upperH = b.h * 0.32;
      const upperGeom = new THREE.CylinderGeometry(b.rTop * 0.62, b.rTop * 0.72, upperH, b.segs);
      geometries.push(upperGeom);
      const upper = new THREE.Mesh(upperGeom, buildingMaterial);
      upper.position.set(b.x, 0.52 + b.h + upperH * 0.5, b.z);
      upper.rotation.y = mesh.rotation.y;
      group.add(upper);

      const spireGeom = new THREE.CylinderGeometry(0.03, 0.06, 0.9, 6);
      geometries.push(spireGeom);
      const spire = new THREE.Mesh(spireGeom, trimBeaconMat);
      spire.position.set(b.x, 0.52 + b.h + upperH + 0.45, b.z);
      group.add(spire);
    } else {
      const capGeom = new THREE.CylinderGeometry(b.rTop * 0.96, b.rTop * 1.04, 0.22, b.segs);
      geometries.push(capGeom);
      const cap = new THREE.Mesh(capGeom, roofMat);
      cap.position.set(b.x, 0.52 + b.h + 0.1, b.z);
      cap.rotation.y = mesh.rotation.y;
      cap.rotation.z = 0.08;
      group.add(cap);
    }
  });

  // 4. Three Coastal HVDC Receiver Gantries with Glazed Porcelain Insulator Stacks
  const gantryAngles = [
    Math.atan2(-24, -14),
    Math.atan2(0, -30),
    Math.atan2(24, -14),
  ];
  const receiverPositions: THREE.Vector3[] = [];
  const pylonGeom = new THREE.CylinderGeometry(0.18, 0.44, 4.9, 6);
  const crossArmGeom = new THREE.BoxGeometry(1.9, 0.16, 0.22);
  const insulatorDiscGeom = new THREE.TorusGeometry(0.14, 0.045, 6, 12);
  insulatorDiscGeom.rotateX(Math.PI / 2);
  const orbGeom = new THREE.SphereGeometry(0.32, 12, 12);
  geometries.push(pylonGeom, crossArmGeom, insulatorDiscGeom, orbGeom);

  const porcelainMat = new THREE.MeshPhysicalMaterial({
    color: '#bae6fd',
    roughness: 0.15,
    metalness: 0.1,
    clearcoat: 0.9,
  });
  materials.push(porcelainMat);

  for (const ang of gantryAngles) {
    const px = Math.sin(ang) * 9.8;
    const pz = Math.cos(ang) * 9.8;

    const pylon = new THREE.Mesh(pylonGeom, pedestalMat);
    pylon.position.set(px, 2.75, pz);
    group.add(pylon);

    const crossArm = new THREE.Mesh(crossArmGeom, pedestalMat);
    crossArm.position.set(px, 4.75, pz);
    crossArm.rotation.y = ang;
    group.add(crossArm);

    for (let d = 0; d < 3; d++) {
      const disc = new THREE.Mesh(insulatorDiscGeom, porcelainMat);
      disc.position.set(px, 4.88 + d * 0.12, pz);
      group.add(disc);
    }

    const orb = new THREE.Mesh(orbGeom, coreMaterial);
    orb.position.set(px, 5.32, pz);
    group.add(orb);

    receiverPositions.push(new THREE.Vector3(px, 5.32, pz));
  }

  return {
    hub: {
      group,
      coreMaterial,
      buildingMaterial,
      ringMaterial,
      torusRings,
      receiverPositions,
      hubCenterWorld: new THREE.Vector3(0, 3.55, 0),
      surgeFlash: 0,
    },
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}

function createFlutedBoughTier(
  baseRadius: number,
  height: number,
  yOffset: number,
): THREE.BufferGeometry {
  const radialSegs = 14;
  const geom = new THREE.ConeGeometry(baseRadius, height, radialSegs, 3);
  const pos = geom.attributes.position as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r > 0.05) {
      const ang = Math.atan2(z, x);
      const flute = 1 + 0.24 * Math.sin(ang * 7);
      const droop = (y < 0 ? -0.18 : 0) * (r / baseRadius);
      pos.setXYZ(i, x * flute, y + droop, z * flute);
    }
  }
  geom.translate(0, yOffset, 0);
  geom.computeVertexNormals();
  return geom;
}

export function createPineInstances(sites: TreeSite[]): {
  group: THREE.Group;
  dispose: () => void;
} {
  const group = new THREE.Group();
  group.name = 'NordicPines';

  const trunkGeom = new THREE.CylinderGeometry(0.09, 0.17, 1.35, 6);
  trunkGeom.translate(0, 0.67, 0);

  const tier1Geom = createFlutedBoughTier(1.05, 1.65, 1.55);
  const tier2Geom = createFlutedBoughTier(0.84, 1.45, 2.35);
  const tier3Geom = createFlutedBoughTier(0.62, 1.25, 3.05);
  const tier4Geom = createFlutedBoughTier(0.38, 0.95, 3.65);

  const trunkMat = new THREE.MeshStandardMaterial({
    color: '#34251c',
    roughness: 0.92,
    metalness: 0.02,
  });

  const foliageMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.84,
    metalness: 0.04,
  });

  const count = sites.length;
  const trunkInst = new THREE.InstancedMesh(trunkGeom, trunkMat, count);
  const t1Inst = new THREE.InstancedMesh(tier1Geom, foliageMat, count);
  const t2Inst = new THREE.InstancedMesh(tier2Geom, foliageMat, count);
  const t3Inst = new THREE.InstancedMesh(tier3Geom, foliageMat, count);
  const t4Inst = new THREE.InstancedMesh(tier4Geom, foliageMat, count);

  const dummy = new THREE.Object3D();
  const deepSpruce = new THREE.Color('#1d3b3a');
  const snowDusted = new THREE.Color('#7ca6c2');
  const tmpColor = new THREE.Color();

  sites.forEach((site, i) => {
    dummy.position.set(site.x, site.y, site.z);
    dummy.rotation.set(0, site.rotationY, 0);
    dummy.scale.setScalar(site.scale);
    dummy.updateMatrix();

    trunkInst.setMatrixAt(i, dummy.matrix);
    t1Inst.setMatrixAt(i, dummy.matrix);
    t2Inst.setMatrixAt(i, dummy.matrix);
    t3Inst.setMatrixAt(i, dummy.matrix);
    t4Inst.setMatrixAt(i, dummy.matrix);

    tmpColor.copy(deepSpruce).multiplyScalar(site.tint);
    t1Inst.setColorAt(i, tmpColor);

    tmpColor.lerpColors(deepSpruce, snowDusted, 0.25).multiplyScalar(site.tint);
    t2Inst.setColorAt(i, tmpColor);

    tmpColor.lerpColors(deepSpruce, snowDusted, 0.5).multiplyScalar(site.tint);
    t3Inst.setColorAt(i, tmpColor);

    tmpColor.lerpColors(deepSpruce, snowDusted, 0.78).multiplyScalar(site.tint);
    t4Inst.setColorAt(i, tmpColor);
  });

  [trunkInst, t1Inst, t2Inst, t3Inst, t4Inst].forEach((inst) => {
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
  });

  group.add(trunkInst, t1Inst, t2Inst, t3Inst, t4Inst);

  return {
    group,
    dispose: () => {
      trunkGeom.dispose();
      tier1Geom.dispose();
      tier2Geom.dispose();
      tier3Geom.dispose();
      tier4Geom.dispose();
      trunkMat.dispose();
      foliageMat.dispose();
    },
  };
}

/**
 * Builds instanced faceted glacial erratic granite boulders with snow-dusted upper facets.
 */
export function createBoulderInstances(sites: BoulderSite[]): {
  group: THREE.Group;
  dispose: () => void;
} {
  const group = new THREE.Group();
  group.name = 'GlacialBoulders';

  const geom = new THREE.DodecahedronGeometry(0.85, 1);
  const pos = geom.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);

  const rockBase = new THREE.Color('#2d3e54');
  const snowCap = new THREE.Color('#b8d4ee');
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const facetJitter = 1 + 0.16 * Math.sin(x * 5.1 + z * 4.3);
    pos.setXYZ(i, x * facetJitter, y * (y > 0 ? 0.88 : 0.72), z * facetJitter);

    const snowMix = Math.max(0, Math.min(1, (y + 0.05) * 1.3));
    tmp.lerpColors(rockBase, snowCap, snowMix);
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geom.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.86,
    metalness: 0.06,
  });

  const inst = new THREE.InstancedMesh(geom, mat, sites.length);
  inst.castShadow = true;
  inst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const tintColor = new THREE.Color();

  sites.forEach((site, i) => {
    dummy.position.set(site.x, site.y, site.z);
    dummy.rotation.set(site.rotationX, site.rotationY, 0);
    dummy.scale.set(site.scaleX, site.scaleY, site.scaleZ);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);

    tintColor.setRGB(site.tint, site.tint, site.tint);
    inst.setColorAt(i, tintColor);
  });

  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  inst.computeBoundingSphere();

  group.add(inst);

  return {
    group,
    dispose: () => {
      geom.dispose();
      mat.dispose();
    },
  };
}
