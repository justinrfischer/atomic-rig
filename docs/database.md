# Atomic Rig — Database Reference

> Consolidated view of all Supabase tables. The source of truth is the SQL migration files in `RoboMill-app/` — this is a readable summary.

## Migration Run Order

Run these in sequence in the Supabase SQL Editor if setting up from scratch:

```
1. supabase_schema.sql                     — core tables (avatars, bit_library, collections)
2. supabase_marketplace_migration.sql      — marketplace_items, marketplace_purchases, reviews
3. supabase_marketplace_columns.sql        — additional marketplace columns
4. supabase_marketplace_extras.sql         — pricing tiers, promo logic
5. supabase_marketplace_reports.sql        — marketplace_reports
6. supabase_bit_collections_migration.sql  — bit_collections
7. supabase_avatar_shares_migration.sql    — avatar_shares
8. supabase_image_to_3d_migration.sql      — user_credits, image_to_3d_jobs, credit_purchases
9. supabase_tiered_credits_migration.sql   — updates deduct_credit() for tiered amounts
10. supabase_storage_setup.sql             — Storage bucket policies
11. supabase_beta_signups_migration.sql    — beta_signups
12. supabase_feedback_migration.sql        — feedback
13. supabase_starter_bits_migration.sql    — starter_bits (default bits for new users)
```

---

## Table Reference

### `avatars`
User-created avatar configurations.

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID PK | |
| `user_id` | TEXT | Clerk user ID |
| `name` | TEXT | |
| `description` | TEXT | nullable |
| `data` | JSONB | Full `Avatar` schema — `{ version, bits: BitInstance[], metadata }` |
| `thumbnail_url` | TEXT | nullable |
| `is_public` | BOOLEAN | default false |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | auto-updated by trigger |

**RLS:** Users read own + public. Write own only.
**API routes:** `GET/POST /api/avatars`, `GET/PATCH /api/avatars/[id]`

---

### `bit_library`
Catalog of all 3D bits (first-party models). Admin-managed.

| Column | Type | Notes |
|--------|------|-------|
| `id` | TEXT PK | slug, e.g. `'robot-head-01'` |
| `name` | TEXT | |
| `category` | TEXT | `'heads'`, `'torsos'`, `'arms'`, `'legs'`, etc. |
| `description` | TEXT | nullable |
| `tags` | TEXT[] | GIN-indexed |
| `model_url` | TEXT | `.glb` URL |
| `thumbnail_url` | TEXT | nullable |
| `attachment_points` | TEXT[] | e.g. `['top', 'bottom']` |
| `is_active` | BOOLEAN | default true |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

**RLS:** Anyone can read active bits. Write requires admin (service role).
**Also see:** `lib/bitCatalog.ts` — client-side catalog may diverge from DB; this is the authoritative source.

---

### `bit_collections`
User-saved groups of bits spanning multiple bones (e.g. "Mech Hand" with 15 finger bits).

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID PK | |
| `user_id` | TEXT | Clerk user ID |
| `name` | TEXT | unique per user |
| `description` | TEXT | default `''` |
| `data` | JSONB | Full `BitCollectionSchema` — includes version, bits, rootBone |
| `thumbnail_url` | TEXT | nullable |
| `root_bone` | TEXT | topmost bone, for filtering |
| `tags` | TEXT[] | GIN-indexed |
| `bit_count` | INTEGER | denormalized for fast listing |
| `is_public` | BOOLEAN | default false (sharing not yet live) |
| `is_approved` | BOOLEAN | default true (moderation not yet live) |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

**Unique constraint:** `(user_id, name)` — name conflicts surface in the UI as a merge/overwrite dialog.
**RLS:** Users read/write own only.
**API routes:** `/api/bit-collections`, `/api/bit-collections/[id]`

---

