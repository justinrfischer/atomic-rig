# RoboMill Marketplace - MVP Plan

**Version:** 1.0 (Simplified)  
**Date:** January 25, 2026  
**Target:** 3-4 weeks to launch

---

## Core Philosophy: Start Simple, Scale Smart

**MVP Goal:** Enable creators to sell bits, collections, and avatars with minimal complexity.

**Explicitly OUT of MVP:**
- ❌ Reselling/secondary market
- ❌ Limited edition numbering
- ❌ NFT-style collectibles
- ❌ Complex licensing tiers
- ❌ Reviews and ratings (v1.1)
- ❌ Featured/curated collections (manual at first)

**Database designed to support future:**
- ✅ Can add resale fields later
- ✅ Can add edition tracking later
- ✅ Can add licensing complexity later

---

## 1. Ownership Model (SIMPLIFIED)

### When you buy something, you get:

**Buying a Bit ($3-10):**
- ✅ Unlimited use in your own avatars
- ✅ Can use in commercial projects if you have premium subscription
- ✅ Cannot resell or redistribute
- ✅ Lifetime access (no expiration)

**Buying a Collection ($8-25):**
- ✅ All bits in the collection (individually usable)
- ✅ Pre-built avatar(s) as examples
- ✅ Same rights as buying bits individually, but cheaper

**Buying an Avatar ($10-50):**
- ✅ Complete avatar JSON + all bits used in it
- ✅ **Downloadable export files** (.glb, .fbx) for use in other platforms (Roblox, VRChat, Unity, etc.)
- ✅ Can modify/remix the avatar in RoboMill
- ✅ Can use in commercial projects (with premium subscription)
- ✅ Cannot extract and resell individual bits separately

**Key Rule:** Bits = license to use in your creations. Avatars = full export files you own. This enables cross-platform value while preventing marketplace abuse.

---

## 2. Anti-Extraction Measures

### The Problem
Someone buys an avatar for $20, uses Blender to extract the 10 bits from the exported .glb, then re-uploads them as "their" bits.

### MVP Solution (Deterrent, not Prevention)

**Technical Measures:**
1. **Watermarking** - Embed creator ID in geometry vertices (invisible but detectable)
2. **Mesh fingerprinting** - Hash of vertex positions stored with each bit
3. **Duplicate detection** - Check uploaded bits against existing marketplace items
4. **Visual similarity** - Use thumbnail comparison to flag suspiciously similar bits

**Policy Measures:**
1. **Terms of Service** - Clear clause against re-uploading purchased assets
2. **Creator reporting** - Easy way for creators to flag copyright violations
3. **Account penalties** - Strike system (warning → suspension → ban)
4. **DMCA process** - Standard takedown request handling

**Acceptance:**
- Some extraction will happen - it's inevitable with digital goods
- Focus on making honest path (buying) easier than dishonest path (extracting)
- Most users won't go through the effort

```typescript
// lib/bitProtection.ts
export interface MeshFingerprint {
  vertexHash: string      // SHA-256 of sorted vertex positions
  polyCount: number
  boundingBoxHash: string
  uploadTimestamp: number
}

// On upload, check against existing fingerprints
export async function detectDuplicate(uploadedBit: GLTFModel): Promise<{
  isDuplicate: boolean
  matchingBitId?: string
  similarity: number
}> {
  const fingerprint = generateMeshFingerprint(uploadedBit)
  
  // Query database for similar fingerprints
  const matches = await supabase
    .from('bit_fingerprints')
    .select('*')
    .gte('similarity_score', 0.95) // 95% similar = likely duplicate
  
  // Return match if found
  return matches.length > 0 
    ? { isDuplicate: true, matchingBitId: matches[0].bit_id, similarity: 0.98 }
    : { isDuplicate: false, similarity: 0 }
}
```

---

## 3. Simplified Database Schema

### Core Tables (5 total)

#### `marketplace_items`
Single table for all item types (bits, collections, avatars)

