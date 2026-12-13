# Apex GP

Browser racing simulator built with TypeScript, Three.js and Vite.

## Run locally
1. Install Node.js 20.19+ or 22.12+.
2. Run `npm install`, then `npm run dev`.
3. Optional persistent assets: put the circuit at `public/models/monza.glb` and the player car at `public/models/apex-car.glb`.
4. Run `npm run build` for a production build.

## Load models in the game
Open **LOAD ASSETS** and choose the circuit and car GLB files. Browser-selected files are loaded locally for the current tab only; they are not uploaded to GitHub or stored on a server. Select them again after refreshing. For permanent hosting, add the files to `public/models/` in the repository.

## Controls
- W / Up: throttle
- S / Down: brake, then reverse
- A,D / Left,Right: steering
- Space: handbrake
- R: reset

## Vehicle model and current limitations
The car uses a real-time single-track (bicycle) dynamics approximation: front/rear slip angles, saturating lateral tyre forces, yaw inertia, engine gearing, braking, aerodynamic drag and downforce. This is more physically grounded than the old arcade speed/heading controller, but it is not a full four-wheel tyre, suspension or differential simulation.

The broad world boundary is only a safety guard, not Monza road-edge or barrier collision. Exact track limits, kerbs, barrier colliders, spawn placement and asset orientation still need calibration against the actual uploaded GLBs and browser testing.