### `marketplace_items`
All marketplace listings (bits, collections, avatars).

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID PK | |
| `item_type` | TEXT | `'bit'` \| `'collection'` \| `'avatar'` |
| `creator_id` | TEXT | Clerk user ID |
| `title` | TEXT | |
| `description` | TEXT | nullable |
| `price_usd` | DECIMAL(10,2) | >= 0 |
| `preview_images` | TEXT[] | array of image URLs |
| `model_urls` | JSONB | `{ bit: url }` or `{ collection: [url1, url2] }` |
| `bit_id` | UUID | if `item_type = 'bit'` |
| `bit_ids` | UUID[] | if `item_type = 'collection'` |
| `avatar_id` | UUID | if `item_type = 'avatar'` |
| `tags` | TEXT[] | |
| `category` | TEXT | body region |
| `status` | TEXT | `'pending'` → `'active'` \| `'rejected'` \| `'delisted'` |
| `rejection_reason` | TEXT | nullable |
| `view_count` | INTEGER | cached |
| `purchase_count` | INTEGER | cached |
| `total_revenue` | DECIMAL(10,2) | cached |
| `platform_commission_rate` | DECIMAL(5,2) | default 30.00 |
| `approved_at` | TIMESTAMPTZ | nullable |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

**Listing lifecycle:** `pending` → `active` (admin approves) or `rejected` or `delisted`
**RLS:** Anyone reads `active`. Creator reads/writes own. Admin via service role.
**API routes:** `/api/marketplace/listings/*`, `/api/admin/marketplace/listings/*`

---

### `marketplace_purchases`
Purchase records. Created by Stripe webhook after payment confirmation.

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID PK | |
| `listing_id` | UUID FK | → `marketplace_items.id` |
| `buyer_id` | TEXT | Clerk user ID |
| `amount_paid_usd` | DECIMAL(10,2) | |
| `stripe_payment_intent_id` | TEXT | |
| `created_at` | TIMESTAMPTZ | |

**RLS:** Buyers read own purchases.
**API routes:** `GET /api/marketplace/purchases`, `GET /api/marketplace/purchases/[id]`

---

### `marketplace_reports`
Buyer-reported listings for admin review.

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID PK | |
| `listing_id` | UUID FK | → `marketplace_items.id` ON DELETE CASCADE |
| `reporter_id` | TEXT | Clerk user ID |
| `reason` | TEXT | `'spam'` \| `'copyright'` \| `'inappropriate'` \| `'other'` |
| `details` | TEXT | nullable |
| `status` | TEXT | `'pending'` \| `'reviewed'` \| `'dismissed'` |
| `reviewed_by` | TEXT | admin Clerk user ID |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

**Unique constraint:** `(reporter_id, listing_id)` — one report per user per listing.
**API routes:** `POST /api/marketplace/listings/[id]/report`, `POST /api/admin/marketplace/reports/[id]/dismiss`

---

### `user_credits`
Credit balance for image-to-3D generation. One row per user.

| Column | Type | Notes |
|--------|------|-------|
| `user_id` | TEXT PK | Clerk user ID |
| `remaining` | INTEGER | cannot go below 0 (CHECK constraint) |
| `total_purchased` | INTEGER | |
| `free_trial_used` | BOOLEAN | default false |
| `last_purchase_at` | TIMESTAMPTZ | nullable |
| `created_at` | TIMESTAMPTZ | |

**Credit costs:** `fast` = 1, `balanced` = 2, `high` = 3
**Atomic deduction:** Supabase RPC `deduct_credit(user_id, amount)` — prevents race conditions
**API routes:** `POST /api/user-credits`, `POST /api/user-credits/free-trial`, `POST /api/purchase-credits`

---

### `image_to_3d_jobs`
Generation job queue for Modal.com GPU inference.

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID PK | |
| `user_id` | TEXT | Clerk user ID |
| `image_path` | TEXT | Supabase Storage path of input image |
| `status` | TEXT | `'pending'` \| `'processing'` \| `'completed'` \| `'failed'` |
| `progress` | INTEGER | 0–100 |
| `quality` | TEXT | `'fast'` \| `'balanced'` \| `'high'` |
| `model_name` | TEXT | nullable |
| `output_model_path` | TEXT | Supabase Storage path of output GLB |
| `thumbnail_path` | TEXT | nullable |
| `model_stats` | JSONB | polygon count, file size, etc. |
| `error_message` | TEXT | nullable |
| `retry_count` | INTEGER | default 0 |
| `created_at` | TIMESTAMPTZ | |
| `completed_at` | TIMESTAMPTZ | nullable |

