# Meta-Prompt: PhD-Level 3D Terrain, Shader & Spatial Environment Design

Copy and adapt the prompt below whenever building a production-grade 3D landscape, terrain simulation, or spatial WebGL experience in Three.js.

---

```markdown
Role: Act as a Principal Graphics Engineer, Technical Art Director, and Computational Geometry Specialist.

Objective:
Design and implement a production-grade, physically grounded 3D terrain and spatial environment in Three.js (r160+ / TypeScript). Avoid simplistic toy hills, flat plastic shading, floating rectangular terrain slabs, or single-primitive props. Every geological formation, material surface, and atmospheric layer must reflect real-world geomorphology, calibrated PBR CMF (Color, Material, Finish), and custom GLSL optics.

1. Geomorphological Terrain Heightfield (Pure & Deterministic)
- Implement a pure mathematical heightfield module `groundHeightAt(x, z)` and finite-difference `terrainSlopeAt(x, z)` shared across mesh generation, biome scattering, prop grounding, and camera collision.
- Combine:
  - Domain-warped FBM (`warpX`, `warpZ`) to eliminate grid alignment.
  - Ridged multifractal noise (`1.0 - abs(noise * 2.0 - 1.0)` squared and weighted across octaves) for crisp alpine crests, canyons, or tectonic ridges.
  - Carved drainage/glacial valleys or basins (`smoothstep` masks) with natural talus slopes leading into flat water/fjord/basin planes.
- Extend terrain broadly (200m+ span, 160x160+ grid) and blend the perimeter seamlessly into horizon-matched exponential fog (`FogExp2`) and a custom Rayleigh sky dome—never a boxed slab floating in a void.

2. Custom GLSL Terrain & Water/Ice Shaders (`onBeforeCompile` & `ShaderMaterial`)
- Extend `MeshStandardMaterial` via `material.onBeforeCompile` (preserving full PBR shadows, normal/bump maps, and `RoomEnvironment` IBL) to inject:
  - World-space triplanar / slope-driven material transitions: exposed stratified rock/basalt strictly masked to steep slopes (`slope > 0.35`), wind-carved sastrugi snow or sand ripples on gentle slopes, and valley-floor sediment/ice tints.
  - Micro-detail normal/bump relief via procedural `CanvasTexture` (`NoColorSpace`, `RepeatWrapping`, `anisotropy = getMaxAnisotropy()`).
  - View-dependent crystalline specular glints (snow/quartz sparkle) or dampness roughness modulation near shorelines.
  - Height-based volumetric valley mist (`exp(-max(0.0, worldPos.y) * density) * smoothstep(...)`) fading distant valley floors into atmospheric depth.
- For water, lakes, or frozen fjords: implement a dedicated `ShaderMaterial` featuring Voronoi sea-ice fracture veins or multi-directional Gerstner wave normals, Fresnel sky reflections, and shoreline depth falloff.
- Sky & Atmosphere: Build a `BackSide` spherical Sky Dome `ShaderMaterial` with horizon-to-zenith atmospheric scattering, subtle solar/twilight azimuth glow, and multi-scale procedural starfield or volumetric cloud strata.

3. Calibrated CMF (Color, Material, Finish) & Lighting Architecture
- Initialize `WebGLRenderer` with `SRGBColorSpace`, `ACESFilmicToneMapping` (`toneMappingExposure = 1.05–1.18`), and `PMREMGenerator` + `RoomEnvironment` so metals and coated surfaces never reflect black void.
- Use a deliberate 3-point atmospheric rig:
  - One low-angle warm directional Key Light (`castShadow = true`, tight orthographic shadow frustum, `1024x1024`, `bias = -0.0005`, `normalBias = 0.02`) to carve crisp ridge shadows.
  - Cool sky/ground `HemisphereLight` fill for natural shadow color temperature.
  - Subtle atmospheric Rim/Backlight matching sky/aurora/horizon glow.
- Enforce `>= 0.25` roughness separation between adjacent material classes (e.g., matte aggregate `0.88`, satin composite `0.42`, brushed anodized metal `0.26`, clearcoat fairing `0.18`).

4. Procedural 3D Structures & Instanced Biomes (Zero External 404s)
- Build hero structures as 6–14 part composite `THREE.Group` assemblies using custom lofted `BufferGeometry`, `LatheGeometry`, `ExtrudeGeometry` with bevels, and `TubeGeometry`—never single-primitive placeholders.
- Scatter foliage, boulders, and micro-details via `THREE.InstancedMesh` using multi-tier organic geometries (e.g., scalloped/fluted conifer bough tiers rather than smooth cones), `±15%` scale variance, per-instance `setColorAt` tint variation, bottom-center grounding on `groundHeightAt(x, z)`, and explicit `computeBoundingSphere()`.

5. Camera Choreography, Physics & Performance Discipline
- Smooth all camera presets and interactive controls via frame-rate-independent exponential damping (`THREE.MathUtils.damp`). Frame the initial spawn vista with foreground biome depth, midground focal landmark, uncropped ridge silhouettes, and sky/atmospheric headroom.
- Pre-allocate scratch `Vector3`/`Matrix4`/`Spherical` helpers outside the animation loop (zero per-frame GC).
- Detect software WebGL (`SwiftShader`/`llvmpipe`) to scale pixel ratio/shadows and pace the render loop via `gl.fenceSync` `afterDraw()` without altering scene content or geometry.
- Decouple pure terrain, wind/erosion math, and interaction mappings into testable TypeScript modules with `node:test` unit tests.
```
