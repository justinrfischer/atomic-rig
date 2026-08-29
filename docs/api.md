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
| DELETE | `/api/delete-bit/[bitId]` | ✅ | `bit_library`, Storage | Delete custom bit + file |
| POST | `/api/refresh-bit-url` | ✅ | `bit_library` | Refresh signed CDN URL |

---

## Bit Collections

| Method | Route | Auth | DB Tables | Notes |
|--------|-------|------|-----------|-------|
| GET | `/api/bit-collections` | ✅ | `bit_collections` | List user's collections |
| POST | `/api/bit-collections` | ✅ | `bit_collections` | Create collection; body: `BitCollectionSchema` |
| GET | `/api/bit-collections/[id]` | ✅ | `bit_collections` | Get single collection |
| PATCH | `/api/bit-collections/[id]` | ✅ | `bit_collections` | Update collection |
| DELETE | `/api/bit-collections/[id]` | ✅ | `bit_collections` | Delete collection |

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
| POST | `/api/marketplace/listings/[id]/report` | ✅ | `marketplace_reports` | Report listing |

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
| POST | `/api/admin/marketplace/reports/[id]/dismiss` | 🔐 admin | `marketplace_reports` | Dismiss a report |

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

## Credits & Billing

| Method | Route | Auth | DB Tables | Notes |
|--------|-------|------|-----------|-------|
| POST | `/api/user-credits` | ✅ | `user_credits` | Get current credit balance |
| POST | `/api/user-credits/free-trial` | ✅ | `user_credits` | Claim free trial credits (one-time) |
| POST | `/api/purchase-credits` | ✅ | Stripe, `credit_purchases` | Creates Stripe payment for credit pack |
| POST | `/api/subscribe` | ✅ | Stripe | Creates Stripe subscription |
| GET | `/api/subscription/status` | ✅ | Clerk metadata | Returns `{ tier, status }` from Clerk `publicMetadata` |

---

## Export & Sharing

| Method | Route | Auth | DB Tables | Notes |
|--------|-------|------|-----------|-------|
| POST | `/api/export-link` | ✅ | `avatar_shares`, Storage | Uploads GLB to Storage, returns shareable URL |
| GET | `/api/share/[id]` | 🔓 public | `avatar_shares` | Fetch share metadata for `/share/[id]` page |
| POST | `/api/upload` | ✅ | Storage | General file upload |

---

## Admin — General

| Method | Route | Auth | DB Tables | Notes |
|--------|-------|------|-----------|-------|
| GET | `/api/admin/beta-signups` | 🔐 admin | `beta_signups` | List signups |
| POST | `/api/admin/beta-signups/resend-email` | 🔐 admin | `beta_signups` | Resend invite email |
| GET | `/api/admin/feedback` | 🔐 admin | `feedback` | List feedback submissions |
| POST | `/api/admin/upload-thumbnail` | 🔐 admin | `bit_library`, Storage | Upload bit thumbnail |
| POST | `/api/admin/update-catalog-thumbnails` | 🔐 admin | `bit_library` | Bulk update thumbnail URLs |
| GET/POST | `/api/admin/starter-bits` | 🔐 admin | `starter_bits` | Manage default bits for new users |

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
| GET | `/api/sentry-test` | 🔓 public | Triggers test Sentry error |
| GET | `/api/test-db` | 🔓 public | Supabase connection health check |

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
