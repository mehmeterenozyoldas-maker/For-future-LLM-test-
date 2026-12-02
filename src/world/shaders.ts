import * as THREE from 'three';

/**
 * Polar Night Atmospheric Sky Dome with twilight horizon gradient,
 * subtle southern twilight glow, and twinkling procedural stars.
 */
export function createPolarSkyDome(): {
  mesh: THREE.Mesh;
  update: (time: number) => void;
  dispose: () => void;
} {
  const geom = new THREE.SphereGeometry(220, 48, 32);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vWorldDir;

      float hash3(vec3 p) {
        p = fract(p * vec3(443.897, 441.423, 437.195));
        p += dot(p, p.yzx + 19.19);
        return fract((p.x + p.y) * p.z);
      }

      float starLayer(vec3 dir, float scale) {
        vec3 grid = floor(dir * scale);
        vec3 f = fract(dir * scale) - 0.5;
        float r = hash3(grid);
        if (r < 0.968) return 0.0;
        float d = length(f);
        float twinkle = 0.65 + 0.35 * sin(uTime * (1.8 + r * 4.0) + r * 62.8);
        return smoothstep(0.24, 0.02, d) * twinkle * (r - 0.968) * 32.0;
      }

      void main() {
        float h = clamp(vWorldDir.y, -0.2, 1.0);

        vec3 horizon = vec3(0.088, 0.192, 0.345);
        vec3 midSky = vec3(0.028, 0.072, 0.165);
        vec3 zenith = vec3(0.008, 0.018, 0.052);

        vec3 col = mix(horizon, midSky, smoothstep(-0.04, 0.24, h));
        col = mix(col, zenith, smoothstep(0.18, 0.78, h));

        float southGlow = max(0.0, dot(normalize(vec2(vWorldDir.x, vWorldDir.z)), vec2(-0.5, 0.85)));
        col += vec3(0.06, 0.035, 0.07) * pow(southGlow, 3.0) * (1.0 - smoothstep(0.0, 0.28, h));

        float skyMask = smoothstep(0.03, 0.26, h);
        float stars = starLayer(vWorldDir, 95.0) * 0.9 + starLayer(vWorldDir + 0.37, 165.0) * 0.65;
        col += vec3(0.84, 0.92, 1.0) * stars * skyMask;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geom, mat);
  mesh.name = 'PolarSkyDome';

  return {
    mesh,
    update: (time: number) => {
      mat.uniforms.uTime.value = time;
    },
    dispose: () => {
      geom.dispose();
      mat.dispose();
    },
  };
}

/**
 * Extends Snow & Alpine Granite PBR MeshStandardMaterial with:
 * - Slope-masked rock stratification (steep cliffs only, keeping valley snow crisp)
 * - World-space sastrugi wind ripples & snow crystal glints
 * - Subsurface snow Fresnel scattering & height-based volumetric valley mist
 */