```sql
CREATE TABLE marketplace_items (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  
  -- Item Details
  item_type TEXT NOT NULL, -- 'bit', 'collection', 'avatar'
  creator_id TEXT NOT NULL,
  
  -- Core Info
  title TEXT NOT NULL,
  description TEXT,
  price_usd DECIMAL(10, 2) NOT NULL,
  
  -- Assets
  preview_images TEXT[], -- Thumbnails/screenshots
  model_urls JSONB, -- { bit: "url", collection: ["url1", "url2"], avatar: "url" }
  
  -- Content
  bit_id UUID, -- If item_type = 'bit', references bits.id
  bit_ids UUID[], -- If item_type = 'collection', array of bits
  avatar_id UUID, -- If item_type = 'avatar', references avatars.id
  
  -- Metadata
  tags TEXT[],
  category TEXT,
  
  -- Status
  status TEXT DEFAULT 'pending', -- 'pending', 'active', 'rejected', 'delisted'
  rejection_reason TEXT,
  
  -- Stats
  view_count INTEGER DEFAULT 0,
  purchase_count INTEGER DEFAULT 0,
  total_revenue DECIMAL(10, 2) DEFAULT 0,
  
  -- Timestamps
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  approved_at TIMESTAMPTZ,
  
  -- Commission (can vary per item in future)
  platform_commission_rate DECIMAL(5, 2) DEFAULT 30.00,
  
  -- Future-proofing fields (unused in MVP, ready for v2)
  is_limited_edition BOOLEAN DEFAULT FALSE,
  edition_size INTEGER,
  editions_sold INTEGER DEFAULT 0,
  resale_allowed BOOLEAN DEFAULT FALSE,
  
  CONSTRAINT check_item_type CHECK (item_type IN ('bit', 'collection', 'avatar')),
  CONSTRAINT check_status CHECK (status IN ('pending', 'active', 'rejected', 'delisted'))
);

CREATE INDEX idx_items_creator ON marketplace_items(creator_id);
CREATE INDEX idx_items_status ON marketplace_items(status);
CREATE INDEX idx_items_type ON marketplace_items(item_type);
CREATE INDEX idx_items_category ON marketplace_items(category);
```

#### `marketplace_purchases`
Track who bought what

```sql
CREATE TABLE marketplace_purchases (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  
  item_id UUID NOT NULL REFERENCES marketplace_items(id),
  buyer_id TEXT NOT NULL,
  creator_id TEXT NOT NULL, -- Denormalized for easier queries
  
  -- Financial
  price_paid DECIMAL(10, 2) NOT NULL,
  platform_fee DECIMAL(10, 2) NOT NULL,
  creator_payout DECIMAL(10, 2) NOT NULL,
  
  -- Payment
  stripe_payment_intent_id TEXT UNIQUE,
  payment_status TEXT DEFAULT 'pending',
  
  -- Access
  download_url TEXT, -- Signed URL for downloads
  download_count INTEGER DEFAULT 0,
  
  -- Timestamps
  purchased_at TIMESTAMPTZ DEFAULT NOW(),
  
  -- Future fields
  edition_number INTEGER, -- For when we add limited editions
  is_resale BOOLEAN DEFAULT FALSE,
  
  CONSTRAINT check_payment_status CHECK (payment_status IN ('pending', 'completed', 'failed', 'refunded'))
);

CREATE INDEX idx_purchases_buyer ON marketplace_purchases(buyer_id);
CREATE INDEX idx_purchases_creator ON marketplace_purchases(creator_id);
CREATE INDEX idx_purchases_item ON marketplace_purchases(item_id);

-- Prevent duplicate purchases (can't buy same item twice)
CREATE UNIQUE INDEX idx_unique_purchase ON marketplace_purchases(buyer_id, item_id) 
  WHERE payment_status = 'completed';
```

#### `creator_accounts`
Creator profile and payment info

```sql
CREATE TABLE creator_accounts (
  user_id TEXT PRIMARY KEY,
  
  -- Profile
  display_name TEXT NOT NULL,
  bio TEXT,
  avatar_url TEXT,
  
  -- Status
  is_verified BOOLEAN DEFAULT FALSE,
  
  -- Stripe
  stripe_account_id TEXT,
  stripe_onboarding_complete BOOLEAN DEFAULT FALSE,
  
  -- Stats (cached, updated on purchase)
  total_sales INTEGER DEFAULT 0,
  total_revenue DECIMAL(10, 2) DEFAULT 0,
  pending_payout DECIMAL(10, 2) DEFAULT 0,
  
  -- Settings
  commission_rate DECIMAL(5, 2) DEFAULT 30.00, -- Can override default
  
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
```

#### `bit_fingerprints`
Anti-duplicate detection

```sql
CREATE TABLE bit_fingerprints (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  
  bit_id UUID NOT NULL, -- References bits.id or marketplace_items.bit_id
  creator_id TEXT NOT NULL,
  
  -- Fingerprint data
  vertex_hash TEXT NOT NULL,
  poly_count INTEGER NOT NULL,
  bounding_box_hash TEXT NOT NULL,
  
  -- Metadata
  created_at TIMESTAMPTZ DEFAULT NOW(),
  
  UNIQUE(vertex_hash, poly_count)
);

CREATE INDEX idx_fingerprints_hash ON bit_fingerprints(vertex_hash);
```

