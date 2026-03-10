# Social Sharing Feature — Plan

**Status:** Planning  
**Created:** March 9, 2026  
**Goal:** Let users capture a cinematic highlight of their built avatar and share it on social platforms (Twitter/X, Discord, Reddit, etc.) with a link back to Atomic Rig.

---

## Overview

Users click a **"Share Avatar"** button, a short cinematic clip is rendered in-browser (3–5 second camera orbit around the avatar playing an idle animation), exported as a **WebM/MP4 video** or **animated GIF**, uploaded to Supabase Storage, and a permanent shareable URL is generated (`atomicrig.io/share/[id]`). That page has full Open Graph meta tags so the video/preview embeds natively on Twitter, Discord, and Reddit.

---

## User Flow

```
Editor → "Share" button → Share Modal
  → Preview plays in modal (camera orbiting avatar)
  → User picks: GIF | Video (WebM) | Static PNG
  → User optionally adds caption
  → [Export & Publish] button
    → capture runs (progress bar)
    → upload to Supabase Storage
    → POST /api/share → creates share record in DB
    → Share URL copied to clipboard + social buttons shown
       Twitter | Discord | Reddit | Copy Link
```

---

## Technical Architecture

### 1. Capture Engine (`lib/avatarCapture.ts`)

**Canvas recording** — capture the existing Three.js `<canvas>` directly using browser APIs. No off-screen renderer needed (avoids doubling GPU work).

**GIF export** — use `gif.js` (MIT licence). Runs encoding in a Web Worker; does not block UI.

**Video export** — use `MediaRecorder` with `canvas.captureStream(30)`. Output: `video/webm;codecs=vp9`. Modern browsers support this natively with no extra libraries.

**PNG export** — single `gl.domElement.toDataURL('image/png')` call after `gl.preserveDrawingBuffer = true`.

```typescript
// lib/avatarCapture.ts
export type CaptureFormat = 'gif' | 'webm' | 'png'

export interface CaptureOptions {
  format: CaptureFormat
  durationMs: number       // default 4000
  fps: number              // default 30
  width: number            // default 600
  height: number           // default 600
  onProgress: (pct: number) => void
}

export async function captureAvatarHighlight(
  canvas: HTMLCanvasElement,
  options: CaptureOptions
): Promise<Blob>
```

**Important:** `next.config.ts` must add `preserveDrawingBuffer: true` to the WebGL context, OR the Canvas component must use `gl={{ preserveDrawingBuffer: true }}`. Currently the Viewport does not pass this; it must be added for `toDataURL` to work.

### 2. Cinematic Camera (`lib/cameraChoreography.ts`)

A scripted camera sequence that runs for the duration of the capture. Driven by `requestAnimationFrame` timing against a clock, **not** the animation mixer delta, so it runs in lockstep with capture frames.

**Default sequence (4 seconds):**

| Time | Camera Action |
|------|---------------|
| 0 – 0.5 s | Hold front-facing hero shot |
| 0.5 – 2.5 s | Smooth orbit 90° right (eased in/out) |
| 2.5 – 3.5 s | Continue orbit 90° more while slightly elevating |
| 3.5 – 4.0 s | Slow ease back to front |

Implementation is a pure function accepting `(t: number, controls: OrbitControlsImpl, targetPosition: Vector3)` where `t` is 0→1. Uses a cubic-ease applied to azimuth angle, no external tween library required. The OrbitControlsImpl already has `minAzimuthAngle` / `maxAzimuthAngle` plus `target` — we just set `controls.object.position` and `controls.update()` each frame.

```typescript
// lib/cameraChoreography.ts
export function applyCameraChoreography(
  progress: number,            // 0 → 1
  initialAzimuth: number,
  orbitControls: OrbitControlsImpl,
  avatarCenter: Vector3,
  captureDistance: number
): void
```

During capture, OrbitControls user interaction is **disabled** (`controls.enabled = false`), re-enabled on completion.

### 3. Share Record (`/api/share`)

**POST** — creates a new share, returns `{ shareId, shareUrl }`

```typescript
// app/api/share/route.ts
// Auth: Clerk — must be signed in
// Body: { format: 'gif'|'webm'|'png', caption?: string, avatarId?: string }
// 1. Generates a nanoid short ID
// 2. Inserts row into `avatar_shares` table
// 3. Returns presigned Supabase Storage upload URL
// 4. Client uploads blob to that URL
// 5. Client calls PATCH /api/share/[id] to mark as published
```

**GET `/api/share/[id]`** — public, returns share metadata for the share page.

### 4. Share Page (`/share/[id]`)

A Next.js App Router page with full Open Graph + Twitter Card meta.

