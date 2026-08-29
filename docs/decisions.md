# Architectural Decision Records

Key decisions made during Atomic Rig development and *why* — so these don't need to be re-explained in future sessions.

---

## ADR-001: Event-Driven Transforms Instead of Reactive `useEffect`

**Decision:** Three.js object transforms (`position`, `rotation`, `scale`) are updated imperatively via custom DOM events (`avatarTransformsUpdated`), not by watching Zustand state in `useEffect`.

**Why:**
- React's reconciler batches state updates asynchronously, causing Three.js objects to lag one render behind the store, producing visible jitter during drag operations.
- `useEffect` with transform dependencies creates stale closures — the closure captures the position at mount time and never sees intermediate values during fast drags.
- TransformControls fires dozens of events per second during drag; dispatching React re-renders at that frequency caused frame-rate drops.
- Imperative event dispatch is zero-cost from a React perspective — Three.js updates on the animation loop when it hears the event, not when React re-renders.

**Trade-off:** Less "React-idiomatic". New engineers expect reactive patterns. The `code-patterns.md` file documents the correct pattern prominently to prevent regressions.

---

## ADR-002: `queueMicrotask` After State Restore for Undo/Redo

**Decision:** When undo/redo restores Zustand state, the `avatarTransformsUpdated` event is dispatched inside `queueMicrotask()`, not synchronously.

**Why:**
- Zustand's `setState` is synchronous but React's re-render that reads from the store is scheduled asynchronously.
- If the DOM event fires before React re-renders with restored state, TransformableBit components read stale refs.
- `queueMicrotask` runs after the current synchronous block but before the next macro-task, giving React time to flush its updates while still being fast enough that users don't perceive a delay.

**Alternative considered:** `setTimeout(fn, 0)` — rejected because it fires after layout/paint, causing a one-frame flicker.

---

## ADR-003: Zustand Over Redux / Context for Avatar State

**Decision:** All avatar state lives in a single Zustand store (`lib/avatarStore.ts`).

**Why:**
- Three.js components (`TransformableBit`, `Viewport`) need to read and write state outside the React render cycle (inside animation loop callbacks, event handlers). Zustand's `getState()` / `setState()` work without hooks, making this straightforward.
- Redux adds boilerplate (actions, reducers, selectors) that would require significant ceremony for the high-frequency transform updates that happen during drag.
- React Context causes the entire tree to re-render on any state change — unacceptable for a 3D editor where state changes on every drag frame.
- Zustand's `subscribeWithSelector` lets Three.js components subscribe to specific slices and update only when that slice changes.

**Trade-off:** The store grew to 2000+ lines. Mitigation: split into logical slices (bits, skeleton, ui, history) grouping related actions.

---

## ADR-004: Scene-Graph Export (Live Three.js Scene → GLB)

**Decision:** GLB export reads the live Three.js scene graph directly, not the JSON avatar schema.

**Why:**
- The JSON schema stores logical state (which bits are placed, logical transforms, bone assignments). It doesn't store the computed world matrices that Three.js maintains after parenting and skinning.
- Re-computing the full scene hierarchy from JSON at export time would require duplicating Three.js internals and would likely produce subtle matrix differences from the live scene.
- VRChat's validator checks bone hierarchy and world-space transform correctness. Reading the live scene guarantees what users *see* is what gets exported.
- All fixing of bone parenting, material assignment, and mesh merging can target the Three.js object graph before GLTF serialization.

**Trade-off:** Export must happen while the 3D viewport is live (can't be a headless server-side operation). Acceptable for an in-browser tool.

---

## ADR-005: Clerk for Auth (Not Supabase Auth)

**Decision:** User authentication is handled by Clerk, not Supabase's built-in auth.

**Why:**
- Clerk provides pre-built UI components (sign-in, sign-up, user profile) that match the product's visual style with less custom code.
- Clerk's `publicMetadata` supports custom claims (`tier`, `credits`) that can be read on the client without an extra DB round-trip — useful for feature gating without hitting Supabase on every page load.
- Supabase RLS policies accept Clerk JWTs via custom JWT templates, so the two integrate seamlessly.
- The team had prior Clerk experience; switching would have no clear benefit over the switching cost.

**Implication:** `getSupabaseAdmin()` (service-role client that bypasses RLS) is necessary for server-side operations where the Clerk JWT can't be forwarded. Always scope admin client queries with `.eq('user_id', userId)`.

---

## ADR-006: Vercel + Supabase + Modal Over a Monolithic Backend

**Decision:** Stateless Next.js functions on Vercel handle API logic; Supabase is the persistent store; Modal.com is ephemeral GPU compute for Image-to-3D.

**Why:**
- No server to maintain or scale — cost scales to zero when idle, critical for an early-stage SaaS.
- Supabase provides Postgres + Storage + RLS in a managed service, removing the need for a separate object store and auth-aware DB layer.
- Image-to-3D generation requires A10G/A100 GPU hardware that would be expensive to keep hot. Modal's serverless GPU approach (cold start ~10s) is acceptable for a generation workflow where users expect to wait.
- Upstash Redis (serverless) handles rate limiting without a persistent Redis instance.

**Trade-off:** Cold starts on Vercel edge functions and Modal GPUs. Mitigation: keep API routes lean and use Modal's container pre-warming for high-usage periods.

---

## ADR-007: Subscription Tiers via Clerk `publicMetadata` + Stripe

**Decision:** User subscription tier (`free` | `pro` | `dev`) is stored in Clerk `publicMetadata.tier`, written by the Stripe webhook handler on subscription events.

**Why:**
- Allows the client to read tier from the Clerk session token without a Supabase round-trip on every page load.
- The Stripe webhook is the authoritative trigger — tier is only elevated after payment confirmation, never by client-side code.
- Keeps billing logic out of Supabase RLS policies (which would be complex to maintain).

**Status:** Stripe subscription products (Pro $10/mo, Dev $25/mo) not yet created. Clerk `publicMetadata.tier` not yet being written. This is a known gap in the marketplace subsystem — see the Marketplace section of [`architecture.md`](architecture.md).