#### `purchase_access`
Track what a user has access to (denormalized for performance)

```sql
CREATE TABLE purchase_access (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  
  user_id TEXT NOT NULL,
  item_type TEXT NOT NULL, -- 'bit', 'avatar'
  item_id UUID NOT NULL, -- The actual bit_id or avatar_id they can use
  
  -- Source
  purchase_id UUID NOT NULL REFERENCES marketplace_purchases(id),
  purchased_from_item_id UUID NOT NULL REFERENCES marketplace_items(id),
  
  -- Timestamps
  granted_at TIMESTAMPTZ DEFAULT NOW(),
  
  UNIQUE(user_id, item_id, item_type)
);

CREATE INDEX idx_access_user ON purchase_access(user_id);
CREATE INDEX idx_access_item ON purchase_access(item_type, item_id);
```

### Why This Schema Works

**Simplicity:**
- Only 5 tables (vs 7+ in complex plan)
- Clear separation of concerns
- Easy to understand and query

**Future-proof:**
- `is_limited_edition`, `edition_size`, `editions_sold` fields exist but unused
- `is_resale` flag in purchases ready for v2
- Can add `marketplace_resale_listings` table later without migrations

**Performance:**
- Denormalized access table for fast "does user own this?" checks
- Cached stats in creator_accounts
- Proper indexes on foreign keys

---

## 4. MVP User Flows

### Flow 1: Creator Lists a Bit

```
1. Creator uploads bit (existing upload flow)
2. Click "List on Marketplace" in My Bits page
3. Fill form:
   - Title (pre-filled from bit name)
   - Description
   - Price ($3-100 range)
   - Category (dropdown)
   - Tags (autocomplete)
   - Preview images (optional, auto-generate if skipped)
4. Submit → Status: "Pending Approval"
5. Admin approves → Status: "Active"
6. Bit appears in marketplace browse
```

### Flow 2: User Buys a Bit

```
1. Browse marketplace → Click bit
2. View detail page (3D preview, images, description)
3. Click "Buy for $5"
4. Stripe checkout modal
5. Payment succeeds → Purchase record created
6. Bit automatically appears in user's BitLibrary
7. User can now use bit in avatars
8. Download link available in "My Purchases"
```

### Flow 3: Creator Lists a Collection

```
1. Navigate to "Create Collection"
2. Select 5-10 bits from their uploaded bits
3. Optionally add a pre-built avatar using those bits
4. Set bundle price (system shows sum of individual prices for reference)
5. Add title, description, preview images
6. Submit → Pending approval → Active
```

### Flow 4: User Buys a Collection

```
1. Buy collection for $15
2. All bits in collection added to user's library
3. Pre-built avatar added to user's saved avatars
4. Can use bits individually in new avatars
```

### Flow 5: Creator Lists an Avatar

```
1. Create avatar in editor
2. Click "Sell This Avatar"
3. Choose listing type:
   - "Avatar Only" (buyer gets the avatar JSON + bits if not already owned)
   - "Remixable" (buyer can edit/modify)
4. Set price
5. Add marketing images (turntable, hero shots)
6. Submit → Approval → Active
```

---

## 5. API Routes (Minimal)

```
/api/marketplace/
  ├── items/
  │   ├── route.ts              GET all items, POST create listing
  │   ├── [id]/route.ts         GET details, PATCH update, DELETE delist
  │   └── [id]/purchase/route.ts POST purchase
  │
  ├── purchases/
  │   ├── route.ts              GET user's purchases
  │   └── [id]/download/route.ts GET signed download URL
  │
  ├── creator/
  │   ├── onboard/route.ts      POST Stripe Connect onboarding
  │   ├── dashboard/route.ts    GET sales stats
  │   └── payouts/route.ts      GET payout history
  │
  └── admin/
      └── approve/[id]/route.ts POST approve/reject listing
```

### Key Endpoints

#### Create Listing
```typescript
POST /api/marketplace/items

{
  "itemType": "bit",
  "itemId": "uuid-of-bit",
  "title": "Mechanical Arm v2",
  "description": "High-quality robotic arm with...",
  "price": 5.00,
  "category": "arms",
  "tags": ["robot", "mechanical", "articulated"]
}

Response:
{
  "listingId": "uuid",
  "status": "pending",
  "message": "Listing submitted for approval"
}
```

