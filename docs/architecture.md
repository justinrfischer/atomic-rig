# Atomic Rig — Architecture

> Living document. Update this when you change how systems connect, not just when features ship.

## What It Is

A browser-based modular 3D avatar builder. Users place "bits" (GLB models) onto a Mixamo-compatible humanoid skeleton, adjust transforms and materials, then export a ready-to-use GLB file. A creator marketplace lets users sell bits and collections.

---

## System Map

```
┌─────────────────────────────────────────────────────────────────┐
│  Browser                                                        │
│                                                                 │
│  ┌──────────────┐    custom DOM events    ┌──────────────────┐  │
│  │  React UI    │ ◄────────────────────── │  Three.js Scene  │  │
│  │  (Editor,    │ ──────Zustand reads───► │  (Viewport,      │  │
│  │  Marketplace)│                         │  TransformableBit│  │
│  └──────┬───────┘                         └──────────────────┘  │
│         │ fetch / Server Actions                                 │
└─────────┼───────────────────────────────────────────────────────┘
          │
┌─────────▼───────────────────────────────────────────────────────┐
│  Next.js on Vercel                                              │
│                                                                 │
│  middleware.ts (Clerk auth gate)                                │
│                                                                 │
│  API Routes                                                     │
│  ├── /api/avatars/*       → Supabase (avatars table)           │
│  ├── /api/bits/*          → Supabase (bit_library, user bits)  │
│  ├── /api/bit-collections → Supabase (bit_collections)         │
│  ├── /api/marketplace/*   → Supabase + Stripe                  │
│  ├── /api/generate-3d     → Modal.com GPU → Supabase           │
│  ├── /api/export-link     → Supabase Storage                   │
│  ├── /api/webhooks/stripe → Stripe → Clerk publicMetadata      │
│  └── /api/webhooks/clerk  → Supabase user sync                 │
└──────────────────────────────────────────────────────────────┬──┘
                                                               │
          ┌────────────────┬──────────────┬────────────────────┤
          ▼                ▼              ▼                    ▼
   Supabase           Stripe         Modal.com          Upstash Redis
   (Postgres +        (payments,     (A10G GPU,         (rate limiting)
    Storage)           Connect)       image-to-3D)
```

---

## Core Architecture Patterns

These are non-obvious. Violating them causes bugs.

### 1. Event-Driven Transforms (not reactive `useEffect`)

Three.js transform updates flow through custom DOM events, never Zustand subscriptions.

```typescript
// ✅ Correct — TransformableBit.tsx listens for this
window.dispatchEvent(new CustomEvent('avatarTransformsUpdated'))

// ❌ Wrong — causes stale closures, one-frame lag during drag
useEffect(() => { mesh.position.set(...) }, [bit.transform.position])
```

**Why:** React batches updates asynchronously; Three.js reads transforms on the animation loop. Bypassing React keeps the animation loop at 60fps during drag. See `decisions.md` ADR-001.

### 2. `queueMicrotask` for Undo/Redo Sync

After `undo()` / `redo()` restores Zustand state, dispatch the update event inside `queueMicrotask`.

```typescript
// historyManager.ts / avatarStore.ts
queueMicrotask(() => window.dispatchEvent(new CustomEvent('avatarTransformsUpdated')))
```

**Why:** Zustand's setState is synchronous but React's re-render is async. The microtask gives React time to flush before Three.js reads refs. `setTimeout(0)` causes a one-frame flicker. See ADR-002.

### 3. Scene-Graph Export Priority

GLB export reads the **live Three.js scene graph**, not the JSON schema.

**Why:** The JSON stores logical state. Three.js maintains computed world matrices, bone hierarchies, and skinning — re-deriving those from JSON would require duplicating Three.js internals. VRChat's validator checks world-space correctness. See ADR-004.

**Implication:** Export must happen in the browser with the viewport live. Server-side headless export is not possible with the current architecture.

