# Database Migrations

SQL migrations for the Atomic Rig Supabase project, applied by hand through the
Supabase dashboard's SQL editor. There is no migration runner — these are ordered by
convention rather than by tooling, which is what this file exists to make explicit.

Most are idempotent (`CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`), so
re-running one is generally safe. The exceptions are the seed and storage scripts noted
below.

See [`docs/database.md`](../../../docs/database.md) for the consolidated schema and
[`docs/diagrams/data-model.svg`](../../../docs/diagrams/data-model.svg) for the table
relationships.

## Known gap: `bits` has no migration

The `bits` table — the primary table for uploaded and generated 3D assets, used in 29
places across the app — **was created directly in the Supabase dashboard and never
captured as a migration.** Four migrations below `ALTER` it, so applying this directory
top-to-bottom against an empty project will fail on the first of those.

`supabase_schema.sql` creates `bit_library`, an earlier design that `bits` superseded.
It is retained because it documents the original schema, but no application code queries
it any more.

Reproducing the database from scratch therefore requires creating `bits` first. Writing
that migration is the obvious next piece of work here.

## Order

Within a group, files are independent of each other. Groups depend on those above them.

### 1. Foundation

| File | What it does |
|---|---|
| `supabase_schema.sql` | Core schema: `avatars`, `collections`, `bit_library`. Creates the base tables everything else builds on. |
| `supabase_storage_setup.sql` | Storage buckets and their access policies. Not idempotent — check existing buckets before re-running. |

### 2. Core features

| File | What it does |
|---|---|
| `supabase_bit_collections_migration.sql` | `bit_collections` — user-curated groups of bits. |
| `supabase_avatar_shares_migration.sql` | `avatar_shares` — public share links. References `avatars`. |
| `supabase_feedback_migration.sql` | `feedback` — in-app feedback submissions. |
| `supabase_beta_signups_migration.sql` | `beta_signups` — beta access requests. |

### 3. Marketplace

Apply in this order; the later three extend tables the first one creates.

| File | What it does |
|---|---|
| `supabase_marketplace_migration.sql` | The main event: `marketplace_items`, `marketplace_purchases`, `creator_accounts`, `purchase_access`, `bit_fingerprints`. |
| `supabase_marketplace_columns.sql` | Adds platform stats and source tracking to `marketplace_items` and `marketplace_purchases`. |
| `supabase_marketplace_extras.sql` | `listing_reviews`, plus a `terms_accepted` flag on `creator_accounts`. |
| `supabase_marketplace_reports.sql` | `marketplace_reports` — buyer-reported listings. |
| `supabase_one_time_downloads_migration.sql` | `one_time_downloads` — single-use download grants. References `avatars`. |

### 4. Image-to-3D and credits

| File | What it does |
|---|---|
| `supabase_image_to_3d_migration.sql` | `image_to_3d_jobs`, `user_credits`, `credit_purchases` for the TRELLIS.2 generation pipeline. Also alters `bits`. |
| `supabase_tiered_credits_migration.sql` | Subscription-tier credit allowances. |

### 5. AI assistant

| File | What it does |
|---|---|
| `supabase_ai_assistant_migration.sql` | Assistant support columns on `bits`. |
| `supabase_ai_assistant_v2_migration.sql` | Second-pass assistant changes. Apply after v1. |

### 6. Labels

| File | What it does |
|---|---|
| `supabase_bit_labels_migration.sql` | `bit_label_registry`, plus label columns on `bits`. |
| `supabase_bit_labels_seed.sql` | Seeds the predefined labels. **Data, not schema — re-running duplicates rows.** |

### 7. Starter content

These flag existing rows as part of the public starter set. Apply last; each depends on
the table it flags.

| File | What it does |
|---|---|
| `supabase_starter_bits_migration.sql` | `is_starter` / `display_order` on `bits`. |
| `supabase_starter_avatars_migration.sql` | The same on `avatars`. |
| `supabase_starter_collections_migration.sql` | The same on `bit_collections`. |

## Conventions

- **Row Level Security** is enabled on user-owned tables, with policies scoped to the
  Clerk user ID. Server routes use the service-role key and therefore bypass RLS, so they
  scope queries explicitly instead — see the auth rules in `CLAUDE.md`.
- **User IDs are `TEXT`, not `UUID`** — they are Clerk identifiers (`user_2abc...`), not
  Postgres UUIDs.
- **Money is `DECIMAL(10,2)`**, never a floating-point type.
- Every file opens with a header comment stating its purpose and date.
