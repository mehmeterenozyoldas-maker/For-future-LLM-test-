import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  generateBoulderSites,
  generatePineSites,
  generateTurbineSites,
} from '../simulation/terrain';
import { computeTurbineOutputMw, sampleWindField } from '../simulation/windField';
import type { OrbitControlVector } from '../simulation/gestures';
import { createAuroraSystem } from './aurora';
import {
  createBoulderInstances,
  createCityGridHub,
  createPineInstances,
  createSnowTerrainMesh,
  createWindTurbines,
  type TurbineRig,
} from './assets';
import { createEnergyFlowSystem } from './energyFlow';
import { createProceduralTextures } from './materials';
import { createFrozenFjordIce, createPolarSkyDome } from './shaders';

export type CameraPresetId = 'overview' | 'ridge' | 'hub';

export interface WorldTelemetry {
  gridMw: number;
  windSpeedMs: number;
  turbineCount: number;
  hoveredTurbineName: string | null;
  hoveredTurbineRegion: string | null;
  hoveredTurbineMw: number | null;
  isPinching: boolean;
  auroraLevel: 'Calm' | 'Vibrant' | 'Surging';
}

interface PresetPose {
  position: [number, number, number];
  target: [number, number, number];
}

const CAMERA_PRESETS: Record<CameraPresetId, PresetPose> = {
  overview: { position: [0, 17, 74], target: [0, 11, -18] },
  ridge: { position: [-42, 24, -1], target: [-29, 15, -22] },
  hub: { position: [19, 12, 25], target: [0, 4.0, 0] },
};

