# Apex GP — Architecture v1

A browser-first Formula racing simulator rebuilt from a clean application foundation.

## Product constraints

- Browser-based; local development through Vite.
- TypeScript and Three.js.
- Cars are the only externally sourced 3D assets.
- Circuit geometry, environment, materials, rendering integration, physics, race systems, UI and audio are developed in this project.
- Maximum-quality desktop rendering is the primary target, with scalable settings added after the high-quality path is established.
- No complete racing-game framework or prebuilt circuit environment.

## Runtime layers

1. **Application shell** — boot, lifecycle, loading and error boundaries.
2. **Rendering** — renderer backend, scene, camera, lighting, post-processing and quality profiles.
3. **World** — coordinate conventions, track surface, terrain, environment and static scene objects.
4. **Vehicle integration** — imported car visual model, transforms, wheel anchors and animation.
5. **Simulation** — fixed-step vehicle dynamics, tyre model, suspension, aerodynamics and collision queries.
6. **Race systems** — track progress, timing, sessions, rules, AI and strategy.
7. **Presentation** — cockpit, cameras, HUD, menus, audio and accessibility.

## Engineering rules

- Keep rendering, simulation, world and UI independent.
- Use metres and a documented world-coordinate convention.
- Use a fixed timestep for physics; rendering uses its own frame loop.
- Never derive a grid spawn from the bounding-box centre of an entire environment.
- Track data owns grid positions, orientation, pit lane and checkpoints.
- Avoid unbounded device pixel ratios and uncontrolled shadow-map costs.
- Prefer deterministic, testable simulation code.
- Do not claim a feature is complete until it has been run and verified.

## Current foundation

- Vite application shell.
- Three.js WebGL renderer with high-performance context preference.
- ACES filmic tone mapping and sRGB output.
- High-quality shadow configuration.
- Central keyboard input manager.
- Resize observer and clean disposal lifecycle.
- Maximum graphics profile with a capped device pixel ratio.

## Next milestones

1. Add a renderer capability layer and evaluate WebGPU support against the WebGL baseline.
2. Add a debug world and coordinate/grid tools.
3. Build a procedural test circuit from authored track data.
4. Implement track surface sampling and deterministic grid spawn.
5. Add the imported car visual model.
6. Develop and validate the fixed-step vehicle simulation.
7. Build Monza and its environment to production quality.
