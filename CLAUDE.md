# Atomic Rig — Claude Project Context

## Project Overview
**Atomic Rig** is a web-based modular 3D avatar builder. Users assemble avatars from "bits" on a Mixamo-compatible humanoid skeleton and export ready-to-use GLBs.

**Stack:** Next.js 16 · React 19.2.3 · TypeScript · Three.js + React Three Fiber + Drei · Zustand · Supabase (Postgres + Storage) · Clerk (auth) · Stripe (payments) · Modal.com (GPU inference) · Upstash Redis (rate limiting) · Sentry · Vercel

**Working directory:** this is an npm workspaces monorepo — run `npm` scripts from the repo root (they delegate to `apps/web`). Paths in the tables below (e.g. `lib/avatarStore.ts`) are relative to `apps/web/`.

## Architecture Principles — Read This First

### 1. Event-Driven Transforms (NOT reactive `useEffect`)
Transform updates flow through custom DOM events, not state subscriptions:
```typescript
// ✅ Correct
window.addEventListener('avatarTransformsUpdated', handler)
// ❌ Wrong — causes stale closures and constant re-renders
useEffect(() => { ... }, [instance.transform.position])
```

### 2. `queueMicrotask` for Undo/Redo Sync
After restoring state, dispatch the update event inside `queueMicrotask` so React has rendered before Three.js reads:
```typescript
queueMicrotask(() => window.dispatchEvent(new CustomEvent('avatarTransformsUpdated')))
```

### 3. Scene-Graph Export Priority
All transforms and parenting must be correct in the live Three.js scene graph — not patched post-export. GLB export reads the live scene directly.

### 4. Zustand Store is Source of Truth
`lib/avatarStore.ts` (~2000 lines) is the canonical state. Components read from it; only store actions mutate it.

## Key Files Quick Reference
| File | Purpose |
|------|---------|
| `lib/avatarStore.ts` | Zustand store — all avatar state + actions (2000+ lines) |
| `lib/historyManager.ts` | Undo/redo with `startTransform`/`endTransform` |
| `lib/avatarSerializer.ts` | Save/load avatar JSON |
| `lib/animationManager.ts` | Animation playback, speed, blending |
| `lib/animationLoader.ts` | Load Mixamo FBX animations |
| `lib/glbExport.ts` | GLB + FBX export pipeline (armature bake, formatter, calls fbxExporter) |
| `lib/fbxExporter.ts` | Binary FBX 7.4 writer — see `docs/fbx-exporter-conventions.md` before editing |
| `components/three/TransformableBit.tsx` | Bit mesh + TransformControls integration |
| `components/three/Viewport.tsx` | Main Three.js canvas |
| `components/three/Skeleton.tsx` | Skeleton rig rendering |
| `components/editor/PropertiesPanelNew.tsx` | Right-panel editor UI |
| `components/editor/EditorContent.tsx` | Editor layout shell |
| `app/api/` | Next.js App Router API routes (all protected by Clerk auth) |

## Auth & Security Rules
- Every mutating API route (`POST`, `PUT`, `PATCH`, `DELETE`) must call `auth()` from `@clerk/nextjs/server` and return 401 if `userId` is null
- `getSupabaseAdmin()` bypasses RLS — always add `.eq('user_id', userId)` when using it for user-owned data
- Stripe webhook routes must call `stripe.webhooks.constructEvent()` before processing any payload
- Never reference Modal API keys or Stripe secret keys in client components
- All `NEXT_PUBLIC_` env vars must be non-sensitive

## Work In Progress

Active and planned work spans: animation blending and crossfade, marketplace UI
(API is done, UI is pending), a full-stack bit collections feature, GLB export
for VRChat (PC + Quest), an image-to-3D generation pipeline, general performance
optimization, and MCP integration (API keys + MCP server).

## Dev Commands
See `docs/commands.md` for full reference. Quick summary (run from repo root):
- `npm run dev` — start local dev server (port 3000)
- `npm run build` — production build
- `npm test` — unit tests (vitest)
- `npm run test:e2e` — E2E tests (playwright)

## Deeper Context
- `docs/architecture.md` — living system map: subsystems, data flows, FBX export pipeline, marketplace deep-dive, decisions summary
- `docs/avatar-data-model.md` — how bits, bit instances, collections and avatars layer together; runtime vs persisted shapes
- `docs/database.md` — consolidated schema for all Supabase tables, migration order, RLS summary
- `docs/api.md` — full route index: auth requirements, DB tables touched, request/response notes
- `docs/testing.md` — coverage map, how to run, CI status, known gaps
- `docs/fbx-exporter-conventions.md` — **must-read before editing `fbxExporter.ts`**: matrix layout, Euler order, unit scale, BindPose vs Lcl hierarchy
- `docs/code-patterns.md` — canonical code examples (event-driven, history, NumberInput)
- `docs/file-structure.md` — full key file map with TypeScript interfaces
- `docs/decisions.md` — full ADR rationale for key architectural decisions
- `docs/known-issues.md` — resolved bugs and active limitations
- `docs/commands.md` — full dev command reference
- `docs/agents/` — domain subagent definitions (animation, export, marketplace, security)