### 4. Zustand is the Single Source of Truth

`lib/avatarStore.ts` (~2000 lines) owns all editor state. Components read from it; only store actions mutate it.

```
UI interaction → store action → state update → DOM event → Three.js update
```

---

## Subsystems

### Avatar Editor

The core product. Files:

| File | Role |
|------|------|
| `lib/avatarStore.ts` | All editor state — placed bits, selection, undo stack, UI mode |
| `lib/historyManager.ts` | Undo/redo stack with `startTransform` / `endTransform` recording |
| `lib/avatarSerializer.ts` | `serializeAvatar()` → JSON, `hydrateStore()` ← JSON |
| `components/three/Viewport.tsx` | R3F canvas, environment, keyboard shortcuts |
| `components/three/TransformableBit.tsx` | Bit mesh + TransformControls + DOM event listener |
| `components/three/Skeleton.tsx` | Mixamo skeleton rig rendering |
| `components/editor/PropertiesPanelNew.tsx` | Right-panel transform/material inputs |
| `components/editor/EditorContent.tsx` | Editor shell, panel layout, file ops |

**Key data structure:**
```typescript
interface BitInstance {
  id: string          // unique placement ID
  bitId: string       // reference to bit catalog entry
  jointId: string     // bone this bit is parented to
  transform: { position, rotation, scale }  // local to bone
  material: { materialId, colors }
}
```

### GLB Export Pipeline

Triggered from `ExportGLBModal`. Runs entirely in the browser.

```
Live Three.js scene
  ↓ lib/glbExport.ts
  ├── lib/formatters/meshCombiner.ts   — merge all bit meshes
  ├── lib/formatters/textureAtlas.ts   — pack textures into one atlas
  ├── lib/formatters/meshDecimator.ts  — reduce polygon count
  ↓ lib/exportTargets/
  ├── generic.ts   — standard GLB
  └── vrchat.ts    — VRChat-specific (bone constraints, limits)
  ↓
  Downloadable .glb file
```

Most complex area technically. See `lib/glbExport.ts`, `lib/exportFormatter.ts`, and `lib/exportTargets/` for the implementation.

### FBX Export Pipeline

Also triggered from `ExportGLBModal`, runs in the browser after the GLB formatter pipeline.

```
Live Three.js scene
  ↓ lib/glbExport.ts          — bakes armature scale (0.01→1) and Z-up rotation into bones
  ↓ lib/exportFormatter.ts    — rigidSkinParentedMeshes: parent each bit mesh to its nearest bone
  ↓ lib/fbxExporter.ts        — writes binary FBX 7.4 (bones, meshes, materials, textures)
  ↓
  Downloadable .fbx file
```

