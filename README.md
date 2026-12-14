# Apex GP

A browser-based Formula racing simulator being developed from the ground up.

## Development

Requirements:
- Node.js 22 or newer
- npm

Run locally:

```bash
npm install
npm run dev
```

Create a production build:

```bash
npm run build
npm run preview
```

## Project principles

- Browser-first, desktop-quality rendering.
- TypeScript and Three.js.
- Cars are the only externally sourced 3D assets.
- Circuit geometry, environment, materials, rendering integration, physics, race systems, UI and audio are developed in this project.
- Maximum graphics is the primary visual target, with scalable quality controls to follow.
- No prebuilt circuit environments or complete racing-game frameworks.

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the system design and milestones.