**RLS:** Users read own jobs only.
**API routes:** `POST /api/generate-3d`, `GET /api/job-status/[jobId]`, `POST /api/generate-3d/save-bit`

---

### `credit_purchases`
Stripe purchase records for credit top-ups.

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID PK | |
| `user_id` | TEXT | Clerk user ID |
| `amount_credits` | INTEGER | credits added |
| `amount_usd` | DECIMAL(10,2) | |
| `stripe_payment_intent_id` | TEXT | |
| `created_at` | TIMESTAMPTZ | |

---

### `avatar_shares`
Shareable avatar clips and screenshots (the `/share/[id]` page).

| Column | Type | Notes |
|--------|------|-------|
| `id` | TEXT PK | nanoid-style, ~12 chars |
| `user_id` | TEXT | Clerk user ID |
| `avatar_id` | UUID FK | → `avatars.id` ON DELETE SET NULL (optional) |
| `format` | TEXT | `'webm'` \| `'png'` |
| `media_url` | TEXT | Supabase Storage public URL |
| `thumbnail_url` | TEXT | first-frame PNG for webm |
| `caption` | TEXT | nullable |
| `published` | BOOLEAN | default true |
| `view_count` | INTEGER | default 0 |
| `created_at` | TIMESTAMPTZ | |

**RLS:** Anyone reads published shares. Owner reads/writes/deletes own.

---

### `beta_signups`
Email capture for waitlist.

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID PK | |
| `email` | TEXT | unique |
| `name` | TEXT | nullable |
| `created_at` | TIMESTAMPTZ | |

**API routes:** `POST /api/beta-signups`, `GET /api/admin/beta-signups`

---

### `feedback`
User-submitted feedback from the editor widget.

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID PK | |
| `user_id` | TEXT | Clerk user ID, nullable (unauthenticated allowed) |
| `message` | TEXT | |
| `page` | TEXT | current route |
| `created_at` | TIMESTAMPTZ | |

**API routes:** `POST /api/feedback`, `GET /api/admin/feedback`

---

### `starter_bits`
Default bits assigned to new users on first login.

> See `supabase_starter_bits_migration.sql` for full schema.

---

## Supabase Storage Buckets

| Bucket | Contents | Access |
|--------|----------|--------|
| `bits` | First-party GLB models | Public read |
| `user-bits` | User-uploaded custom bits | Owner read, signed URLs for others |
| `avatars` | Exported avatar GLBs | Owner read, signed URLs for share links |
| `marketplace` | Listing preview images, purchased models | Public preview images; signed URLs for purchased models |
| `generated-models` | Image-to-3D output GLBs | Owner read |
| `thumbnails` | Auto-generated previews | Public read |

---

## Supabase Functions (RPCs)

| Function | Purpose |
|----------|---------|
| `deduct_credit(user_id, amount)` | Atomic credit deduction — returns `{ success, remaining }` |
| `refund_credit(user_id, job_id, amount)` | Refund on failed generation job |
| `update_updated_at_column()` | Trigger function used across all tables |

---

## Table Relationships

```
avatars
  └── avatar_shares (avatar_id → avatars.id, nullable)

marketplace_items
  └── marketplace_purchases (listing_id → marketplace_items.id)
  └── marketplace_reports   (listing_id → marketplace_items.id, CASCADE delete)

image_to_3d_jobs
  └── credit_purchases  (linked via stripe_payment_intent_id, not FK)
  └── user_credits      (user_id, updated by RPC)
```

---

## Auth Pattern

All tables use `user_id TEXT` (Clerk user ID, the JWT `sub` claim). RLS policies extract it via:
```sql
current_setting('request.jwt.claims', true)::json->>'sub'
-- or older form:
auth.jwt() ->> 'sub'
```

Server-side code uses `getSupabaseAdmin()` (service role, bypasses RLS) — always scope with `.eq('user_id', userId)` when querying user-owned data.
