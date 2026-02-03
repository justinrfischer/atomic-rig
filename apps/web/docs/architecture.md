# Architecture Overview 🏗️

```
SYSTEM OVERVIEW

+----------------------+      +-----------------------------+      +-------------------------------+
|  Browser / Client    | <--> |  Next.js Frontend (Vercel)  | <--> |  Supabase (DB + Storage)      |
|  - React (App Router)|      |  - app/*, components/*      |      |  - Buckets: `user-uploads`    |
|  - React Three Fiber |      |  - Server API routes         |      |    `thumbnails`               |
|  - Clerk (auth)      |      |  - Uses admin Supabase      |      |  - Tables: `bits`, `avatars`   |
+----------------------+      +-----------------------------+      +-------------------------------+
      ^  |   ^                          ^   |   ^                            |   ^
      |  |   | Upload bits / actions   |   |   | Signed URLs / metadata      |   |
      |  |   +-------------------------+   |   +------------------------------+   |
      |  |                                 |                                     |
      |  +---- User features: Upload bits,  |                                     |
      |        Store configs, Hydrate robots|                                     |
      |                                      +-------------------------------------+
      |                                                                      db writes & storage
      |                                                                      (model files, thumbnails)
      +------------------------------------------------------------------------------>
```

---

## Upload sequence (detailed)

```
User -> Frontend: Select GLB file + metadata (name, category, preferred joint types)
Frontend -> POST /api/upload-bit: multipart/form-data (file + metadata + cookie/session)
Server (/api/upload-bit) -> Validate & analyze: `lib/bitUpload.ts` (analyzeModel -> vertex_count, bbox)
Server -> Supabase Storage (admin client): upload model to `user-uploads` (service role key)
Server -> Supabase Storage: upload thumbnail to `thumbnails` (optional)
Server -> Supabase DB: insert row into `bits` (model_path, thumbnail_path, metadata, analysis)
Server -> Frontend: Respond { success, bitId, model_path (signed/public url), thumbnail }
Frontend -> (optionally) fetch signed URL to preview or load model in canvas
```

---

## 🔧 Features & Responsibilities

- **Bit upload & validation** — Client validates GLB (extension/size), runs `analyzeModel()` & `generateThumbnail()` in `lib/bitUpload.ts`.
- **Storage & metadata** — Models stored in **`user-uploads`** and thumbnails in **`thumbnails`**; metadata saved in **`bits`** table.
- **Avatar composition (runtime)** — `useAvatarStore` (`lib/avatarStore.ts`) holds `placedBits`; `TransformableBit` parents placed bits to bone `Object3D`s from `Skeleton.tsx`.
- **Selection & Placement** — Managed by `useAvatarStore` (`selectedBitId`, `selectedInstanceId`, `placeBit`, `selectInstance`). UI panels (e.g., `PropertiesPanel`) interact with the store.
- **Parenting & transform preservation** — `TransformableBit.tsx` computes world→local transforms when attaching to bones so bits maintain their world placement during animations.
- **Animation playback** — `lib/animationManager.ts` manages `AnimationMixer` and actions; `Skeleton.tsx` initializes and updates the mixer each frame.

---

## 📁 Important files & helpers

- Upload flow: `app/api/upload-bit/route.ts`, `lib/bitUpload.ts`
- Avatar: `lib/avatarStore.ts`, `components/three/TransformableBit.tsx`, `components/three/Skeleton.tsx`
- Animation: `lib/animationManager.ts`, `lib/animationLoader.ts`
- Storage helpers: `lib/storage.ts`, `lib/supabase.ts`
- DB schema: `supabase_bits_table.sql`

---

> **Note:** Server-side storage ops require `SUPABASE_SERVICE_ROLE_KEY` and matching `SUPABASE_URL`. Invalid/mismatched keys result in `Invalid Compact JWS` and signed URL errors.

---

## ✅ Next steps & offers

- I can export a visual PNG/SVG of this diagram (Mermaid or Graphviz) and add it to `docs/` for richer docs. Want a PNG or SVG?
- I can also add a small `GET /api/_supabase-admin-check` endpoint to verify server credentials on deploy.

---

## 🔧 Key responsibilities & features

- **Bit upload & validation**
  - Client validates GLB uploads, runs `analyzeModel()` and `generateThumbnail()` in `lib/bitUpload.ts`.
- **Storage & metadata**
  - Models stored in Supabase **`user-uploads`**; thumbnails in **`thumbnails`**. Metadata is written to the **`bits`** table.
- **Avatar composition (runtime)**
  - The avatar is composed from `placedBits` in `useAvatarStore` (`lib/avatarStore.ts`). Each placed bit becomes a `TransformableBit` that is parented to a bone object exposed by `components/three/Skeleton.tsx`.
- **Selection & placement**
  - Selection state and placement actions are handled by `useAvatarStore` (e.g., `selectedBitId`, `selectedInstanceId`, `placeBit`, `selectInstance`). UI panels (e.g., `PropertiesPanel`) read and mutate this store.
- **Parenting & transform preservation**
  - `TransformableBit.tsx` parents group nodes to bone `Object3D`s and computes local transforms to preserve world-space placement.
- **Animation playback**
  - `lib/animationManager.ts` manages a Three.js `AnimationMixer` and actions. `components/three/Skeleton.tsx` initializes the mixer and calls `AnimationManager.updateAnimation(delta)` on each frame.
- **Testing & monitoring**
  - Playwright for E2E tests (e.g., viewport tests), and Sentry for error reporting.

---

## 📁 Important files & helpers

- Upload flow: `app/api/upload-bit/route.ts`, `lib/bitUpload.ts`
- Storage: `lib/storage.ts`, Supabase buckets `user-uploads`, `thumbnails`
- Bits metadata table: `supabase_bits_table.sql`
- Avatar store & selection: `lib/avatarStore.ts`
- Rendering / parenting: `components/three/TransformableBit.tsx`, `components/three/Skeleton.tsx`
- Animation manager: `lib/animationManager.ts`, animation loader: `lib/animationLoader.ts`
- Catalog & lookups: `lib/bitCatalog.ts`

---

> **Note:** Server-side storage operations require the **Service Role** key (`SUPABASE_SERVICE_ROLE_KEY`) and a matching `SUPABASE_URL`. Mismatched or invalid keys produce `Invalid Compact JWS` errors when creating signed URLs.

---

## ✅ Next steps & tips

- If you want, we can expand this into a sequence diagram for the upload flow (client → API → Supabase) or add a small health-check endpoint to verify admin credentials on deploy.
- To run local checks: `npm run dev` and to run tests: `npm run test:e2e` (Playwright). Replace commands with actual scripts if different in your `package.json`.