**Critical conventions** — must be read before modifying `lib/fbxExporter.ts`:
- **Matrix layout:** FBX uses row-vector convention with translation in the last row. Write `m.elements` in storage order (no transpose). See [`fbx-exporter-conventions.md`](fbx-exporter-conventions.md#1-matrix-layout--mat4fbx).
- **Euler order:** FBX `eEulerXYZ` maps to Three.js `'ZYX'`, not `'XYZ'`. Wrong order silently breaks multi-axis bones (shoulders). See [`fbx-exporter-conventions.md`](fbx-exporter-conventions.md#2-euler-order-for-lcl-rotation--eulerdegxyz).
- **Unit scale:** `UnitScaleFactor = 1.0` (centimetres). Bone/vertex positions arrive from `glbExport.ts` in metres and `fbxExporter.ts` multiplies every position value by 100 before writing, so Unity's cm→m import path (÷100) applies uniformly to geometry and transforms. `UnitScaleFactor = 100` was an earlier, buggy convention — see [`fbx-exporter-conventions.md`](fbx-exporter-conventions.md#3-unit-scale--unitscalefactor).
- **Vertex storage:** vertices are written in bone-local space, not world space — Unity ignores `TransformLink`. See [`fbx-exporter-conventions.md`](fbx-exporter-conventions.md#4-vertex-storage--bone-local-space).

### Marketplace

Full e-commerce: creator listings, Stripe payments, admin review workflow. The most **opaque subsystem** — see the [Marketplace Deep-Dive](#marketplace-deep-dive) below.

### Image-to-3D Generation

Async GPU pipeline via Modal.com.

```
User uploads image
  ↓ POST /api/generate-3d
  ├── Deduct credit (Supabase RPC: deduct_credit)
  ├── Enqueue job on Modal.com (A10G GPU)
  ↓ Polling: GET /api/job-status/[jobId]
  ↓ On complete: POST /api/generate-3d/save-bit
  └── Stores model in Supabase Storage, creates bits record
```

Quality tiers: `fast` (1 credit), `balanced` (2 credits), `high` (3 credits).

### Auth & Billing

- **Auth:** Clerk handles sign-in/sign-up. `middleware.ts` protects all routes. Clerk `publicMetadata.tier` stores subscription level (`free` | `pro` | `dev`).
- **Credits:** Stored in `user_credits` table. Atomic deduction via Supabase RPC `deduct_credit()` (prevents race conditions).
- **Subscriptions:** Stripe webhook → `publicMetadata.tier` updated in Clerk. **Note: Stripe products not yet created — tier elevation is a known gap.**
- **Admin:** Separate check in `lib/adminAuth.ts`. No separate role in Clerk; hardcoded user ID list (see `adminAuth.ts`).

---

## Key Data Flows

### Placing a Bit

```
User clicks bit in library
  → LibraryStore component
  → avatarStore.addBit(bitId, jointId)
  → placedBits array updated
  → React re-renders Viewport
  → TransformableBit mounts, reads initial transform from store
  → Three.js object added to scene graph, parented to bone
```

### Saving an Avatar

```
EditorContent "Save" button
  → useSaveAvatar hook
  → lib/avatarSerializer.ts: serializeAvatar(store) → JSON
  → POST /api/avatars (create) or PATCH /api/avatars/[id] (update)
  → Supabase: avatars.data = JSON blob
  → Auto-save also runs via lib/autoSave.ts on interval
```

### Exporting GLB

```
ExportGLBModal "Export" click
  → lib/glbExport.ts
  → Reads live Three.js scene (via refs stored in avatarStore)
  → Combines meshes, atlases textures, decimates if needed
  → three-stdlib GLTFExporter → ArrayBuffer
  → Triggers browser download
  → Optional: POST /api/export-link creates shareable Supabase Storage URL
```

### Marketplace Purchase

```
Buyer clicks "Buy"
  → POST /api/marketplace/listings/[id]/purchase
  → Creates Stripe PaymentIntent
  → Returns client_secret to browser
  → Stripe Elements confirms payment
  → Stripe webhook: POST /api/webhooks/stripe
  → Webhook creates marketplace_purchases record
  → Buyer: POST /api/marketplace/listings/[id]/download
  → Returns signed Supabase Storage URL (expires in 1h)
```

---

## Marketplace Deep-Dive

The most opaque subsystem. Here's the full picture.

### Tables

```
marketplace_items         — All listings (bits, collections, avatars)
  └── marketplace_purchases — Who bought what
  └── marketplace_reports   — Flagged listings (admin review)
```

See [`database.md`](database.md) for full column reference.

### Listing Lifecycle

```
draft → pending (creator submits) → active (admin approves)
                                 → rejected (admin rejects, reason stored)
                                 → delisted (taken down after active)
```

Status stored in `marketplace_items.status`. Only `active` listings appear in browse.

### Creator Flow

1. Creator visits `/creator/onboard`
2. `POST /api/marketplace/creator/onboard` → creates Stripe Connect account, redirects to Stripe onboarding
3. Stripe redirects back to `/api/marketplace/creator/onboard/return`
4. Creator can now create listings — `POST /api/marketplace/listings`
5. Listings start as `pending`, await admin approval at `/admin/marketplace`
6. Admin approves/rejects via `PATCH /api/admin/marketplace/listings/[id]`

### Buyer Flow

1. Browse at `/marketplace` — `GET /api/marketplace/browse` (only `active` items)
2. View listing at `/marketplace/[id]`
3. Purchase: `POST /api/marketplace/listings/[id]/purchase` → Stripe PaymentIntent
4. Stripe webhook confirms → record in `marketplace_purchases`
5. Download: `POST /api/marketplace/listings/[id]/download` → signed Supabase URL

### Commission

`platform_commission_rate` stored per listing (default 30%). Stripe Connect handles payout splits automatically via application fee.

### Key Files

| File | Role |
|------|------|
| `app/api/marketplace/` | All marketplace API routes |
| `lib/marketplaceValidator.ts` | Validates listing data before insert |
| `lib/types/marketplace.ts` | TypeScript types for all marketplace entities |
| `lib/constants/marketplace.ts` | Status enums, commission rates, limits |
| `components/marketplace/` | All marketplace UI components |
| `app/marketplace/` | Marketplace pages |
| `app/admin/marketplace/` | Admin review pages |

### Known Gaps

- Stripe subscription products (`pro`, `dev` tiers) not yet created
- Creator dashboard revenue charts not yet implemented (data exists, UI pending)
- Review moderation tools in admin are basic

---

## Service Dependencies

| Service | Used For | Env Vars |
|---------|----------|----------|
| Supabase | Postgres DB + Storage | `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` |
| Clerk | Auth, user profiles, tier metadata | `CLERK_SECRET_KEY`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_WEBHOOK_SECRET` |
| Stripe | Payments, Connect, webhooks | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` |
| Modal.com | GPU image-to-3D inference | `MODAL_TOKEN_ID`, `MODAL_TOKEN_SECRET` |
| Upstash Redis | Rate limiting on generation API | `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` |
| Sentry | Error tracking | `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN` |

---

## System Explorer (Local Dev Tool)

A standalone visual debugger at `system-explorer/` (repo root, sibling to `RoboMill-app/`). Renders a live layered graph of the codebase with real-time Vercel + Supabase health overlays.

**Start it:**
```bash
cd system-explorer && npm start
# → http://localhost:4242
```

**What it shows:**
- 4-layer graph: Frontend Routes → API Routes → Lib Modules → External Services
- Edges = detected imports/calls between layers (click any node to highlight its connections)
- Supabase node: green/yellow/red ring + table row counts (avatars, bits, bit_collections, beta_signups, user_credits)
- Vercel node: last production deploy status
- Clerk, Stripe, Modal, Upstash: grey (no live API — check their status pages)
- Search bar to filter nodes; auto-reloads when source files change

**Required env vars** (add to `RoboMill-app/.env.local` — already has Supabase keys):
```
VERCEL_TOKEN=<vercel.com → Account Settings → Tokens>
VERCEL_PROJECT_ID=<vercel.com → Project Settings → General>
```

---

## Decisions Log

Full rationale is in [`decisions.md`](decisions.md). Summary:

| ADR | Decision | Why |
|-----|----------|-----|
| 001 | Event-driven transforms | React is too slow for 60fps drag; events bypass the reconciler |
| 002 | `queueMicrotask` for undo | Gives React time to flush before Three.js reads |
| 003 | Zustand over Redux/Context | Works outside React render cycle; needed for animation loop |
| 004 | Scene-graph export | Computed world matrices can't be re-derived from JSON |
| 005 | Clerk over Supabase Auth | Pre-built UI, `publicMetadata` for tier, prior experience |
| 006 | Vercel+Supabase+Modal | No server to maintain; Modal for GPU burst without dedicated hardware |
| 007 | Tier in Clerk `publicMetadata` | Avoids DB round-trip on every page load; Stripe webhook is authoritative |
