# Atomic Rig

A web-based modular 3D avatar builder. Assemble avatars from interchangeable
"bits" on a Mixamo-compatible humanoid skeleton and export production-ready
GLB and FBX files for VRChat, Unity, and Unreal.

[live site](https://atomicrig.com)

> **This is a point-in-time snapshot, tagged `v1.0` (August 2026).**
> Atomic Rig is a live product that continues to be developed privately; this
> repository is a published cut of it rather than its working tree, and it is not
> tracked against ongoing development. Everything here is internally consistent as
> of the tag — the docs describe this code, and the tests pass against it — but it
> will drift from the live site over time. See [Getting started](#getting-started)
> for what a clone can and cannot do.


![The Atomic Rig editor](apps/web/public/editor-screenshot.webp)

## What makes it interesting

- **A hand-written binary FBX 7.4 exporter** (`lib/fbxExporter.ts`) — bind poses,
  skin deformers, and material graphs written byte-by-byte, because no
  JavaScript library produced rigs that Unity would accept. See
  `docs/fbx-exporter-conventions.md`.
- **Event-driven transforms.** Transform updates flow through custom DOM events
  rather than React state, avoiding stale closures and per-frame re-renders in
  a 60 fps scene. See `docs/decisions.md`.
- **Scene-graph-first export.** Transforms and parenting are correct in the live
  Three.js scene graph, never patched post-export.
- **Gaussian-splat environments** rendered alongside conventional meshes.

## Architecture

![System architecture](docs/diagrams/system-context.svg)

| Diagram | What it shows |
|---|---|
| [System context](docs/diagrams/system-context.svg) | Services and data flow |
| [Export pipeline](docs/diagrams/export-pipeline.svg) | Scene graph to GLB/FBX |
| [Transform flow](docs/diagrams/transform-flow.svg) | Event-driven state updates |
| [Data model](docs/diagrams/data-model.svg) | Supabase tables and RLS |

## Stack

Next.js 16 · React 19 · TypeScript · Three.js + React Three Fiber · Zustand ·
Supabase (Postgres + Storage) · Clerk · Stripe · Modal.com (GPU inference) ·
Upstash Redis · Sentry · Vercel

## Project layout

This is an npm workspaces monorepo:

```
apps/web/               Next.js app (the editor, API routes, tests)
packages/mcp-server/    MCP server package
services/trellis-modal/ TRELLIS.2 image-to-3D inference on Modal.com (Python)
tools/system-explorer/  Standalone codebase visualizer
```

## Getting started

```bash
npm install
cp apps/web/.env.example apps/web/.env.local   # fill in your own keys
npm run dev
```

### What a clone can and cannot do

The app builds and its 577 unit tests pass from a clean clone. Running it end to end
needs infrastructure this repository cannot carry:

- **3D assets are not included.** They resolve through `NEXT_PUBLIC_ASSET_CDN_URL` when
  set, and fall back to a local `public/models` directory when it is not. Neither exists
  in a fresh clone, so the viewport renders its procedural studio environment rather than
  the Gaussian-splat capture.
- **The Mixamo skeleton and animations are not redistributable.** Supply your own Mixamo
  export to run the project locally — see [docs/asset-credits.md](docs/asset-credits.md).
- **Backing services are yours to supply.** Supabase, Clerk, Stripe, Modal and Upstash all
  need your own projects and keys; see `apps/web/.env.example`.
- **The `bits` table has no verified migration** — see
  [`apps/web/supabase_updates/README.md`](apps/web/supabase_updates/README.md).

The code is here to be read and understood. Standing up a running instance is possible,
but it is not what this repository is for.

## Tests

```bash
npm test        # unit (vitest, via apps/web)
npm run test:e2e   # end-to-end (playwright, via apps/web)
```

## Documentation

[Architecture](docs/architecture.md) · [Avatar data model](docs/avatar-data-model.md) · [API](docs/api.md) ·
[Database](docs/database.md) · [Testing](docs/testing.md) ·
[Decisions](docs/decisions.md) · [Code patterns](docs/code-patterns.md)

## Licence

[AGPL-3.0](LICENSE).