```tsx
// app/share/[id]/page.tsx
export async function generateMetadata({ params }) {
  const share = await getShare(params.id)
  return {
    title: `${share.username}'s Atomic Rig Avatar`,
    description: share.caption || 'Built on Atomic Rig — the modular avatar builder',
    openGraph: {
      images: [share.thumbnail_url],
      videos: share.format === 'webm' ? [share.media_url] : undefined,
    },
    twitter: {
      card: share.format === 'gif' ? 'summary_large_image' : 'player',
      // Twitter player card for video embeds
    },
  }
}
```

The page body shows:
- The video/GIF autoplaying, looping, muted
- Avatar creator username + avatar name (if saved)
- "Build your own on Atomic Rig →" CTA button linking to `/`
- If the avatar was saved + public: "View in Marketplace" link

### 5. Database Migration

```sql
-- supabase_avatar_shares_migration.sql
create table avatar_shares (
  id            text primary key,                    -- nanoid, ~10 chars
  user_id       text not null,
  avatar_id     uuid references avatars(id),         -- nullable (unsaved avatars can still share)
  format        text not null check (format in ('gif','webm','png')),
  media_url     text,                                -- Supabase storage public URL (set after upload)
  thumbnail_url text,                                -- first-frame PNG, always generated
  caption       text,
  published     boolean default false,
  created_at    timestamptz default now(),
  view_count    integer default 0
);

create index on avatar_shares (user_id);

-- RLS
alter table avatar_shares enable row level security;
create policy "Anyone can read published shares"
  on avatar_shares for select using (published = true);
create policy "Users manage own shares"
  on avatar_shares for all using (auth.uid()::text = user_id);
```

**Storage bucket:** `avatar-shares` — public read, authenticated write, 50 MB max per file.

---

## UI Components

### `ShareModal` (`components/editor/ShareModal.tsx`)

```
┌─────────────────────────────────────────────────┐
│  Share your avatar                          [×]  │
│                                                  │
│  ┌────────────┐  Preview animation plays here   │
│  │            │  (live canvas or pre-rendered   │
│  │ [preview]  │   thumbnails strip)              │
│  └────────────┘                                  │
│                                                  │
│  Format:  ○ GIF   ● Video   ○ PNG               │
│                                                  │
│  Caption (optional):  ___________________________│
│                                                  │
│  [ Export & Share ]          (~ 5 sec)          │
│                                                  │
│  ──────────────────── or ────────────────────── │
│  After export:                                   │
│  [ 🐦 Twitter ]  [ Discord ]  [ 📋 Copy link ]  │
└─────────────────────────────────────────────────┘
```

- The modal mounts a **secondary off-screen canvas** of fixed 600×600 to avoid resizing the main editor viewport during capture.

### `ShareButton` in `EditorContent.tsx`

A small button in the top toolbar next to the existing Save button. Disabled when no bits are placed.

---

## Implementation Phases

### Phase A — Core Capture (3–4 days)
1. Add `preserveDrawingBuffer: true` to Viewport Canvas
2. Create `lib/cameraChoreography.ts`
3. Create `lib/avatarCapture.ts` with WebM + PNG support (GIF in Phase B)
4. `ShareModal` component with live preview + progress bar
5. `/api/share` POST + PATCH routes (auth required)
6. Supabase Storage bucket + DB migration
7. ShareButton in editor toolbar

### Phase B — GIF + Share Page (2–3 days)
1. Add `gif.js` dependency, integrate into `avatarCapture.ts`
2. `/share/[id]` page with full OG meta
3. Social share buttons (Twitter intent URL, Discord copy-link)
4. View counter increment on page load (fire-and-forget PATCH)

### Phase C — Polish (1–2 days)
1. Caption input
2. "Copy link" clipboard API + toast confirm
3. Share history in user profile (`/profile` → "My Shares" tab)
4. Rate limiting via Upstash (max 10 shares per user per hour)
5. Admin can flag / delete shares

---

## Dependencies to Add

| Package | Purpose | Size | License |
|---------|---------|------|---------|
| `gif.js` | GIF encoding in Web Worker | ~100KB | MIT |
| `nanoid` | Short unique share IDs | ~1KB | MIT |

`gif.js` requires copying `gif.worker.js` to `/public`. No build step changes needed.

---

## Open Questions

1. **Video duration:** 4 seconds feels right for Twitter/Discord embeds. Confirm?
2. **Canvas size:** 600×600 square for Instagram-friendliness, or 16:9 (1280×720)?  
   Recommend: **600×600** default, with a "widescreen" toggle for Twitter.
3. **Watermark:** Should exported files include an "Atomic Rig" logo watermark? Helps virality.  
   Recommend: **yes**, subtle bottom-right corner overlay drawn on the canvas before capture.
4. **Unauthenticated sharing:** Allow guests to export locally (download file) without creating a shareable URL?  
   Recommend: **yes** — local download doesn't require signing in. Sharing URL requires auth.
5. **Background:** Use the current editor background (light blue `#e8eef8`) or offer a dark/studio option?  
   Recommend: **offer 3 presets** in the modal: Studio White, Space Dark, current editor color.

---

## Files to Create / Modify

| Action | File |
|--------|------|
| Create | `lib/cameraChoreography.ts` |
| Create | `lib/avatarCapture.ts` |
| Create | `components/editor/ShareModal.tsx` |
| Create | `components/editor/ShareButton.tsx` |
| Create | `app/api/share/route.ts` |
| Create | `app/api/share/[id]/route.ts` |
| Create | `app/share/[id]/page.tsx` |
| Create | `supabase_avatar_shares_migration.sql` |
| Modify | `components/three/Viewport.tsx` — add `preserveDrawingBuffer`, expose canvas ref |
| Modify | `components/editor/EditorContent.tsx` — add ShareButton to toolbar |
| Modify | `middleware.ts` — add `/share/*` to public routes |
