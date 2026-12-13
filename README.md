# Apex GP

A browser-based racing simulator built with TypeScript, Three.js and Vite.

## Setup

1. Install Node.js 20.19+ or 22.12+.
2. Run `npm install`.
3. Put the licensed Monza circuit GLB at `public/models/monza.glb`.
4. Put the licensed player car GLB at `public/models/apex-car.glb`.
5. Run `npm run dev` and open the local URL printed by Vite.
6. Run `npm run build` to type-check and create the production build.

## Controls

- W / Up: accelerate
- S / Down: brake / reverse
- A,D / Left,Right: steer
- Space: handbrake
- R: reset car

## Prototype limitations

This foundation loads the full circuit and player-car GLBs, follows terrain with a downward raycast, and provides basic arcade vehicle movement. The current safety boundary is a broad terrain-size limit, **not** accurate Monza track-edge collision. Proper track limits, kerbs, walls, suspension, tyre forces and wheel animation must be built from the actual imported model and tested in-browser.

The car asset is normalised to an approximate 4.8 m length. Its forward direction and spawn point may need adjustment after inspecting the actual GLBs.