#### Purchase Item
```typescript
POST /api/marketplace/items/{id}/purchase

{
  "paymentMethodId": "pm_xxx" // Stripe payment method
}

Response:
{
  "purchaseId": "uuid",
  "items": [
    { "type": "bit", "id": "uuid", "name": "Mechanical Arm v2" }
  ],
  "receipt": {
    "subtotal": 5.00,
    "platformFee": 1.50,
    "total": 5.00
  },
  "downloadUrl": "https://..."
}
```

#### Check Access
```typescript
GET /api/marketplace/access/check?itemType=bit&itemId=uuid

Response:
{
  "hasAccess": true,
  "purchaseDate": "2026-01-15T10:30:00Z",
  "source": "Purchased 'Robot Starter Pack' collection"
}
```

---

## 6. Payment Flow (Simplified)

### Stripe Setup
- **Payment Intents API** - For buyer payments
- **Stripe Connect** - For creator payouts
- **Express accounts** - Easier onboarding for creators

### Purchase Flow

```typescript
// app/api/marketplace/items/[id]/purchase/route.ts

export async function POST(req: Request) {
  const { itemId, paymentMethodId } = await req.json()
  const userId = await getCurrentUserId()
  
  // 1. Get item details
  const item = await getMarketplaceItem(itemId)
  
  // 2. Check if already purchased
  const existingPurchase = await checkExistingPurchase(userId, itemId)
  if (existingPurchase) {
    return { error: "You already own this item" }
  }
  
  // 3. Create Stripe payment intent
  const platformFee = (item.price_usd * item.platform_commission_rate) / 100
  const creatorPayout = item.price_usd - platformFee
  
  const paymentIntent = await stripe.paymentIntents.create({
    amount: Math.round(item.price_usd * 100),
    currency: 'usd',
    payment_method: paymentMethodId,
    confirm: true,
    metadata: {
      itemId,
      buyerId: userId,
      creatorId: item.creator_id
    }
  })
  
  // 4. Create purchase record
  const purchase = await createPurchase({
    itemId,
    buyerId: userId,
    creatorId: item.creator_id,
    pricePaid: item.price_usd,
    platformFee,
    creatorPayout,
    stripePaymentIntentId: paymentIntent.id,
    paymentStatus: 'completed'
  })
  
  // 5. Grant access to bits/avatar
  await grantAccess(userId, item)
  
  // 6. Update stats
  await updateItemStats(itemId, { purchaseCount: +1, totalRevenue: +item.price_usd })
  await updateCreatorStats(item.creator_id, { totalSales: +1, pendingPayout: +creatorPayout })
  
  // 7. Return success
  return { 
    success: true, 
    purchaseId: purchase.id,
    downloadUrl: await generateDownloadUrl(purchase.id)
  }
}
```

### Payout Flow (Monthly)

```typescript
// lib/payouts.ts - Run as cron job on 1st of month

export async function processMonthlyPayouts() {
  const creators = await getCreatorsWithPendingPayouts(minAmount: 25) // $25 minimum
  
  for (const creator of creators) {
    try {
      // Transfer to creator's Stripe account
      const transfer = await stripe.transfers.create({
        amount: Math.round(creator.pending_payout * 100),
        currency: 'usd',
        destination: creator.stripe_account_id,
        description: `Marketplace payout for ${getCurrentMonth()}`
      })
      
      // Update creator account
      await supabase
        .from('creator_accounts')
        .update({ 
          pending_payout: 0,
          total_revenue: creator.total_revenue + creator.pending_payout
        })
        .eq('user_id', creator.user_id)
      
      // Send email notification
      await sendPayoutEmail(creator)
      
    } catch (error) {
      console.error(`Payout failed for ${creator.user_id}:`, error)
      // Log to admin dashboard
    }
  }
}
```

---

## 7. Frontend Components (MVP)

### New Pages

```
/marketplace                     - Browse all items
/marketplace/[id]                - Item detail page
/marketplace/purchases           - User's purchased items
/marketplace/sell                - Create new listing (creators only)
/creator/dashboard               - Creator stats and listings
/creator/onboard                 - Stripe Connect setup
```

### Core Components

#### `<MarketplaceGrid>`
```tsx
// Display grid of items with filtering
- Category tabs
- Search bar
- Price filter
- Sort dropdown (newest, price, popular)
- Item cards with thumbnail, title, price, creator
```

#### `<ItemDetailView>`
```tsx
// Full item page
- 3D preview viewer (reuse bit preview)
- Image carousel
- Title, description, price
- Creator card (avatar, name, sales count)
- "Buy Now" button
- "Try in Editor" button (loads in demo mode)
- Items included (for collections)
```