const _spherical = new THREE.Spherical();
const _offset = new THREE.Vector3();
const _targetGoal = new THREE.Vector3();
const _posGoal = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class PulseWorld {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private isSoftwareGl: boolean;

  private turbines: TurbineRig[] = [];
  private colliders: THREE.Mesh[] = [];
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2(99, 99);
  private pointerActive = false;
  private pointerPinching = false;
  private lastPinchTriggerAt = 0;

  private handNav: OrbitControlVector = {
    azimuthDelta: 0,
    zoomDelta: 0,
    pitchDelta: 0,
    isActive: false,
  };
  private keysPressed = new Set<string>();
  private activePresetTransition: PresetPose | null = null;

  private frameId = 0;
  private isDisposed = false;
  private lastTickMs = performance.now();
  private elapsed = 0;
  private timeUniform = { value: 0 };
  private lastHudPush = 0;

  private onTelemetry: (t: WorldTelemetry) => void;
  private onPulseTriggered?: (intensity: number, pan: number) => void;
  private onContextLostCb?: () => void;

  private disposables: Array<() => void> = [];
  private energySystem: ReturnType<typeof createEnergyFlowSystem>;
  private auroraSystem: ReturnType<typeof createAuroraSystem>;
  private skyDome: ReturnType<typeof createPolarSkyDome>;
  private fjordIce: ReturnType<typeof createFrozenFjordIce>;
  private hubData: ReturnType<typeof createCityGridHub>['hub'];

  constructor(
    container: HTMLElement,
    onTelemetry: (t: WorldTelemetry) => void,
    onPulseTriggered?: (intensity: number, pan: number) => void,
    onContextLost?: () => void,
  ) {
    this.container = container;
    this.onTelemetry = onTelemetry;
    this.onPulseTriggered = onPulseTriggered;
    this.onContextLostCb = onContextLost;
    this.isSoftwareGl = detectSoftwareWebGL();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2),
    );
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.14;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    const skyBg = new THREE.Color('#071326');
    this.scene.background = skyBg;
    this.scene.fog = new THREE.FogExp2('#0c1e38', 0.0058);

    // Studio Environment Reflection for metallic turbine transitions, glass towers, and ice
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    this.scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();
    this.disposables.push(() => envTarget.dispose());

    this.camera = new THREE.PerspectiveCamera(48, width / height, 0.5, 340);
    this.camera.position.set(...CAMERA_PRESETS.overview.position);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(...CAMERA_PRESETS.overview.target);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 18;
    this.controls.maxDistance = 115;
    this.controls.minPolarAngle = 0.22;
    this.controls.maxPolarAngle = Math.PI * 0.465;
    this.controls.update();

    this.controls.addEventListener('start', () => {
      this.activePresetTransition = null;
    });

    this.raycaster.layers.set(1);

    // Balanced Nordic Twilight 3-Point Lighting Rig (1 shadow caster)
    const hemiLight = new THREE.HemisphereLight('#7ab3f0', '#0a1526', 0.78);
    this.scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#ffd3a8', 1.48);
    keyLight.position.set(-58, 28, 40);
    if (!this.isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 5;
      keyLight.shadow.camera.far = 165;
      const d = 58;
      keyLight.shadow.camera.left = -d;
      keyLight.shadow.camera.right = d;
      keyLight.shadow.camera.top = d;
      keyLight.shadow.camera.bottom = -d;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    this.scene.add(keyLight);

    const auroraRimLight = new THREE.DirectionalLight('#34d399', 0.62);
    auroraRimLight.position.set(12, 38, -58);
    this.scene.add(auroraRimLight);

    // Polar Night Atmospheric Sky Dome
    this.skyDome = createPolarSkyDome();
    this.scene.add(this.skyDome.mesh);
    this.disposables.push(() => this.skyDome.dispose());

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const textures = createProceduralTextures(maxAniso);
    this.disposables.push(() => textures.dispose());

    const terrain = createSnowTerrainMesh(textures, this.timeUniform);
    this.scene.add(terrain.mesh);
    this.disposables.push(() => terrain.dispose());

    this.fjordIce = createFrozenFjordIce();
    this.scene.add(this.fjordIce.mesh);
    this.disposables.push(() => this.fjordIce.dispose());

    const turbineSites = generateTurbineSites();
    const turbineSystem = createWindTurbines(turbineSites, textures);
    this.turbines = turbineSystem.rigs;
    this.colliders = turbineSystem.colliders;
    this.scene.add(turbineSystem.group);
    this.disposables.push(() => turbineSystem.dispose());

    const cityHub = createCityGridHub(textures);
    this.hubData = cityHub.hub;
    this.scene.add(cityHub.hub.group);
    this.disposables.push(() => cityHub.dispose());

    const pines = createPineInstances(generatePineSites(175));
    this.scene.add(pines.group);
    this.disposables.push(() => pines.dispose());

    const boulders = createBoulderInstances(generateBoulderSites(95));
    this.scene.add(boulders.group);
    this.disposables.push(() => boulders.dispose());

    this.auroraSystem = createAuroraSystem();
    this.scene.add(this.auroraSystem.group);
    this.disposables.push(() => this.auroraSystem.dispose());

    this.energySystem = createEnergyFlowSystem(this.turbines, this.hubData, textures);
    this.scene.add(this.energySystem.group);
    this.disposables.push(() => this.energySystem.dispose());

    const snowSystem = this.createWindAdvectedSnow(textures.glowSprite);
    this.scene.add(snowSystem.points);
    this.disposables.push(() => snowSystem.dispose());

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.startLoop(snowSystem.updateSnow);
  }

  private createWindAdvectedSnow(glowSprite: THREE.Texture): {
    points: THREE.Points;
    updateSnow: (dt: number, elapsed: number) => void;
    dispose: () => void;
  } {
    const snowCount = 340;
    const snowPos = new Float32Array(snowCount * 3);
    for (let i = 0; i < snowCount; i++) {
      snowPos[i * 3] = (Math.random() - 0.5) * 125;
      snowPos[i * 3 + 1] = Math.random() * 45;
      snowPos[i * 3 + 2] = (Math.random() - 0.5) * 125;
    }
    const snowGeom = new THREE.BufferGeometry();
    snowGeom.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
    const snowMat = new THREE.PointsMaterial({
      color: '#dceeff',
      size: 0.52,
      map: glowSprite,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    const points = new THREE.Points(snowGeom, snowMat);
    points.frustumCulled = false;

    return {
      points,
      updateSnow: (dt: number, elapsed: number) => {
        const attr = snowGeom.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < snowCount; i++) {
          let x = attr.getX(i);
          let y = attr.getY(i);
          let z = attr.getZ(i);
          const w = sampleWindField(x, y, z, elapsed);
          x += w.vx * dt * 0.42;
          y -= (1.1 - w.vy * 0.3) * dt;
          z += w.vz * dt * 0.38;
          if (y < 0) y = 44;
          if (x > 62) x = -62;
          if (x < -62) x = 62;
          if (z > 62) z = -62;
          if (z < -62) z = 62;
          attr.setXYZ(i, x, y, z);
        }
        attr.needsUpdate = true;
      },
      dispose: () => {
        snowGeom.dispose();
        snowMat.dispose();
      },
    };
  }

  private handleResize = () => {
    if (this.isDisposed) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  };

  private handlePointerMove = (e: PointerEvent) => {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.pointerActive = true;
  };

  private handlePointerDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    this.handlePointerMove(e);
    const hit = this.pickHoveredTurbine();
    if (hit) {
      this.energySystem.triggerTurbineBurst(hit.site.id, true);
      this.onPulseTriggered?.(0.85, Math.max(-0.8, Math.min(0.8, hit.site.x / 45)));
    }
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
      return;
    }
    this.keysPressed.add(e.code);
    if (e.code === 'Space') {
      e.preventDefault();
      this.pulseAllTurbines();
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keysPressed.delete(e.code);
  };

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.onContextLostCb?.();
  };

  private bindEvents() {
    const dom = this.renderer.domElement;
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    dom.addEventListener('pointermove', this.handlePointerMove);
    dom.addEventListener('pointerdown', this.handlePointerDown);
    dom.addEventListener('webglcontextlost', this.handleContextLost);
  }

  private unbindEvents() {
    const dom = this.renderer.domElement;
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    dom.removeEventListener('pointermove', this.handlePointerMove);
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    dom.removeEventListener('webglcontextlost', this.handleContextLost);
  }

  private pickHoveredTurbine(): TurbineRig | null {
    if (!this.pointerActive) return null;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.colliders, false);
    if (hits.length === 0) return null;
    const id = hits[0].object.userData.turbineId as string | undefined;
    return this.turbines.find((t) => t.site.id === id) ?? null;
  }

  public setCameraPreset(preset: CameraPresetId) {
    this.activePresetTransition = CAMERA_PRESETS[preset];
  }

  public setHandNavigation(nav: OrbitControlVector) {
    this.handNav = nav;
    if (nav.isActive && (Math.abs(nav.azimuthDelta) > 0 || Math.abs(nav.zoomDelta) > 0)) {
      this.activePresetTransition = null;
    }
  }

  public setConductorPointer(ndcX: number, ndcY: number, isPinching: boolean) {
    this.pointerNdc.set(ndcX, ndcY);
    this.pointerActive = true;
    this.pointerPinching = isPinching;
  }

  public clearConductorPointer() {
    this.pointerPinching = false;
  }

  public pulseAllTurbines() {
    this.energySystem.triggerAllBursts();
    this.onPulseTriggered?.(1.15, 0);
  }

  private applyCameraNavigation(dt: number) {
    if (this.activePresetTransition) {
      _posGoal.set(...this.activePresetTransition.position);
      _targetGoal.set(...this.activePresetTransition.target);
      const lambda = 4.2;
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _posGoal.x, lambda, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _posGoal.y, lambda, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _posGoal.z, lambda, dt);

      this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, _targetGoal.x, lambda, dt);
      this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, _targetGoal.y, lambda, dt);
      this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, _targetGoal.z, lambda, dt);

      if (this.camera.position.distanceTo(_posGoal) < 0.25) {
        this.activePresetTransition = null;
      }
      return;
    }

    let azimuthInput = this.handNav.isActive ? this.handNav.azimuthDelta : 0;
    let zoomInput = this.handNav.isActive ? this.handNav.zoomDelta : 0;
    let pitchInput = this.handNav.isActive ? this.handNav.pitchDelta : 0;

    if (this.keysPressed.has('ArrowLeft') || this.keysPressed.has('KeyA')) azimuthInput -= 0.85;
    if (this.keysPressed.has('ArrowRight') || this.keysPressed.has('KeyD')) azimuthInput += 0.85;
    if (this.keysPressed.has('ArrowUp') || this.keysPressed.has('KeyW')) {
      zoomInput -= 0.8;
      pitchInput -= 0.35;
    }
    if (this.keysPressed.has('ArrowDown') || this.keysPressed.has('KeyS')) {
      zoomInput += 0.8;
      pitchInput += 0.35;
    }

    if (Math.abs(azimuthInput) > 0.01 || Math.abs(zoomInput) > 0.01 || Math.abs(pitchInput) > 0.01) {
      _offset.copy(this.camera.position).sub(this.controls.target);
      _spherical.setFromVector3(_offset);

      _spherical.theta += azimuthInput * dt * 1.15;
      _spherical.radius = THREE.MathUtils.clamp(
        _spherical.radius + zoomInput * dt * 24,
        this.controls.minDistance,
        this.controls.maxDistance,
      );
      _spherical.phi = THREE.MathUtils.clamp(
        _spherical.phi + pitchInput * dt * 0.45,
        this.controls.minPolarAngle,
        this.controls.maxPolarAngle,
      );

      _offset.setFromSpherical(_spherical);
      this.camera.position.copy(this.controls.target).add(_offset);
    }
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (gl && typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.isDisposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = window.setTimeout(cb, 80);
    }
  }

  private startLoop(updateSnow: (dt: number, elapsed: number) => void) {
    this.lastTickMs = performance.now();
    const tick = () => {
      if (this.isDisposed) return;

      const nowMs = performance.now();
      const dt = Math.min((nowMs - this.lastTickMs) / 1000, 0.08);
      this.lastTickMs = nowMs;
      this.elapsed += dt;
      this.timeUniform.value = this.elapsed;

      this.applyCameraNavigation(dt);
      this.controls.update();

      const hovered = this.pickHoveredTurbine();
      if (hovered && this.pointerPinching) {
        const now = performance.now();
        if (now - this.lastPinchTriggerAt > 260) {
          this.energySystem.triggerTurbineBurst(hovered.site.id, true);
          this.onPulseTriggered?.(0.85, Math.max(-0.8, Math.min(0.8, hovered.site.x / 45)));
          this.lastPinchTriggerAt = now;
        }
      }

      let totalMw = 0;
      let totalWindSpeed = 0;
      let totalBoost = 0;
      let hoveredMw: number | null = null;

      for (const rig of this.turbines) {
        rig.isHovered = hovered === rig;
        rig.boostEnergy = Math.max(0, rig.boostEnergy - dt * 0.42);
        totalBoost += rig.boostEnergy;

        const wind = sampleWindField(rig.site.x, rig.site.y + 13.9, rig.site.z, this.elapsed);
        totalWindSpeed += wind.speed;

        // Smoothly yaw nacelle toward local ridge wind vector
        const desiredYaw = rig.site.yawAngle * 0.6 + wind.yawAngle * 0.4;
        rig.nacellePivot.rotation.y = THREE.MathUtils.damp(
          rig.nacellePivot.rotation.y,
          desiredYaw,
          1.8,
          dt,
        );

        const mw = computeTurbineOutputMw(wind.speed, rig.site.ratedMw, rig.boostEnergy);
        totalMw += mw;
        if (rig.isHovered) {
          hoveredMw = mw;
        }

        const windRatio = wind.speed / 8.5;
        const angularVel = rig.baseRpm * windRatio * (1 + rig.boostEnergy * 1.95);
        rig.rotorGroup.rotation.z -= angularVel * dt;

        const targetHaloOpacity = rig.isHovered
          ? this.pointerPinching
            ? 0.95
            : 0.7
          : rig.boostEnergy * 0.48;
        rig.haloMaterial.opacity = THREE.MathUtils.damp(
          rig.haloMaterial.opacity,
          Math.min(0.95, targetHaloOpacity),
          10,
          dt,
        );
        rig.haloMaterial.color.set(
          this.pointerPinching && rig.isHovered
            ? '#fde047'
            : rig.boostEnergy > 0.25
              ? '#34d399'
              : '#38bdf8',
        );
        rig.beaconMaterial.emissiveIntensity =
          1.5 + rig.boostEnergy * 3.2 + (rig.isHovered ? 1.2 : 0);
        const strobeBlink = Math.pow(Math.max(0, Math.sin(this.elapsed * 2.6 + rig.site.x * 0.2)), 6);
        rig.strobeMaterial.emissiveIntensity = 0.6 + strobeBlink * 3.4;
      }

      const avgBoost = totalBoost / this.turbines.length;
      const avgWind = totalWindSpeed / this.turbines.length;

      this.energySystem.update(dt, this.elapsed, this.turbines, this.hubData);
      this.auroraSystem.update(this.elapsed, avgBoost);
      this.skyDome.update(this.elapsed);
      this.fjordIce.update(this.elapsed, this.hubData.surgeFlash);
      updateSnow(dt, this.elapsed);

      this.renderer.domElement.style.cursor = hovered ? 'pointer' : 'grab';
      this.renderer.render(this.scene, this.camera);

      const now = performance.now();
      if (now - this.lastHudPush > 125) {
        this.lastHudPush = now;
        this.onTelemetry({
          gridMw: Math.round(totalMw * 10) / 10,
          windSpeedMs: Math.round(avgWind * 10) / 10,
          turbineCount: this.turbines.length,
          hoveredTurbineName: hovered?.site.name ?? null,
          hoveredTurbineRegion: hovered?.site.region ?? null,
          hoveredTurbineMw: hoveredMw !== null ? Math.round(hoveredMw * 10) / 10 : null,
          isPinching: this.pointerPinching,
          auroraLevel: avgBoost > 0.45 ? 'Surging' : avgBoost > 0.14 ? 'Vibrant' : 'Calm',
        });
      }

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    this.frameId = requestAnimationFrame(tick);
  }

  public dispose() {
    this.isDisposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.unbindEvents();
    this.controls.dispose();
    this.disposables.forEach((fn) => fn());
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
