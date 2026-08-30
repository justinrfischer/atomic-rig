# Atomic Rig — API Reference

> All routes are in `RoboMill-app/app/api/`. Auth = Clerk (`auth()` from `@clerk/nextjs/server`).
> All mutating routes (`POST`, `PUT`, `PATCH`, `DELETE`) require authentication and return 401 if `userId` is null.

## Quick Index

- [Avatars](#avatars)
- [Bits & Catalog](#bits--catalog)
- [Bit Collections](#bit-collections)
- [Marketplace — Listings](#marketplace--listings)
- [Marketplace — Purchases & Reviews](#marketplace--purchases--reviews)
- [Marketplace — Creator](#marketplace--creator)
- [Marketplace — Admin](#marketplace--admin)
- [Image-to-3D Generation](#image-to-3d-generation)
- [AI Assistant](#ai-assistant)
- [Credits & Billing](#credits--billing)
- [Export & Sharing](#export--sharing)
- [Admin — General](#admin--general)
- [Webhooks](#webhooks)
- [Utility](#utility)

---

## Avatars

| Method | Route | Auth | DB Tables | Notes |
|--------|-------|------|-----------|-------|
| GET | `/api/avatars` | ✅ | `avatars` | List user's avatars |
| POST | `/api/avatars` | ✅ | `avatars` | Create new avatar; body: `{ name, data, thumbnail_url? }` |
| GET | `/api/avatars/[id]` | ✅ | `avatars` | Get single avatar |
| PATCH | `/api/avatars/[id]` | ✅ | `avatars` | Update avatar (name, data, thumbnail) |
| DELETE | `/api/avatars/[id]` | ✅ | `avatars` | Delete avatar |
| POST | `/api/avatars/[id]/clone` | ✅ | `avatars` | Duplicate avatar |
| GET | `/api/avatars/bones` | ✅ | — | Returns Mixamo bone list (static data) |
| GET | `/api/avatars/starter` | 🔓 public | `avatars` | Starter avatars (`is_starter=true`); used by onboarding seeding |
| POST | `/api/avatars/[id]/bits` | ✅ | `avatars` | Add bit instance to avatar |
| PATCH | `/api/avatars/[id]/bits/[instanceId]` | ✅ | `avatars` | Update bit instance |
| DELETE | `/api/avatars/[id]/bits/[instanceId]` | ✅ | `avatars` | Remove bit instance |
| PATCH | `/api/avatars/[id]/bits/[instanceId]/transform` | ✅ | `avatars` | Update transform only |
| PATCH | `/api/avatars/[id]/bits/[instanceId]/material` | ✅ | `avatars` | Update material only |
| PATCH | `/api/avatars/[id]/bits/[instanceId]/bone` | ✅ | `avatars` | Re-parent to different bone |
| POST | `/api/avatars/[id]/bits/[instanceId]/duplicate` | ✅ | `avatars` | Duplicate a bit instance |

**Note:** Individual bit sub-routes (`/bits/[instanceId]/*`) patch into the avatar's `data` JSONB blob — there is no separate `bits` table for placed bits.

---

## Bits & Catalog

| Method | Route | Auth | DB Tables | Notes |
|--------|-------|------|-----------|-------|
| GET | `/api/bits/catalog` | ✅ | `bit_library` | Full bit catalog |
| POST | `/api/user-bits` | ✅ | `bit_library` | List user's custom uploaded bits |
| POST | `/api/upload-bit` | ✅ | `bit_library`, Storage | Upload custom GLB bit |
| GET | `/api/bits/[bitId]` | ✅ | `bits` | Get single bit (owner or public bit) |
| PATCH | `/api/bits/[bitId]` | ✅ | `bits`, Storage | Update a bit's name/description/labels/model/thumbnail; owner only |
| DELETE | `/api/delete-bit/[bitId]` | ✅ | `bit_library`, Storage | Delete custom bit + file |
| POST | `/api/refresh-bit-url` | ✅ | `bit_library` | Refresh signed CDN URL |
| GET | `/api/bit-labels` | 🔓 public | `bit_label_registry` | Predefined + approved user label options, grouped by category |

---

## Bit Collections

| Method | Route | Auth | DB Tables | Notes |
|--------|-------|------|-----------|-------|
| GET | `/api/bit-collections` | ✅ | `bit_collections` | List user's collections |
| POST | `/api/bit-collections` | ✅ | `bit_collections` | Create collection; body: `BitCollectionSchema` |
| GET | `/api/bit-collections/[id]` | ✅ | `bit_collections` | Get single collection |
| PATCH | `/api/bit-collections/[id]` | ✅ | `bit_collections` | Update collection |
| DELETE | `/api/bit-collections/[id]` | ✅ | `bit_collections` | Delete collection |
| GET | `/api/bit-collections/catalog` | 🔓 public | `bit_collections` | Starter collections (`is_starter=true`); used by onboarding seeding |

---

## Marketplace — Listings

| Method | Route | Auth | DB Tables | Notes |
|--------|-------|------|-----------|-------|
| GET | `/api/marketplace/browse` | 🔓 public | `marketplace_items` | Browse active listings; supports `?category=&tags=&sort=` |
| GET | `/api/marketplace/search` | 🔓 public | `marketplace_items` | Full-text search |
| GET | `/api/marketplace/listings` | ✅ | `marketplace_items` | Creator's own listings |
| GET | `/api/marketplace/listings/[id]` | 🔓 public | `marketplace_items` | Single listing detail |
| POST | `/api/marketplace/listings` | ✅ | `marketplace_items` | Create listing (status starts as `pending`) |
| PATCH | `/api/marketplace/listings/[id]` | ✅ | `marketplace_items` | Update own listing (name, price, images) |
| POST | `/api/marketplace/listings/[id]/purchase` | ✅ | `marketplace_items`, Stripe | Creates Stripe PaymentIntent; returns `client_secret` |
| POST | `/api/marketplace/listings/[id]/download` | ✅ | `marketplace_purchases`, Storage | Returns signed download URL; verifies purchase |
| POST | `/api/marketplace/reports` | ✅ | `marketplace_reports` | Report a listing; body: `{ listingId, reason, details? }` |

---

## Marketplace — Purchases & Reviews

| Method | Route | Auth | DB Tables | Notes |
|--------|-------|------|-----------|-------|
| GET | `/api/marketplace/purchases` | ✅ | `marketplace_purchases` | Buyer's purchase history |
| GET | `/api/marketplace/purchases/[purchaseId]` | ✅ | `marketplace_purchases` | Single purchase |
| POST | `/api/marketplace/reviews` | ✅ | `reviews` (see migration) | Post review for purchased item |

---

## Marketplace — Creator

| Method | Route | Auth | DB Tables | Notes |
|--------|-------|------|-----------|-------|
| GET | `/api/marketplace/creator/status` | ✅ | — | Returns Stripe Connect onboarding status |
| POST | `/api/marketplace/creator/onboard` | ✅ | — | Starts Stripe Connect onboarding; returns redirect URL |
| GET | `/api/marketplace/creator/onboard/return` | ✅ | — | Stripe redirect callback after onboarding |
| GET | `/api/marketplace/creator/dashboard` | ✅ | `marketplace_items`, `marketplace_purchases` | Revenue, listing stats |
| GET | `/api/marketplace/creator/[userId]/profile` | 🔓 public | `marketplace_items` | Public creator profile page |

---

## Marketplace — Admin

All admin routes check `lib/adminAuth.ts` (hardcoded admin user ID list) and use service-role Supabase.

| Method | Route | Auth | DB Tables | Notes |
|--------|-------|------|-----------|-------|
| GET | `/api/admin/marketplace/listings` | 🔐 admin | `marketplace_items` | All listings (any status) |
| PATCH | `/api/admin/marketplace/listings/[id]` | 🔐 admin | `marketplace_items` | Approve / reject; body: `{ status, rejection_reason? }` |
| PATCH | `/api/admin/marketplace/reports/[id]/dismiss` | 🔐 admin | `marketplace_reports` | Dismiss a report |

---

## Image-to-3D Generation

| Method | Route | Auth | DB Tables | Notes |
|--------|-------|------|-----------|-------|
| POST | `/api/generate-3d` | ✅ | `user_credits`, `image_to_3d_jobs`, Storage | Deducts credits, enqueues Modal job; returns `{ jobId }` |
| GET | `/api/job-status/[jobId]` | ✅ | `image_to_3d_jobs` | Poll job status; returns `{ status, progress, outputUrl? }` |
| POST | `/api/generate-3d/save-bit` | ✅ | `bit_library`, Storage | Saves completed model as a bit |
| GET | `/api/generation-history` | ✅ | `image_to_3d_jobs` | User's past generation jobs |

**Credit costs:** `fast`=1, `balanced`=2, `high`=3. Deducted atomically via `deduct_credit()` RPC before enqueueing.

---

## AI Assistant

Both routes are gated to Pro-tier+ subscribers via `hasRequiredTier(sessionClaims, 'pro')` (403 if not met).

| Method | Route | Auth | DB Tables | Notes |
|--------|-------|------|-----------|-------|
| POST | `/api/assistant` | ✅ Pro+ | — | Generates avatar actions (add/remove bits, change materials) from a natural-language prompt |
| POST | `/api/assistant/critique` | ✅ Pro+ | — | Scores a viewport screenshot against the original build prompt; may return bulk-change actions |

---

## Credits & Billing

| Method | Route | Auth | DB Tables | Notes |
|--------|-------|------|-----------|-------|
| POST | `/api/user-credits` | ✅ | `user_credits` | Get current credit balance |
| POST | `/api/user-credits/free-trial` | ✅ | `user_credits` | Claim free trial credits (one-time) |
| POST | `/api/purchase-credits` | ✅ | Stripe, `credit_purchases` | Creates Stripe payment for credit pack |
| POST | `/api/subscribe` | ✅ | Stripe | Creates Stripe subscription |
| GET | `/api/subscription/status` | ✅ | Clerk metadata | Returns `{ tier, status }` from Clerk `publicMetadata` |
| POST | `/api/onboarding/claim` | ✅ | `user_credits`, `avatars`, `bit_collections` | Grants 5 trial credits + seeds starter content for a VIP invitee; idempotent (409 if already claimed) |

---

## Export & Sharing

| Method | Route | Auth | DB Tables | Notes |
|--------|-------|------|-----------|-------|
| POST | `/api/export-link` | ✅ | `avatar_shares`, Storage | Uploads GLB to Storage, returns shareable URL |
| POST | `/api/share` | ✅ | `avatar_shares`, Storage | Uploads a highlight video/image, returns a public share URL |
| GET | `/api/share/[id]` | 🔓 public | `avatar_shares` | Fetch share metadata for `/share/[id]` page |
| PATCH | `/api/share/[id]` | 🔓 public | `avatar_shares` | Atomically increments `view_count` only |
| POST | `/api/upload` | ✅ | Storage | General file upload |
| POST | `/api/one-time-download` | ✅ | Stripe, `one_time_downloads` | Creates a Stripe Checkout session for a one-time GLB download credit |
| PATCH | `/api/one-time-download` | ✅ | `one_time_downloads` | Consumes the oldest pending download credit for the user |
| GET | `/api/one-time-download` | ✅ | `one_time_downloads` | Lists the user's download credits (pending/consumed) |

---

## Admin — General

| Method | Route | Auth | DB Tables | Notes |
|--------|-------|------|-----------|-------|
| GET | `/api/admin/beta-signups` | 🔐 admin | `beta_signups` | List signups |
| POST | `/api/admin/beta-signups/resend-email` | 🔐 admin | `beta_signups` | Resend invite email |
| GET | `/api/admin/beta-signups/lookup-clerk` | 🔐 admin | — | Looks up a Clerk user ID by email; fills the Grant Tier UI when email lookup fails |
| POST | `/api/admin/beta-signups/send-migration-email` | 🔐 admin | `beta_signups` | Sends the beta migration outreach email to a set of signups |
| POST | `/api/admin/grant-beta-tier` | 🔐 admin | Clerk metadata | Sets `publicMetadata.tier = 'beta'` on a Clerk user by ID |
| GET | `/api/admin/feedback` | 🔐 admin | `feedback` | List feedback submissions |
| POST | `/api/admin/upload-thumbnail` | 🔐 admin | `bit_library`, Storage | Upload bit thumbnail |
| POST | `/api/update-catalog-thumbnails` | 🔐 admin | `bit_library`, Storage | Upload a thumbnail for a built-in catalog bit; body: multipart form with `bitId`, `thumbnail` |
| GET | `/api/admin/starter-bits` | 🔐 admin | `bits` | List the admin account's bits (source pool for starter bits) |
| PATCH | `/api/admin/starter-bits/[id]` | 🔐 admin | `bits` | Update a bit's starter/public flags, category, tags, display order |
| GET | `/api/admin/starter-avatars` | 🔐 admin | `avatars` | List the admin account's avatars (source pool for starter avatars) |
| PATCH | `/api/admin/starter-avatars/[id]` | 🔐 admin | `avatars` | Update an avatar's starter/public flags, description, display order |
| GET | `/api/admin/starter-collections` | 🔐 admin | `bit_collections` | List the admin account's bit collections (source pool for starter collections) |
| PATCH | `/api/admin/starter-collections/[id]` | 🔐 admin | `bit_collections` | Update a collection's starter/public flags, tags, display order |
| GET | `/api/admin/bit-labels` | 🔐 admin | `bit_label_registry` | List all user-submitted label registry entries |
| DELETE | `/api/admin/bit-labels` | 🔐 admin | `bit_label_registry` | Delete a label registry entry |
| PATCH | `/api/admin/bit-labels` | 🔐 admin | `bit_label_registry` | Approve/reject a label registry entry |
| POST | `/api/admin/email-tester` | 🔐 admin | — | Sends a test transactional email (any template) to the calling admin |
| GET | `/api/admin/sentry` | 🔐 admin | — | Returns Sentry issues/stats for a period; requires `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT` |
| POST | `/api/admin/set-tier` | ✅ (dev only) | Clerk metadata | Sets `publicMetadata.tier` without Stripe; 403 outside `NODE_ENV=development` |

---

## Webhooks

These routes skip auth middleware — they verify via signature instead.

| Method | Route | Verification | Tables Updated |
|--------|-------|-------------|----------------|
| POST | `/api/webhooks/stripe` | `stripe.webhooks.constructEvent()` | `marketplace_purchases`, `credit_purchases`, `user_credits`; updates Clerk `publicMetadata.tier` |
| POST | `/api/webhooks/clerk` | Clerk webhook signature | Supabase user sync (if applicable) |

---

## Utility

| Method | Route | Auth | Notes |
|--------|-------|------|-------|
| GET | `/api/me` | ✅ | Returns `{ userId, email, tier }` from Clerk session |
| POST | `/api/beta-signups` | 🔓 public | Add email to waitlist |
| POST | `/api/feedback` | 🔓 public | Submit feedback (auth optional) |
| GET | `/api/storage-usage` | ✅ | Returns user's Storage usage vs. limit |

---

## Auth Patterns

```typescript
// Standard API route auth check
import { auth } from '@clerk/nextjs/server'

export async function POST(req: Request) {
  const { userId } = await auth()
  if (!userId) return new Response('Unauthorized', { status: 401 })
  // ...
}

// Admin check
import { requireAdmin } from '@/lib/adminAuth'
const adminCheck = await requireAdmin()
if (!adminCheck.ok) return adminCheck.response
```

```typescript
// Supabase with service role (bypasses RLS) — always scope to user
import { getSupabaseAdmin } from '@/lib/supabase'
const supabase = getSupabaseAdmin()
const { data } = await supabase
  .from('avatars')
  .select('*')
  .eq('user_id', userId)  // ← always required when using admin client
```