#### `<PurchaseModal>`
```tsx
// Stripe checkout
- Item summary
- Price breakdown (item price, platform fee shown/hidden)
- Stripe card element
- "Complete Purchase" button
- Terms checkbox
```

#### `<CreateListingForm>`
```tsx
// Form to create marketplace listing
- Item type selector (bit/collection/avatar)
- Item picker (from user's uploads)
- Title and description
- Price input with validation ($3-$100 range)
- Category and tags
- Image uploader
- Preview before submit
```

#### `<CreatorDashboard>`
```tsx
// Stats overview
- Total revenue (pending + paid)
- Sales this month
- Active listings count
- Chart of sales over time
- Quick actions: Create listing, View payouts
- Table of recent sales
```

---

## 8. Approval Workflow (Lightweight)

### Auto-Approval Criteria (Skip Manual Review)

Items are **automatically approved** if:
- Creator has 5+ successful sales with no issues
- Item price < $10
- No flags from duplicate detection
- Creator account verified

Items need **manual review** if:
- New creator (first listing)
- Price > $10
- Flagged as potential duplicate
- Contains inappropriate content (AI moderation)

### Review Process

```tsx
// /admin/approve/page.tsx

- Queue of pending items (sorted by submit time)
- Each item shows:
  - 3D preview
  - Title, description, price
  - Creator info
  - Duplicate detection results (if flagged)
- Actions: Approve, Reject (with reason), Request Changes
- Target: Review within 24 hours
```

**Staffing:** Initially you (platform owner) do reviews. At scale, hire 1-2 moderators.

---

## 9. Access Control & Downloads

### Granting Access

When someone buys:

**A Bit:**
```typescript
await supabase.from('purchase_access').insert({
  user_id: buyerId,
  item_type: 'bit',
  item_id: bitId,
  purchase_id: purchaseId,
  purchased_from_item_id: itemId
})
```

**A Collection:**
```typescript
// Grant access to each bit in the collection
for (const bitId of collection.bit_ids) {
  await supabase.from('purchase_access').insert({
    user_id: buyerId,
    item_type: 'bit',
    item_id: bitId,
    purchase_id: purchaseId,
    purchased_from_item_id: itemId
  })
}

// Also grant avatar if included
if (collection.avatar_id) {
  await supabase.from('purchase_access').insert({
    user_id: buyerId,
    item_type: 'avatar',
    item_id: collection.avatar_id,
    purchase_id: purchaseId,
    purchased_from_item_id: itemId
  })
}
```

### Checking Access

```typescript
// lib/marketplace/access.ts

export async function hasAccessToBit(userId: string, bitId: string): Promise<boolean> {
  const { data } = await supabase
    .from('purchase_access')
    .select('id')
    .eq('user_id', userId)
    .eq('item_type', 'bit')
    .eq('item_id', bitId)
    .single()
  
  return !!data
}
```

### Downloads

Generate signed URLs valid for 1 hour:

```typescript
export async function generateDownloadUrl(purchaseId: string): Promise<string> {
  const purchase = await getPurchase(purchaseId)
  const item = await getMarketplaceItem(purchase.item_id)
  
  // Generate signed URL from Supabase Storage
  const { data } = await supabase.storage
    .from('marketplace-assets')
    .createSignedUrl(item.model_urls.primary, 3600) // 1 hour
  
  return data.signedUrl
}
```

---

## 10. BitLibrary Integration

### Displaying Marketplace Bits

When user opens BitLibrary, show:
1. **Free platform bits** (default catalog)
2. **User's uploaded bits** (their custom uploads)
3. **Purchased marketplace bits** (bits they bought)

```typescript
// lib/bitCatalog.ts

export async function getAllBitsForUser(userId: string): Promise<BitDefinition[]> {
  // 1. Built-in bits
  const builtInBits = Object.values(BitCatalog)
  
  // 2. User uploads
  const userBits = await loadUserBitsClient(userId)
  
  // 3. Purchased bits
  const purchasedBits = await loadPurchasedBits(userId)
  
  return [...builtInBits, ...userBits, ...purchasedBits]
}

async function loadPurchasedBits(userId: string): Promise<BitDefinition[]> {
  const { data } = await supabase
    .from('purchase_access')
    .select(`
      item_id,
      bits!inner(*)
    `)
    .eq('user_id', userId)
    .eq('item_type', 'bit')
  
  return data.map(row => ({
    id: row.bits.id,
    name: row.bits.name,
    modelPath: row.bits.model_path,
    category: row.bits.category,
    isPurchased: true, // Flag to show "Purchased" badge
    thumbnailPath: row.bits.thumbnail_path
  }))
}
```

