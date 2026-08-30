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

## Known gap: `bits` was never captured as a migration

The `bits` table — the primary table for uploaded and generated 3D assets, used in 29
places across the app — **was created directly in the Supabase dashboard.** Every other
migration here that touches it only `ALTER`s it, so this directory never contained the
DDL that brings it into existence.

`supabase_bits_base_migration.sql` reconstructs it. **That file is reverse-engineered and
carries a warning block saying so.** Its column *names* are trustworthy — they come from
the tracked `ALTER` statements, the insert payload in `app/api/upload-bit/route.ts`, and
the select list in `app/api/bits/catalog/route.ts`. Its *types, defaults, indexes and RLS
policies* are inferred and have not been diffed against production. The file includes the
`information_schema` and `pg_policies` queries to do that diff.

Until someone runs that comparison, treat it as a documented reconstruction rather than
as the schema. It is committed anyway because a marked-as-unverified starting point is
more useful than a table that exists only in a dashboard nobody else can see.

`supabase_schema.sql` creates `bit_library`, an earlier design that `bits` superseded. It
is retained because it records the original schema, but no application code queries it —
`.from('bit_library')` appears nowhere.

## Order

Within a group, files are independent of each other. Groups depend on those above them.

### 1. Foundation

| File | What it does |
|---|---|
| `supabase_schema.sql` | Core schema: `avatars`, `collections`, `bit_library`. Creates the base tables everything else builds on. |
| `supabase_bits_base_migration.sql` | `bits` — the primary asset table. **Reverse-engineered; see the gap note above and the warning block in the file.** |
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