export function applyAlpineTerrainShader(
  material: THREE.MeshStandardMaterial,
  timeUniform: { value: number },
): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = timeUniform;

    shader.vertexShader =
      `varying vec3 vTerrainWorldPos;\nvarying vec3 vTerrainWorldNormal;\n` +
      shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        `
        #include <worldpos_vertex>
        vTerrainWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vTerrainWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
        `,
      );

    shader.fragmentShader =
      `
      uniform float uTime;
      varying vec3 vTerrainWorldPos;
      varying vec3 vTerrainWorldNormal;

      float terrainHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }

      float terrainNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(terrainHash(i), terrainHash(i + vec2(1.0, 0.0)), u.x),
          mix(terrainHash(i + vec2(0.0, 1.0)), terrainHash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      ` +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
        #include <color_fragment>
        float slope = 1.0 - clamp(vTerrainWorldNormal.y, 0.0, 1.0);
        float altMask = smoothstep(3.8, 7.5, vTerrainWorldPos.y);
        // Only high jagged alpine cliff faces expose Nordic gneiss rock; keep valley snow crisp
        float snowFactor = 1.0 - smoothstep(0.40, 0.66, slope) * altMask;

        float sastrugi = terrainNoise(vTerrainWorldPos.xz * vec2(0.22, 0.68) + vec2(uTime * 0.014, 0.0));
        float cliffFracture = terrainNoise(vTerrainWorldPos.xz * 0.16 + vTerrainWorldPos.y * 0.12) * 0.65
                            + terrainNoise(vTerrainWorldPos.xz * 0.42) * 0.35;

        vec3 snowTint = mix(vec3(0.85, 0.92, 0.99), vec3(0.98, 0.99, 1.0), sastrugi);
        vec3 graniteTint = mix(vec3(0.22, 0.30, 0.42), vec3(0.34, 0.43, 0.56), cliffFracture);
        diffuseColor.rgb = mix(diffuseColor.rgb * graniteTint * 1.45, diffuseColor.rgb * snowTint * 1.04, snowFactor);

        // Subtle glacial blue shoreline ice tint right near water level
        float shoreBlend = exp(-max(0.0, vTerrainWorldPos.y) * 1.35);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.54, 0.75, 0.93), shoreBlend * 0.24);
        `,
      ).replace(
        '#include <dithering_fragment>',
        `
        vec3 viewDirW = normalize(cameraPosition - vTerrainWorldPos);
        float slopeRaw = 1.0 - clamp(vTerrainWorldNormal.y, 0.0, 1.0);
        float slopeRim = 1.0 - smoothstep(0.40, 0.66, slopeRaw) * smoothstep(3.8, 7.5, vTerrainWorldPos.y);

        // Subsurface icy blue Fresnel scattering along snow ridges
        float snowFresnel = pow(1.0 - max(0.0, dot(vTerrainWorldNormal, viewDirW)), 3.0);
        gl_FragColor.rgb += vec3(0.22, 0.46, 0.72) * snowFresnel * slopeRim * 0.24;

        // View-dependent crystalline snow sparkle glints
        float glintCell = terrainHash(floor(vTerrainWorldPos.xz * 3.8));
        float glintAngle = pow(max(0.0, dot(reflect(-normalize(vec3(-0.6, 0.45, 0.5)), vTerrainWorldNormal), viewDirW)), 18.0);
        gl_FragColor.rgb += vec3(0.78, 0.94, 1.0) * step(0.92, glintCell) * glintAngle * slopeRim * 0.42;

        // Luminous height-based volumetric arctic valley mist
        float distCam = length(cameraPosition - vTerrainWorldPos);
        float heightMist = exp(-max(0.0, vTerrainWorldPos.y) * 0.14) * smoothstep(28.0, 108.0, distCam);
        vec3 mistColor = vec3(0.11, 0.21, 0.36);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, mistColor, clamp(heightMist * 0.54, 0.0, 0.6));

        #include <dithering_fragment>
        `,
      );
  };
}

/**
 * Builds the continuous frozen fjord sea-ice surface at sea level (y = 0.0)
 * intersecting naturally with the carved glacial valley terrain.
 */
export function createFrozenFjordIce(): {
  mesh: THREE.Mesh;
  update: (time: number, surgeIntensity: number) => void;
  dispose: () => void;
} {
  const geom = new THREE.PlaneGeometry(180, 180, 1, 1);
  geom.rotateX(-Math.PI / 2);

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSurge: { value: 0 },
    },
    transparent: true,
    depthWrite: true,
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uSurge;
      varying vec3 vWorldPos;

      float hash2(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float voronoiCrack(vec2 x) {
        vec2 n = floor(x);
        vec2 f = fract(x);
        float md1 = 8.0;
        float md2 = 8.0;
        for (int j = -1; j <= 1; j++) {
          for (int i = -1; i <= 1; i++) {
            vec2 g = vec2(float(i), float(j));
            vec2 o = vec2(hash2(n + g), hash2(n + g + 17.3));
            vec2 r = g + o - f;
            float d = dot(r, r);
            if (d < md1) {
              md2 = md1;
              md1 = d;
            } else if (d < md2) {
              md2 = d;
            }
          }
        }
        return sqrt(md2) - sqrt(md1);
      }

      float iceNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash2(i), hash2(i + vec2(1.0, 0.0)), u.x),
          mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        float dist = length(vWorldPos.xz);

        // Domain-warped polygonal sea-ice fracture seams (F2 - F1 Voronoi edges)
        vec2 warp = vec2(iceNoise(vWorldPos.xz * 0.12), iceNoise(vWorldPos.xz * 0.12 + 5.4)) * 0.45;
        float edge1 = voronoiCrack(vWorldPos.xz * 0.22 + warp);
        float edge2 = voronoiCrack(vWorldPos.xz * 0.55 - warp * 0.5 + 3.7);
        float crack = smoothstep(0.075, 0.008, edge1) * 0.65 +
                      smoothstep(0.055, 0.006, edge2) * 0.32;

        // Frosted snow-pack drifts over deep glacial fjord ice
        float frost = iceNoise(vWorldPos.xz * 0.18 + 2.1) * 0.6 + iceNoise(vWorldPos.xz * 0.55) * 0.4;
        vec3 deepFjord = mix(vec3(0.065, 0.165, 0.295), vec3(0.24, 0.44, 0.64), smoothstep(0.35, 0.85, frost) * 0.65);
        vec3 crackGlow = vec3(0.45, 0.84, 0.99);
        float auroraReflect = sin(vWorldPos.x * 0.16 + uTime * 0.45) * cos(vWorldPos.z * 0.14 - uTime * 0.32);
        vec3 shimmer = mix(vec3(0.05, 0.30, 0.30), vec3(0.14, 0.48, 0.82), auroraReflect * 0.5 + 0.5);

        float hubGlow = exp(-max(0.0, dist - 11.0) * 0.26) * (0.35 + uSurge * 0.7);
        float horizonFade = 1.0 - smoothstep(60.0, 96.0, dist);

        vec3 col = deepFjord + shimmer * 0.22 + crackGlow * crack * 0.58 + vec3(0.24, 0.78, 0.98) * hubGlow;
        gl_FragColor = vec4(col, horizonFade * 0.94);
      }
    `,
  });

  const mesh = new THREE.Mesh(geom, mat);
  mesh.position.y = 0.0;
  mesh.name = 'FrozenFjordIce';

  return {
    mesh,
    update: (time: number, surgeIntensity: number) => {
      mat.uniforms.uTime.value = time;
      mat.uniforms.uSurge.value = surgeIntensity;
    },
    dispose: () => {
      geom.dispose();
      mat.dispose();
    },
  };
}