### Visual Indicators

```tsx
// components/editor/BitLibrary.tsx

<BitCard bit={bit}>
  {bit.isPurchased && (
    <Badge className="bg-green-500">Purchased</Badge>
  )}
  {!bit.isPurchased && bit.isMarketplace && (
    <Badge className="bg-blue-500">${bit.price}</Badge>
  )}
</BitCard>
```

---

## 11. Implementation Roadmap

### Week 1: Foundation
**Days 1-2:** Database setup
- [ ] Create 5 new tables
- [ ] Add RLS policies
- [ ] Create indexes
- [ ] Test migrations

**Days 3-5:** Basic API
- [ ] POST create listing endpoint
- [ ] GET marketplace items endpoint
- [ ] GET item detail endpoint
- [ ] Basic Stripe integration (test mode)

### Week 2: Purchase Flow
**Days 6-8:** Stripe integration
- [ ] Payment intent creation
- [ ] Purchase processing
- [ ] Access granting logic
- [ ] Webhook handling

**Days 9-10:** Access system
- [ ] Purchase access table logic
- [ ] BitLibrary integration (show purchased bits)
- [ ] Download URL generation

### Week 3: Creator Experience
**Days 11-13:** Listing creation
- [ ] Create listing form UI
- [ ] Image upload for listings
- [ ] Preview before submit
- [ ] "List on Marketplace" button in My Bits page

**Days 14-15:** Creator dashboard
- [ ] Stats display (sales, revenue)
- [ ] Stripe Connect onboarding flow
- [ ] Manage listings page

### Week 4: Marketplace UI & Polish
**Days 16-18:** Browse experience
- [ ] Marketplace grid page (mobile-responsive)
- [ ] Item detail page with 3D preview
- [ ] Purchase modal
- [ ] My Purchases page
- [ ] Mobile-optimized browsing (important for discovery)

**Days 19-20:** Admin & Launch Prep
- [ ] Simple admin approval queue
- [ ] Testing (purchase flow, payouts)
- [ ] Error handling polish
- [ ] Email notifications

**Days 21:** Buffer / Polish
- [ ] Final testing
- [ ] Documentation
- [ ] Launch!

**Total: 3 weeks (21 days)**

---

## 12. What's Deferred to v1.1+

### Phase 2 (v1.1) - Community
- Reviews and ratings system
- Search improvements (fuzzy search, filters)
- Featured/curated collections
- Creator verification badges
- Following creators

### Phase 3 (v1.2) - Analytics
- Detailed analytics for creators
- Conversion tracking
- A/B testing for listings
- Marketplace trends page

### Phase 4 (v2.0) - Advanced Features
- Limited edition numbering
- Resale marketplace
- Licensing tiers (personal vs commercial)
- Bundles and discounts
- Gift purchases

---

## 13. Migration Path to Complex Features

The database is **ready** for future features:

### Adding Limited Editions Later

```sql
-- Fields already exist, just start using them
UPDATE marketplace_items 
SET 
  is_limited_edition = TRUE,
  edition_size = 1000
WHERE id = 'some-item-id';

-- Purchases table already has edition_number field
-- Just need to add minting logic when purchasing
```

### Adding Resale Later

```sql
-- Create new table for resale listings
CREATE TABLE marketplace_resale_listings (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  original_purchase_id UUID REFERENCES marketplace_purchases(id),
  seller_id TEXT NOT NULL,
  resale_price DECIMAL(10, 2) NOT NULL,
  status TEXT DEFAULT 'active',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Purchases table already has is_resale flag
-- When processing resale purchase, set is_resale = TRUE
```

**No breaking changes needed** - just additive features.

---

## 14. Commission Rate Analysis

### Platform Comparison

**Digital Asset Marketplaces:**
- Unreal Marketplace: 12% platform, 88% creator
- Unity Asset Store: 30% platform, 70% creator
- Sketchfab Store: 30% platform, 70% creator
- TurboSquid: 40-60% platform, 40-60% creator (tiered)
- CGTrader: 30-40% platform, 60-70% creator

**General Marketplaces:**
- Etsy: 6.5% + $0.20 listing fee + payment processing
- Gumroad: 10% platform, 90% creator
- Patreon: 5-12% platform, 88-95% creator

### RoboMill Commission Options

#### Option A: 30% Platform Commission (Current Plan)
**Pros:**
- Standard for 3D asset marketplaces
- Competitive with Unity Asset Store
- Creators keep 70%
- Easier to attract initial creators

