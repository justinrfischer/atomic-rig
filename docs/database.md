# Atomic Rig — Database Reference

> Consolidated view of all Supabase tables. The source of truth is the SQL migration files in `RoboMill-app/` — this is a readable summary.

## Migration Run Order

Run these in sequence in the Supabase SQL Editor if setting up from scratch:

```
1. supabase_schema.sql                     — core tables (avatars, collections; bit_library is legacy/unused, see below)
2. supabase_marketplace_migration.sql      — marketplace_items, marketplace_purchases, creator_accounts, bit_fingerprints, purchase_access
3. supabase_marketplace_columns.sql        — additional marketplace columns
4. supabase_marketplace_extras.sql         — pricing tiers, promo logic, listing_reviews
5. supabase_marketplace_reports.sql        — marketplace_reports
6. supabase_bit_collections_migration.sql  — bit_collections
7. supabase_avatar_shares_migration.sql    — avatar_shares
8. supabase_image_to_3d_migration.sql      — user_credits, image_to_3d_jobs, credit_purchases
9. supabase_tiered_credits_migration.sql   — updates deduct_credit() for tiered amounts
10. supabase_storage_setup.sql             — Storage bucket policies
11. supabase_beta_signups_migration.sql    — beta_signups
12. supabase_feedback_migration.sql        — feedback
13. supabase_starter_bits_migration.sql    — adds is_starter/display_order to bits (default bits for new users)
14. supabase_bit_labels_migration.sql      — adds labels JSONB to bits, bit_label_registry
15. supabase_one_time_downloads_migration.sql — one_time_downloads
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

### `bits`
Catalog of all 3D bits (first-party and user-uploaded models). Used by 29+ call sites across `app/` and `lib/`; this is the live table. `bit_library` (defined in `supabase_schema.sql`) is legacy DDL only — `.from('bit_library')` appears nowhere in the codebase, and its base `CREATE TABLE` for `bits` predates the tracked SQL migrations (only `ALTER TABLE bits ...` statements are tracked).

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID PK | |
| `user_id` | TEXT | Clerk user ID (uploader), nullable for first-party bits |
| `name` | TEXT | |
| `description` | TEXT | nullable |
| `category` | TEXT | `'heads'`, `'torsos'`, `'arms'`, `'legs'`, etc. |
| `tags` | TEXT[] | GIN-indexed |
| `labels` | JSONB | default `'{}'`, GIN-indexed — added by `supabase_bit_labels_migration.sql` |
| `preferred_joint_types` | TEXT[] | anatomy/attachment hints |
| `bounding_box` | JSONB | |
| `vertex_count` | INTEGER | |
| `model_path` | TEXT | Supabase Storage path (not a bare URL) |
| `thumbnail_path` | TEXT | nullable |
| `default_material` | TEXT | e.g. `'plastic'` |
| `source` | TEXT | default `'upload'` — added by `supabase_image_to_3d_migration.sql` |
| `generation_job_id` | UUID FK | → `image_to_3d_jobs.id`, nullable |
| `search_vector` | tsvector | full-text search, added by `supabase_ai_assistant_migration.sql` |
| `is_starter` | BOOLEAN | default false — added by `supabase_starter_bits_migration.sql` |
| `display_order` | INTEGER | default 0 |
| `is_public` | BOOLEAN | |
| `is_approved` | BOOLEAN | |
| `upload_date` | TIMESTAMPTZ | |
| `created_at` | TIMESTAMPTZ | |

**RLS:** Anyone can read active/approved bits. Write requires admin (service role) or owning user.
**Also see:** `lib/bitCatalog.ts` — client-side catalog may diverge from DB; this table is the authoritative source.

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
| `item_id` | UUID FK | → `marketplace_items.id` ON DELETE RESTRICT |
| `buyer_id` | TEXT | Clerk user ID |
| `creator_id` | TEXT | denormalized from the listing |
| `price_paid` | DECIMAL(10,2) | |
| `platform_fee` | DECIMAL(10,2) | |
| `creator_payout` | DECIMAL(10,2) | `price_paid = platform_fee + creator_payout` (CHECK) |
| `stripe_payment_intent_id` | TEXT | unique |
| `payment_status` | TEXT | `'pending'` \| `'completed'` \| `'failed'` \| `'refunded'` |
| `download_url` | TEXT | temporary signed URL |
| `download_count` | INTEGER | default 0 |
| `last_download_at` | TIMESTAMPTZ | nullable |
| `purchased_at` | TIMESTAMPTZ | |
| `edition_number` | INTEGER | nullable, reserved for v2 |
| `is_resale` | BOOLEAN | default false, reserved for v2 |

**Unique index:** `(buyer_id, item_id)` where `payment_status = 'completed'` — can't buy the same item twice.
**RLS:** Buyers read own purchases.
**API routes:** `GET /api/marketplace/purchases`, `GET /api/marketplace/purchases/[id]`
**Source:** `supabase_marketplace_migration.sql:91-95` (see also `lib/ownershipChecker.ts:59`, `app/api/webhooks/stripe/route.ts:115-118`).

---

### `creator_accounts`
Creator profiles and Stripe Connect state (~20 uses).

| Column | Type | Notes |
|--------|------|-------|
| `user_id` | TEXT PK | Clerk user ID |
| `display_name` | TEXT | |
| `bio` | TEXT | nullable |
| `avatar_url` | TEXT | nullable |
| `is_verified` | BOOLEAN | default false |
| `creator_tier` | TEXT | `'standard'` \| `'premium'` \| `'partner'` |
| `stripe_account_id` | TEXT | unique, Stripe Connect account |
| `stripe_onboarding_complete` | BOOLEAN | |
| `stripe_details_submitted` | BOOLEAN | |
| `stripe_charges_enabled` | BOOLEAN | |
| `stripe_payouts_enabled` | BOOLEAN | |
| `payout_enabled` | BOOLEAN | added by `supabase_marketplace_extras.sql` |
| `total_sales` | INTEGER | cached, updated by trigger |
| `total_revenue` | DECIMAL(10,2) | cached |
| `pending_payout` | DECIMAL(10,2) | cached |
| `lifetime_payout` | DECIMAL(10,2) | cached |
| `commission_rate` | DECIMAL(5,2) | default 30.00, auto-lowered by tier-upgrade trigger |
| `auto_approve` | BOOLEAN | enabled after 5 sales |
| `created_at` / `updated_at` / `last_payout_at` | TIMESTAMPTZ | |

**RLS:** Creator reads/writes own; admin via service role.
**Source:** `supabase_marketplace_migration.sql:142`.

---

### `bit_fingerprints`
Anti-duplicate detection for uploaded bits.

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID PK | |
| `bit_id` | UUID | references `bits.id` or `marketplace_items.bit_id` (not a DB FK) |
| `creator_id` | TEXT | |
| `vertex_hash` | TEXT | unique with `poly_count` |
| `poly_count` | INTEGER | |
| `bounding_box_hash` | TEXT | |
| `created_at` | TIMESTAMPTZ | |

**Source:** `supabase_marketplace_migration.sql:233`.

---

### `purchase_access`
Denormalized table for fast "does this user own this item" checks.

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID PK | |
| `user_id` | TEXT | Clerk user ID |
| `item_type` | TEXT | `'bit'` \| `'avatar'` |
| `item_id` | UUID | the bit/avatar id they can access |
| `purchase_id` | UUID FK | → `marketplace_purchases.id` ON DELETE CASCADE |
| `purchased_from_item_id` | UUID FK | → `marketplace_items.id` ON DELETE RESTRICT |
| `granted_at` | TIMESTAMPTZ | |

**Unique constraint:** `(user_id, item_id, item_type)`.
**Source:** `supabase_marketplace_migration.sql:261`.

---

### `listing_reviews`
Buyer reviews of purchased marketplace listings.

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID PK | |
| `listing_id` | UUID FK | → `marketplace_items.id` ON DELETE CASCADE |
| `purchase_id` | UUID FK | → `marketplace_purchases.id` ON DELETE CASCADE, unique |
| `reviewer_id` | TEXT | Clerk user ID |
| `rating` | INTEGER | 1–5 |
| `review_text` | TEXT | nullable |
| `is_verified_purchase` | BOOLEAN | default false |
| `moderation_status` | TEXT | `'approved'` \| `'pending'` \| `'rejected'` |
| `moderation_reason` | TEXT | nullable |
| `created_at` / `updated_at` | TIMESTAMPTZ | |

**Unique constraint:** `(purchase_id)` — one review per purchase.
**Source:** `supabase_marketplace_extras.sql:29`.

---

### `one_time_downloads`
$5 per-download purchases for non-subscribers.

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID PK | |
| `user_id` | TEXT | |
| `avatar_id` | UUID FK | → `avatars.id` ON DELETE SET NULL |
| `stripe_session_id` | TEXT | unique |
| `status` | TEXT | `'pending'` \| `'consumed'` |
| `purchased_at` | TIMESTAMPTZ | |
| `consumed_at` | TIMESTAMPTZ | nullable |

**RLS:** Users read own download records.
**Source:** `supabase_one_time_downloads_migration.sql:12`.

---

### `bit_label_registry`
One row per `(category, value)` label pair used by the bit-label system.

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID PK | |
| `category` | TEXT | unique with `value` |
| `value` | TEXT | |
| `is_predefined` | BOOLEAN | default false |
| `is_approved` | BOOLEAN | default true |
| `use_count` | INTEGER | default 0 |
| `created_by` | TEXT | nullable |
| `created_at` | TIMESTAMPTZ | |

**Source:** `supabase_bit_labels_migration.sql:16`.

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
  └── avatar_shares       (avatar_id → avatars.id, nullable)
  └── one_time_downloads  (avatar_id → avatars.id, SET NULL)

marketplace_items
  └── marketplace_purchases (item_id → marketplace_items.id, RESTRICT)
  └── marketplace_reports   (listing_id → marketplace_items.id, CASCADE delete)
  └── listing_reviews       (listing_id → marketplace_items.id, CASCADE delete)
  └── purchase_access       (purchased_from_item_id → marketplace_items.id, RESTRICT)

marketplace_purchases
  └── purchase_access  (purchase_id → marketplace_purchases.id, CASCADE delete)
  └── listing_reviews  (purchase_id → marketplace_purchases.id, CASCADE delete, unique)

bits
  └── image_to_3d_jobs (generation_job_id → image_to_3d_jobs.id, nullable)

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
