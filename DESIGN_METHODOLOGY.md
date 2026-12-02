# The Pulse of the North — Industrial Design, CMF & Computational Graphics Methodology

## 1. Narrative & Design Thesis
**The Pulse of the North** visualizes clean kinetic energy harvested across the alpine ridges of Norrland, Northern Sweden, and transmitted via High-Voltage Direct Current (HVDC) corridors into a coastal smart-grid city. Every geometric proportion, material surface, and shader cue bridges **real-world Nordic wind engineering** with **real-time computational physics**.

---

## 2. CMF (Color, Material, Finish) Specification

| Assembly Zone | Material Class | Color / Hex | Roughness | Metalness | Surface Finish & Rationale |
| :--- | :--- | :--- | :---: | :---: | :--- |
| **Turbine Foundation Caisson** | Cast Arctic Basalt Concrete | `#526275` | `0.90` | `0.06` | Matte poured aggregate anchored flush to `groundHeightAt(x, z)` |
| **Base Transition Safety Collar** | Powder-Coated Signal Amber | `#f59e0b` | `0.40` | `0.18` | High-visibility maintenance demarcation against deep snowpack |
| **Transition Flange & Pitch Bearings** | Anodized Slate Titanium | `#334155` | `0.28` | `0.84` | Brushed machined metal catching twilight rim & `RoomEnvironment` highlights |
| **Tubular Tower Mast** | Satin Nordic Composite Coat | `#e8eff7` | `0.44` | `0.16` | Subtle circumferential panel-seam roughness variation; stands out against blue-hour snow |
| **Nacelle Cowling & Ogive Spinner** | Gelcoat Fiberglass | `#f8fafc` | `0.20` | `0.18` | Semi-gloss aerodynamic housing (`clearcoat` sheen) with dark graphite radiator louvers (`#111827`) |
| **Airfoil Rotor Blades** | Carbon/Glass Composite + Tip Coat | `#f1f7fd` / `#ef4444` | `0.26` | `0.12` | Lofted NACA-style blade with Signal-Red aviation safety tips (outer 18% span) |
| **HVDC Substation & Transformers** | Dark Steel + Glazed Cyan Porcelain + Copper Busbars | `#1e293b` / `#38bdf8` / `#c27849` | `0.32–0.45` | `0.15–0.85` | Multi-material industrial contrast separating structural steel, porcelain insulators, and energized busbars |
| **Nordic Metropolis Towers** | Brushed Titanium, Nordic Timber & Curtain Glass | `#1a293e` / `#8f5c3e` | `0.22–0.65` | `0.10–0.72` | Stepped setbacks with dynamic emissive window matrices coupled to live grid surge state |

---

## 3. Computational 3D Geometry & Physics Pipeline

1. **Parametric Lofted Airfoil Blades (`BufferGeometry`)**:
   - Lofted across 14 span stations (`0.22m` to `5.67m`) transitioning from circular root pitch-bearing collar to cambered NACA chord shoulder and tapered swept tip.
   - Continuous aerodynamic pitch twist (`0.36 rad` root to `0.06 rad` tip) with indexed mesh topology and computed smooth vertex normals.
2. **Domain-Warped Ridged Multifractal Terrain (`src/simulation/terrain.ts`)**:
   - Glacial U-shaped fjord valley carved via domain-warped FBM + ridged noise (`abs(n * 2 - 1)` folded octaves) with deterministic bottom-center grounding for all turbines and instanced spruce trees.
3. **Curl-Noise 3D Wind Field & Betz Power Curve (`src/simulation/windField.ts`)**:
   - Divergence-free-inspired stream-function wind vector field (`sampleWindField`) driving per-turbine nacelle yaw alignment, angular rotor velocity, snowdrift advection, and cubic Betz-regime MW generation (`computeTurbineOutputMw`).
4. **Custom GLSL Optics (`src/world/shaders.ts`, `aurora.ts`, `energyFlow.ts`)**:
   - **Polar Sky Dome**: Twilight Rayleigh gradient + scintillating multi-scale starfield.
   - **Geomagnetic Aurora Curtains**: 5 field-aligned ribbons with FBM vertical ionization striations (`557.7nm` emerald, `427.8nm` cyan, `630nm` violet).
   - **Alpine Snow & Gneiss Shader (`onBeforeCompile`)**: Slope-masked rock stratification, sastrugi wind ripples, view-dependent snow crystal glints, and height-exponential valley mist.
   - **HVDC Phase-Wave Conduits & Fresnel Shockwaves**: Traveling electromagnetic pulse tubes, plasma surge packets, and Fresnel energy shells.