**Cons:**
- Lower platform revenue per sale
- Need higher volume to be profitable

**Example:** $10 bit sale
- Creator: $7.00
- Platform: $3.00
- Stripe fee: ~$0.60 (paid from platform cut)
- Net platform: $2.40

---

#### Option B: 50% Platform Commission
**Pros:**
- 2x platform revenue per sale
- Justifiable if platform provides high value:
  - Hosting & CDN
  - Payment processing
  - Customer support
  - Marketing/promotion
  - Quality approval
  - Duplicate detection

**Cons:**
- May deter creators (50% is high)
- Could lead to higher prices (creators price higher to compensate)
- Competitors offer better splits

**Example:** $10 bit sale
- Creator: $5.00
- Platform: $5.00
- Stripe fee: ~$0.60
- Net platform: $4.40

---

#### Option C: Tiered Commission (Recommended)
Reward high-performing creators with better rates:

**Standard Tier (New creators):**
- 30% platform, 70% creator
- First 10 sales or first $500 in revenue

**Premium Tier (Proven creators):**
- 25% platform, 75% creator
- After 10 sales OR $500 in revenue
- OR verified/invited creators

**Partner Tier (Top creators, invite-only):**
- 20% platform, 80% creator
- $5,000+ in total sales
- Consistently high ratings
- Featured placement included

**Benefits:**
- Attracts creators with competitive initial rate
- Incentivizes quality and volume
- Rewards loyalty
- Platform still gets 30% from new/small sellers
- Top sellers feel valued

---

#### Option D: Higher Commission with Value-Add
40% platform commission IF we provide:
- **Active marketing** (social media promotion, newsletter features)
- **SEO optimization** for creator stores
- **Premium support** (24hr response time)
- **Analytics dashboard** (detailed sales insights)
- **Creator grants** (pay top creators to create exclusive content)

**Value proposition:** "We take 40%, but we actively sell your work for you"

---

### Recommendation: Tiered Model (Option C)

**Start with 30% for MVP, clearly communicate path to 25% and 20%**

This:
- ✅ Competitive at launch (matches Unity)
- ✅ Shows commitment to creators (lower rates possible)
- ✅ Incentivizes quality and volume
- ✅ Keeps early platform revenue healthy
- ✅ Database already supports custom rates per creator

**Implementation:**
```sql
-- creator_accounts table already has:
commission_rate DECIMAL(5, 2) DEFAULT 30.00

-- Auto-upgrade creators when thresholds met
CREATE OR REPLACE FUNCTION check_creator_tier_upgrade()
RETURNS TRIGGER AS $$
BEGIN
  -- Upgrade to Premium (25%) after 10 sales or $500
  IF NEW.total_sales >= 10 OR NEW.total_revenue >= 500 THEN
    NEW.commission_rate = LEAST(NEW.commission_rate, 25.00);
  END IF;
  
  -- Upgrade to Partner (20%) after $5000 revenue
  IF NEW.total_revenue >= 5000 THEN
    NEW.commission_rate = LEAST(NEW.commission_rate, 20.00);
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER upgrade_creator_tier
  BEFORE UPDATE ON creator_accounts
  FOR EACH ROW
  EXECUTE FUNCTION check_creator_tier_upgrade();
```

---

## 15. Mobile Experience Strategy

### Why Mobile Matters for Marketplace

**User behavior patterns:**
- 📱 **Discovery happens on mobile** - People browse while commuting, on couch, in bed
- 💻 **Creation happens on desktop** - 3D editor needs keyboard, mouse, screen real estate
- 🛒 **Purchases happen on both** - But mobile browsing → mobile purchase is common

**Statistics from similar platforms:**
- Etsy: ~60% of traffic from mobile
- Creative Market: ~50% of traffic from mobile
- Unity Asset Store: ~40% of traffic from mobile

### Mobile MVP Strategy

#### Phase 1: Mobile-Responsive Marketplace (MVP)
**In scope for 3-week launch:**
- ✅ Responsive grid layout (works on phones)
- ✅ Touch-friendly cards and buttons
- ✅ Mobile-optimized images (smaller file sizes)
- ✅ Simplified 3D preview (can view, can't edit)
- ✅ Mobile payment works (Stripe is mobile-friendly)
- ✅ Browse, search, filter, purchase all work on mobile

**Out of scope:**
- ❌ Mobile app (native iOS/Android)
- ❌ 3D editor on mobile
- ❌ Creating avatars on mobile

#### Phase 2: Enhanced Mobile (Post-MVP)
- Advanced 3D viewer with better touch controls
- "Wishlist" feature for mobile browsers
- Push notifications (if/when we build native app)
- Instagram/TikTok sharing integration

### Mobile Implementation Notes

```tsx
// Responsive marketplace grid
<div className="
  grid 
  grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4
  gap-4 sm:gap-6
  p-4 sm:p-6
">
  {items.map(item => <MarketplaceCard item={item} />)}
</div>

// Touch-friendly cards
<button className="
  min-h-[44px] min-w-[44px]  // iOS touch target minimum
  active:scale-95 transition-transform  // Touch feedback
  px-6 py-3 text-lg  // Larger touch areas
">
  Buy Now
</button>

// Lazy load images for mobile performance
<Image
  src={item.thumbnail}
  loading="lazy"
  srcSet={`
    ${item.thumbnail_mobile} 400w,
    ${item.thumbnail_tablet} 800w,
    ${item.thumbnail_desktop} 1200w
  `}
  sizes="(max-width: 640px) 400px, (max-width: 1024px) 800px, 1200px"
/>
```

**Verdict: Mobile-responsive marketplace is ESSENTIAL for MVP. Don't build native app yet, but ensure web works great on mobile.**

---

## 16. Cost Estimates (MVP)

### Infrastructure (Same as current)
- Supabase: Free tier (500MB DB, 1GB storage) → $0/month
- Vercel: Free tier → $0/month
- Stripe: 2.9% + $0.30 per transaction
- Cloudflare CDN: Free tier → $0/month

### Additional Costs
- **Sentry monitoring:** $0 (5K errors/month free)
- **Email (Resend):** $0 (3K emails/month free)

**Total MVP Cost: $0/month + Stripe fees**

### Scaling (1000 transactions/month @ $10 avg)
- Revenue: $10,000
- Stripe fees (2.9% + $0.30): ~$590
- Platform commission (30%): $3,000
- Creator payouts: $6,410
- Infrastructure: ~$50/month (Supabase Pro, Vercel Pro)
- **Net platform profit: $2,360/month**

At 5000 transactions/month → ~$12K/month profit

---

## 15. Risk Mitigation

### Technical Risks

**Risk:** Payment succeeds but access not granted
**Mitigation:** 
- Idempotent access granting (can run multiple times safely)
- Webhook replay/retry logic
- Manual admin tool to grant access

**Risk:** Storage costs explode with many creators
**Mitigation:**
- 50MB file size limit per item
- 5 images max per listing
- Automatic thumbnail compression
- Move to Cloudflare R2 if Supabase storage exceeds free tier

### Business Risks

**Risk:** No one lists items
**Mitigation:**
- Seed marketplace with 20-30 high-quality items yourself
- Invite 5-10 trusted creators for beta
- Offer first 100 creators featured placement

**Risk:** Low purchase conversion
**Mitigation:**
- "Try in Editor" demo mode
- Clear preview images and 3D viewer
- First-time buyer discount ($5 off first purchase)

### Abuse Risks

**Risk:** Re-uploaded purchased content
**Mitigation:**
- Mesh fingerprinting (basic version in MVP)
- Easy creator reporting
- Terms of service enforcement

**Risk:** Low-quality spam listings
**Mitigation:**
- Manual approval for first listing
- Auto-approve after 3 successful sales
- Price minimums ($3 floor)

---

## Success Criteria (3 months post-launch)

**Minimum Viable Success:**
- [ ] 10+ active creators
- [ ] 50+ marketplace items listed
- [ ] $1,000+ in transactions
- [ ] 5+ purchases per week
- [ ] No critical bugs/payment failures

**Stretch Goals:**
- [ ] 25+ active creators
- [ ] 100+ marketplace items
- [ ] $3,000+ in transactions
- [ ] 20+ purchases per week
- [ ] 4.5+ creator satisfaction rating

---

## Next Steps

1. **Review this simplified plan** - Does it match your vision?
2. **Approve database schema** - 5 tables vs 7+ in complex plan
3. **Stripe setup** - Create Connect application
4. **Week 1 kickoff** - Start with database migrations

**Questions:**
- Price ranges: $3-10 for bits, $8-25 for collections, $10-50 for avatars - sound right?
- Commission: 30% for platform - too high/low?
- Payout minimum: $25/month - reasonable?
- Auto-approval threshold: 5 successful sales - too many/few?

---

**This MVP is launchable in 3 weeks, generates revenue from day 1, and keeps all doors open for advanced features later.**
