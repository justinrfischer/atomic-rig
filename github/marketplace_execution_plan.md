# RoboMill Marketplace - Complete Execution Plan

**Version:** 1.0  
**Date:** January 25, 2026  
**Status:** Planning Phase

---

## Executive Summary

This document outlines the complete execution plan for building a full-featured marketplace where creators can sell bits, collections, and complete avatars with support for limited edition runs and secondary market reselling. The plan extends the existing PRD specifications (sections 4.3, 5.0, 5.2) with new NFT-style features.

**Key Features:**
- Individual bit sales, collections, and complete avatar sales
- Limited edition runs (e.g., "52 of 1000" minted)
- Secondary marketplace for reselling purchased items
- Creator royalties on resales
- Marketplace discovery, ratings, and curation

---

## Table of Contents

1. [Current State Analysis](#1-current-state-analysis)
2. [Database Schema Design](#2-database-schema-design)
3. [API Architecture](#3-api-architecture)
4. [Frontend Components](#4-frontend-components)
5. [Payment & Payout System](#5-payment--payout-system)
6. [Limited Edition System](#6-limited-edition-system)
7. [Secondary Market & Reselling](#7-secondary-market--reselling)
8. [Creator Portal](#8-creator-portal)
9. [Discovery & Search](#9-discovery--search)
10. [Admin Tools](#10-admin-tools)
11. [Implementation Roadmap](#11-implementation-roadmap)
12. [Testing Strategy](#12-testing-strategy)

---

## 1. Current State Analysis

### What We Have

**Database Tables:**
- `bits` - User-uploaded custom bits with metadata
- `avatars` - User-created avatars (combinations of bits)
- `bit_library` - Platform-provided bits catalog
- `collections` - User collections of avatars

**Features Implemented:**
- ✅ User bit upload system with validation
- ✅ Thumbnail generation
- ✅ Model analysis (poly count, bounding box)
- ✅ Category and tag system
- ✅ User authentication (Clerk)
- ✅ Storage system (Supabase Storage)
- ✅ Basic RLS (Row Level Security) policies

**What's Missing for Marketplace:**
- ❌ Pricing and payment system
- ❌ Creator seller accounts
- ❌ Marketplace listings management
- ❌ Purchase/ownership tracking
- ❌ Limited edition minting
- ❌ Secondary market reselling
- ❌ Review and rating system
- ❌ Revenue split and payout system
- ❌ Featured/curated collections
- ❌ Search and discovery UI

---

## 2. Database Schema Design

### 2.1 New Tables Required

#### `marketplace_listings`
Tracks items for sale (bits, collections, avatars)

```sql
CREATE TABLE marketplace_listings (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  
  -- Item Information
  item_type TEXT NOT NULL, -- 'bit', 'collection', 'avatar'
  item_id UUID NOT NULL, -- References bits.id, collections.id, or avatars.id
  
  -- Creator/Seller
  creator_id TEXT NOT NULL, -- Original creator (receives royalties)
  seller_id TEXT NOT NULL, -- Current seller (creator or reseller)
  
  -- Pricing
  price_usd DECIMAL(10, 2) NOT NULL,
  currency TEXT DEFAULT 'USD',
  
  -- Limited Edition Info
  is_limited_edition BOOLEAN DEFAULT FALSE,
  edition_size INTEGER, -- Total number that can be minted (NULL = unlimited)
  editions_minted INTEGER DEFAULT 0, -- How many have been sold
  
  -- Listing Status
  status TEXT NOT NULL DEFAULT 'active', -- 'active', 'sold_out', 'delisted', 'pending_approval'
  is_featured BOOLEAN DEFAULT FALSE,
  featured_until TIMESTAMPTZ,
  
  -- Metadata
  title TEXT NOT NULL,
  description TEXT,
  preview_images TEXT[], -- Array of image URLs
  tags TEXT[],
  
  -- Sales Stats
  total_sales INTEGER DEFAULT 0,
  total_revenue DECIMAL(10, 2) DEFAULT 0,
  average_rating DECIMAL(3, 2), -- 0.00 to 5.00
  review_count INTEGER DEFAULT 0,
  
  -- Timestamps
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  approved_at TIMESTAMPTZ,
  
  -- Commission
  platform_commission_rate DECIMAL(5, 2) DEFAULT 30.00, -- Percentage (30% = 30.00)
  creator_royalty_rate DECIMAL(5, 2) DEFAULT 10.00, -- For resales (10% = 10.00)
  
  CONSTRAINT check_item_type CHECK (item_type IN ('bit', 'collection', 'avatar')),
  CONSTRAINT check_status CHECK (status IN ('active', 'sold_out', 'delisted', 'pending_approval', 'rejected')),
  CONSTRAINT check_edition_size CHECK (edition_size IS NULL OR edition_size > 0),
  CONSTRAINT check_editions_minted CHECK (editions_minted >= 0 AND (edition_size IS NULL OR editions_minted <= edition_size))
);

CREATE INDEX idx_marketplace_listings_status ON marketplace_listings(status);
CREATE INDEX idx_marketplace_listings_creator ON marketplace_listings(creator_id);
CREATE INDEX idx_marketplace_listings_item ON marketplace_listings(item_type, item_id);
CREATE INDEX idx_marketplace_listings_featured ON marketplace_listings(is_featured, featured_until);
```

#### `marketplace_purchases`
Tracks ownership and purchase history

```sql
CREATE TABLE marketplace_purchases (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  
  -- Purchase Details
  listing_id UUID NOT NULL REFERENCES marketplace_listings(id),
  buyer_id TEXT NOT NULL,
  seller_id TEXT NOT NULL,
  
  -- Limited Edition Info
  edition_number INTEGER, -- e.g., 52 (as in "52 of 1000")
  is_resale BOOLEAN DEFAULT FALSE,
  
  -- Financial
  price_paid DECIMAL(10, 2) NOT NULL,
  platform_fee DECIMAL(10, 2) NOT NULL,
  creator_royalty DECIMAL(10, 2) DEFAULT 0, -- Only for resales
  seller_payout DECIMAL(10, 2) NOT NULL,
  
  -- Payment Processing
  stripe_payment_intent_id TEXT,
  payment_status TEXT DEFAULT 'pending', -- 'pending', 'completed', 'failed', 'refunded'
  
  -- Resale Rights
  can_resell BOOLEAN DEFAULT TRUE,
  resale_price_usd DECIMAL(10, 2), -- NULL if not listed for resale
  is_listed_for_resale BOOLEAN DEFAULT FALSE,
  
  -- Timestamps
  purchased_at TIMESTAMPTZ DEFAULT NOW(),
  
  CONSTRAINT check_payment_status CHECK (payment_status IN ('pending', 'completed', 'failed', 'refunded'))
);

CREATE INDEX idx_purchases_buyer ON marketplace_purchases(buyer_id);
CREATE INDEX idx_purchases_seller ON marketplace_purchases(seller_id);
CREATE INDEX idx_purchases_listing ON marketplace_purchases(listing_id);
CREATE INDEX idx_purchases_resale ON marketplace_purchases(is_listed_for_resale) WHERE is_listed_for_resale = TRUE;
```

#### `marketplace_reviews`
User reviews and ratings

```sql
CREATE TABLE marketplace_reviews (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  
  listing_id UUID NOT NULL REFERENCES marketplace_listings(id),
  purchase_id UUID NOT NULL REFERENCES marketplace_purchases(id),
  reviewer_id TEXT NOT NULL,
  
  rating INTEGER NOT NULL, -- 1-5 stars
  review_text TEXT,
  pros TEXT,
  cons TEXT,
  
  -- Verification
  is_verified_purchase BOOLEAN DEFAULT TRUE,
  
  -- Moderation
  is_flagged BOOLEAN DEFAULT FALSE,
  moderation_status TEXT DEFAULT 'approved', -- 'pending', 'approved', 'rejected'
  
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  
  CONSTRAINT check_rating CHECK (rating >= 1 AND rating <= 5),
  CONSTRAINT check_moderation_status CHECK (moderation_status IN ('pending', 'approved', 'rejected')),
  UNIQUE(purchase_id) -- One review per purchase
);

CREATE INDEX idx_reviews_listing ON marketplace_reviews(listing_id);
CREATE INDEX idx_reviews_rating ON marketplace_reviews(rating);
```

#### `marketplace_collections`
Bundles of bits sold together

```sql
CREATE TABLE marketplace_collections (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  
  creator_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  
  -- Items in collection
  bit_ids UUID[] NOT NULL, -- Array of bits.id
  avatar_id UUID, -- Optional: Pre-built avatar showcase
  
  -- Visuals
  thumbnail_url TEXT,
  preview_images TEXT[],
  
  -- Pricing
  individual_price DECIMAL(10, 2), -- Sum of individual bit prices
  bundle_price DECIMAL(10, 2) NOT NULL, -- Discounted bundle price
  discount_percentage DECIMAL(5, 2), -- Auto-calculated
  
  -- Stats
  total_items INTEGER NOT NULL,
  
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_collections_creator ON marketplace_collections(creator_id);
```

#### `creator_profiles`
Extended creator information and stats

```sql
CREATE TABLE creator_profiles (
  user_id TEXT PRIMARY KEY, -- Clerk user ID
  
  -- Profile Info
  display_name TEXT NOT NULL,
  bio TEXT,
  avatar_url TEXT,
  banner_url TEXT,
  
  -- Social Links
  website_url TEXT,
  twitter_handle TEXT,
  discord_handle TEXT,
  
  -- Creator Status
  is_creator BOOLEAN DEFAULT FALSE,
  creator_tier TEXT DEFAULT 'standard', -- 'standard', 'premium', 'partner'
  verified BOOLEAN DEFAULT FALSE,
  
  -- Stats
  total_listings INTEGER DEFAULT 0,
  total_sales INTEGER DEFAULT 0,
  total_revenue DECIMAL(10, 2) DEFAULT 0,
  average_rating DECIMAL(3, 2),
  follower_count INTEGER DEFAULT 0,
  
  -- Commission Rates (can be customized for premium creators)
  commission_rate DECIMAL(5, 2) DEFAULT 30.00,
  royalty_rate DECIMAL(5, 2) DEFAULT 10.00,
  
  -- Payment Info (Stripe Connect)
  stripe_account_id TEXT,
  stripe_onboarding_complete BOOLEAN DEFAULT FALSE,
  payout_enabled BOOLEAN DEFAULT FALSE,
  
  -- Terms
  terms_accepted BOOLEAN DEFAULT FALSE,
  terms_accepted_at TIMESTAMPTZ,
  
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  
  CONSTRAINT check_creator_tier CHECK (creator_tier IN ('standard', 'premium', 'partner'))
);

CREATE INDEX idx_creator_profiles_tier ON creator_profiles(creator_tier);
CREATE INDEX idx_creator_profiles_verified ON creator_profiles(verified);
```

#### `payouts`
Track creator payouts

```sql
CREATE TABLE payouts (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  
  creator_id TEXT NOT NULL,
  
  -- Payout Details
  amount DECIMAL(10, 2) NOT NULL,
  currency TEXT DEFAULT 'USD',
  
  -- Processing
  stripe_transfer_id TEXT,
  status TEXT DEFAULT 'pending', -- 'pending', 'processing', 'completed', 'failed'
  
  -- Time Period
  period_start TIMESTAMPTZ NOT NULL,
  period_end TIMESTAMPTZ NOT NULL,
  
  -- Breakdown
  sales_count INTEGER NOT NULL,
  total_sales_revenue DECIMAL(10, 2) NOT NULL,
  total_fees DECIMAL(10, 2) NOT NULL,
  
  created_at TIMESTAMPTZ DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  
  CONSTRAINT check_payout_status CHECK (status IN ('pending', 'processing', 'completed', 'failed'))
);

CREATE INDEX idx_payouts_creator ON payouts(creator_id);
CREATE INDEX idx_payouts_status ON payouts(status);
CREATE INDEX idx_payouts_period ON payouts(period_start, period_end);
```

### 2.2 Table Modifications

#### Update `bits` table

```sql
-- Add marketplace-related fields to existing bits table
ALTER TABLE bits ADD COLUMN IF NOT EXISTS is_marketplace_item BOOLEAN DEFAULT FALSE;
ALTER TABLE bits ADD COLUMN IF NOT EXISTS marketplace_listing_id UUID REFERENCES marketplace_listings(id);
ALTER TABLE bits ADD COLUMN IF NOT EXISTS license_type TEXT DEFAULT 'personal'; -- 'personal', 'commercial'

CREATE INDEX idx_bits_marketplace ON bits(is_marketplace_item) WHERE is_marketplace_item = TRUE;
```

#### Update `avatars` table

```sql
-- Add marketplace fields
ALTER TABLE avatars ADD COLUMN IF NOT EXISTS is_marketplace_item BOOLEAN DEFAULT FALSE;
ALTER TABLE avatars ADD COLUMN IF NOT EXISTS marketplace_listing_id UUID REFERENCES marketplace_listings(id);
ALTER TABLE avatars ADD COLUMN IF NOT EXISTS license_type TEXT DEFAULT 'personal';

CREATE INDEX idx_avatars_marketplace ON avatars(is_marketplace_item) WHERE is_marketplace_item = TRUE;
```

### 2.3 Row Level Security (RLS) Policies

```sql
-- Enable RLS on new tables
ALTER TABLE marketplace_listings ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace_purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace_collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE creator_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE payouts ENABLE ROW LEVEL SECURITY;

-- Marketplace Listings Policies
CREATE POLICY "Anyone can view active listings"
  ON marketplace_listings FOR SELECT
  USING (status = 'active');

CREATE POLICY "Creators can manage their listings"
  ON marketplace_listings FOR ALL
  USING (auth.uid()::text = creator_id);

-- Purchases Policies
CREATE POLICY "Users can view their purchases"
  ON marketplace_purchases FOR SELECT
  USING (auth.uid()::text = buyer_id);

CREATE POLICY "Sellers can view their sales"
  ON marketplace_purchases FOR SELECT
  USING (auth.uid()::text = seller_id);

-- Reviews Policies
CREATE POLICY "Anyone can view approved reviews"
  ON marketplace_reviews FOR SELECT
  USING (moderation_status = 'approved');

CREATE POLICY "Users can create reviews for their purchases"
  ON marketplace_reviews FOR INSERT
  WITH CHECK (auth.uid()::text = reviewer_id);

CREATE POLICY "Users can update their own reviews"
  ON marketplace_reviews FOR UPDATE
  USING (auth.uid()::text = reviewer_id);

-- Creator Profiles Policies
CREATE POLICY "Anyone can view creator profiles"
  ON creator_profiles FOR SELECT
  USING (TRUE);

CREATE POLICY "Users can manage their own profile"
  ON creator_profiles FOR ALL
  USING (auth.uid()::text = user_id);

-- Payouts Policies
CREATE POLICY "Creators can view their payouts"
  ON payouts FOR SELECT
  USING (auth.uid()::text = creator_id);
```

---

## 3. API Architecture

### 3.1 API Routes Structure

```
/api/marketplace/
  ├── listings/
  │   ├── route.ts (GET all, POST create)
  │   ├── [id]/route.ts (GET, PATCH, DELETE)
  │   ├── [id]/purchase/route.ts (POST)
  │   └── featured/route.ts (GET)
  │
  ├── collections/
  │   ├── route.ts (GET all, POST create)
  │   └── [id]/route.ts (GET, PATCH, DELETE)
  │
  ├── purchases/
  │   ├── route.ts (GET user's purchases)
  │   └── [id]/route.ts (GET details)
  │
  ├── resale/
  │   ├── list/route.ts (POST - list item for resale)
  │   └── [id]/route.ts (PATCH, DELETE)
  │
  ├── reviews/
  │   ├── route.ts (GET, POST)
  │   └── [id]/route.ts (PATCH, DELETE)
  │
  ├── creator/
  │   ├── profile/route.ts (GET, PATCH)
  │   ├── onboard/route.ts (POST - Stripe Connect)
  │   ├── dashboard/route.ts (GET stats)
  │   ├── sales/route.ts (GET sales history)
  │   └── payouts/route.ts (GET payout history)
  │
  └── search/
      ├── route.ts (GET - full-text search)
      ├── filter/route.ts (POST - advanced filters)
      └── trending/route.ts (GET)
```

### 3.2 Key API Endpoints

#### Create Listing

```typescript
// POST /api/marketplace/listings
interface CreateListingRequest {
  itemType: 'bit' | 'collection' | 'avatar'
  itemId: string
  price: number
  isLimitedEdition: boolean
  editionSize?: number
  title: string
  description: string
  tags: string[]
  previewImages?: string[]
}

interface CreateListingResponse {
  listingId: string
  status: 'pending_approval' | 'active'
  message: string
}
```

#### Purchase Item

```typescript
// POST /api/marketplace/listings/[id]/purchase
interface PurchaseRequest {
  paymentMethodId: string // Stripe payment method
}

interface PurchaseResponse {
  purchaseId: string
  editionNumber?: number // For limited editions
  downloadUrl: string
  receipt: {
    amount: number
    platformFee: number
    total: number
  }
}
```

#### List for Resale

```typescript
// POST /api/marketplace/resale/list
interface ResaleListingRequest {
  purchaseId: string
  resalePrice: number
  description?: string
}

interface ResaleListingResponse {
  listingId: string
  editionNumber: number
  originalPrice: number
  resalePrice: number
  creatorRoyalty: number
}
```

#### Create Review

```typescript
// POST /api/marketplace/reviews
interface CreateReviewRequest {
  listingId: string
  purchaseId: string
  rating: 1 | 2 | 3 | 4 | 5
  reviewText?: string
  pros?: string
  cons?: string
}
```

---

## 4. Frontend Components

### 4.1 New Pages

#### Marketplace Browse (`/marketplace`)

```tsx
// app/marketplace/page.tsx
- Hero section with featured listings
- Category filter tabs
- Search bar with filters
- Grid of marketplace listings
- Pagination
- Sort options (newest, trending, price, rating)
```

#### Listing Detail (`/marketplace/[id]`)

```tsx
// app/marketplace/[listingId]/page.tsx
- 3D preview (interactive viewer)
- Image carousel
- Pricing and edition info
- Purchase button / Add to cart
- Creator profile card
- Reviews section
- Related listings
- "Try in Editor" preview button
```

#### My Purchases (`/marketplace/purchases`)

```tsx
// app/marketplace/purchases/page.tsx
- Grid of purchased items
- Download links
- Edition numbers
- "Resell" button for each item
- License information
```

#### Creator Dashboard (`/creator/dashboard`)

```tsx
// app/creator/dashboard/page.tsx
- Revenue overview
- Sales chart (time series)
- Active listings management
- Pending payouts
- Analytics (views, conversions, top sellers)
- Quick actions (create listing, view earnings)
```

#### Creator Onboarding (`/creator/onboard`)

```tsx
// app/creator/onboard/page.tsx
- Welcome message
- Terms of service acceptance
- Stripe Connect onboarding
- Profile setup
- First listing guidance
```

### 4.2 Core Components

#### `<MarketplaceCard>`

```tsx
interface MarketplaceCardProps {
  listing: MarketplaceListing
  onClick: () => void
  showCreator?: boolean
}

// Displays:
- Thumbnail
- Title
- Price
- Edition info (if limited)
- Creator badge
- Rating stars
- Quick actions
```

#### `<PurchaseButton>`

```tsx
interface PurchaseButtonProps {
  listingId: string
  price: number
  editionsRemaining?: number
  onSuccess: (purchase: Purchase) => void
}

// Features:
- Stripe payment modal
- Loading state
- Sold out state
- Success animation
```

#### `<EditionBadge>`

```tsx
interface EditionBadgeProps {
  editionNumber: number
  totalEditions: number
  variant: 'primary' | 'secondary'
}

// Displays: "52 of 1000"
// Color coded by rarity
```

#### `<ResaleModal>`

```tsx
interface ResaleModalProps {
  purchase: Purchase
  onList: (price: number) => void
}

// Features:
- Original price display
- Creator royalty calculator
- Your profit calculator
- Price validation
- Listing confirmation
```

#### `<CreatorBadge>`

```tsx
interface CreatorBadgeProps {
  creator: CreatorProfile
  showFollowButton?: boolean
}

// Displays:
- Avatar
- Name
- Verified checkmark (if verified)
- Tier badge (premium/partner)
- Follow button
```

---

## 5. Payment & Payout System

### 5.1 Stripe Integration

#### Setup Required

1. **Stripe Connect** for creator payouts
2. **Payment Intents** for purchases
3. **Webhooks** for payment status

#### Payment Flow

```typescript
// lib/stripe.ts

export async function createPurchaseIntent(
  listingId: string,
  buyerId: string
): Promise<PaymentIntent> {
  const listing = await getMarketplaceListing(listingId)
  
  // Calculate fees
  const amount = listing.price_usd
  const platformFee = (amount * listing.platform_commission_rate) / 100
  
  // Create Stripe payment intent
  const paymentIntent = await stripe.paymentIntents.create({
    amount: Math.round(amount * 100), // Convert to cents
    currency: 'usd',
    metadata: {
      listingId,
      buyerId,
      itemType: listing.item_type
    },
    application_fee_amount: Math.round(platformFee * 100)
  })
  
  return paymentIntent
}

export async function processPurchase(
  paymentIntentId: string
): Promise<Purchase> {
  // 1. Verify payment succeeded
  const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId)
  
  if (paymentIntent.status !== 'succeeded') {
    throw new Error('Payment not completed')
  }
  
  // 2. Create purchase record
  const purchase = await createPurchaseRecord({
    listingId: paymentIntent.metadata.listingId,
    buyerId: paymentIntent.metadata.buyerId,
    stripePaymentIntentId: paymentIntentId,
    pricePaid: paymentIntent.amount / 100
  })
  
  // 3. Update listing (increment editions_minted, check sold_out)
  await updateListingAfterPurchase(purchase.listing_id)
  
  // 4. Grant access to item
  await grantItemAccess(purchase)
  
  // 5. Notify creator
  await notifyCreatorOfSale(purchase)
  
  return purchase
}
```

#### Resale Flow

```typescript
export async function processResale(
  purchaseId: string,
  buyerId: string,
  resalePrice: number
): Promise<Purchase> {
  const originalPurchase = await getPurchase(purchaseId)
  const listing = await getMarketplaceListing(originalPurchase.listing_id)
  
  // Calculate splits
  const amount = resalePrice
  const platformFee = (amount * 5) / 100 // Lower fee for resales (5%)
  const creatorRoyalty = (amount * listing.creator_royalty_rate) / 100
  const sellerPayout = amount - platformFee - creatorRoyalty
  
  // Create payment intent with Connect transfers
  const paymentIntent = await stripe.paymentIntents.create({
    amount: Math.round(amount * 100),
    currency: 'usd',
    metadata: {
      purchaseId,
      buyerId,
      isResale: 'true'
    },
    transfer_data: {
      amount: Math.round(sellerPayout * 100),
      destination: originalPurchase.seller_stripe_account
    }
  })
  
  // Transfer creator royalty separately
  await stripe.transfers.create({
    amount: Math.round(creatorRoyalty * 100),
    currency: 'usd',
    destination: listing.creator_stripe_account,
    description: `Royalty for resale of ${listing.title}`
  })
  
  // Create new purchase record
  const newPurchase = await createPurchaseRecord({
    listingId: listing.id,
    buyerId,
    sellerId: originalPurchase.buyer_id,
    isResale: true,
    editionNumber: originalPurchase.edition_number,
    pricePaid: amount,
    platformFee,
    creatorRoyalty,
    sellerPayout
  })
  
  // Update original purchase (no longer owned by seller)
  await updatePurchaseOwnership(purchaseId, buyerId)
  
  return newPurchase
}
```

### 5.2 Payout Schedule

**Monthly Automatic Payouts:**
- Run on 1st of each month
- Minimum payout: $50
- Process via Stripe Connect
- Email notification with breakdown

```typescript
// lib/payouts.ts

export async function processMonthlyPayouts() {
  const creators = await getCreatorsWithPendingPayouts()
  
  for (const creator of creators) {
    const sales = await getCreatorSales(
      creator.user_id,
      lastMonthStart,
      lastMonthEnd
    )
    
    const totalRevenue = sales.reduce((sum, sale) => sum + sale.seller_payout, 0)
    
    if (totalRevenue < 50) {
      console.log(`Skipping ${creator.user_id}: Below minimum ($${totalRevenue})`)
      continue
    }
    
    try {
      // Create Stripe transfer
      const transfer = await stripe.transfers.create({
        amount: Math.round(totalRevenue * 100),
        currency: 'usd',
        destination: creator.stripe_account_id,
        description: `Monthly payout for ${lastMonthStart} - ${lastMonthEnd}`
      })
      
      // Record payout
      await createPayoutRecord({
        creatorId: creator.user_id,
        amount: totalRevenue,
        stripeTransferId: transfer.id,
        periodStart: lastMonthStart,
        periodEnd: lastMonthEnd,
        salesCount: sales.length
      })
      
      // Send email notification
      await sendPayoutEmail(creator, totalRevenue, sales.length)
      
    } catch (error) {
      console.error(`Payout failed for ${creator.user_id}:`, error)
      // Log to admin dashboard for manual review
    }
  }
}
```

---

## 6. Limited Edition System

### 6.1 Minting Logic

```typescript
// lib/limitedEdition.ts

export async function mintEdition(
  listingId: string,
  buyerId: string
): Promise<{ editionNumber: number; isSoldOut: boolean }> {
  // Use database transaction to ensure atomicity
  const result = await supabase.rpc('mint_edition', {
    p_listing_id: listingId,
    p_buyer_id: buyerId
  })
  
  return result.data
}

// SQL function (create in Supabase)
CREATE OR REPLACE FUNCTION mint_edition(
  p_listing_id UUID,
  p_buyer_id TEXT
)
RETURNS TABLE(edition_number INTEGER, is_sold_out BOOLEAN)
LANGUAGE plpgsql
AS $$
DECLARE
  v_edition_number INTEGER;
  v_edition_size INTEGER;
  v_editions_minted INTEGER;
  v_is_sold_out BOOLEAN;
BEGIN
  -- Lock the row to prevent race conditions
  SELECT edition_size, editions_minted
  INTO v_edition_size, v_editions_minted
  FROM marketplace_listings
  WHERE id = p_listing_id
  FOR UPDATE;
  
  -- Check if sold out
  IF v_editions_minted >= v_edition_size THEN
    RAISE EXCEPTION 'Edition sold out';
  END IF;
  
  -- Increment editions_minted
  v_edition_number := v_editions_minted + 1;
  
  UPDATE marketplace_listings
  SET 
    editions_minted = v_edition_number,
    status = CASE 
      WHEN v_edition_number >= v_edition_size THEN 'sold_out'
      ELSE status
    END
  WHERE id = p_listing_id;
  
  v_is_sold_out := (v_edition_number >= v_edition_size);
  
  RETURN QUERY SELECT v_edition_number, v_is_sold_out;
END;
$$;
```

### 6.2 Edition Display & Rarity

```typescript
// lib/rarity.ts

export function getEditionRarity(
  editionNumber: number,
  totalEditions: number
): {
  tier: 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary'
  color: string
  label: string
} {
  const percentage = (editionNumber / totalEditions) * 100
  
  if (editionNumber === 1) {
    return {
      tier: 'legendary',
      color: 'gold',
      label: 'First Edition'
    }
  }
  
  if (editionNumber <= 10) {
    return {
      tier: 'epic',
      color: 'purple',
      label: 'Early Edition'
    }
  }
  
  if (percentage <= 10) {
    return {
      tier: 'rare',
      color: 'blue',
      label: 'Rare'
    }
  }
  
  if (percentage <= 50) {
    return {
      tier: 'uncommon',
      color: 'green',
      label: 'Uncommon'
    }
  }
  
  return {
    tier: 'common',
    color: 'gray',
    label: 'Common'
  }
}
```

### 6.3 Limited Edition UI Components

```tsx
// components/marketplace/EditionProgress.tsx
export function EditionProgress({ 
  minted, 
  total 
}: { 
  minted: number
  total: number 
}) {
  const percentage = (minted / total) * 100
  const remaining = total - minted
  
  return (
    <div className="space-y-2">
      <div className="flex justify-between text-sm">
        <span>{minted} / {total} minted</span>
        <span className={remaining < 10 ? 'text-red-500 font-bold' : ''}>
          {remaining} remaining
        </span>
      </div>
      
      <div className="w-full bg-gray-700 rounded-full h-2">
        <div 
          className="bg-blue-500 h-2 rounded-full transition-all"
          style={{ width: `${percentage}%` }}
        />
      </div>
      
      {remaining < 10 && (
        <p className="text-xs text-red-400 animate-pulse">
          Almost sold out! 🔥
        </p>
      )}
    </div>
  )
}
```

---

## 7. Secondary Market & Reselling

### 7.1 Resale Listings

Users can list their purchased items for resale at any price. The system automatically:
- Deducts platform fee (5% for resales)
- Sends creator royalty (10% default)
- Pays remaining to seller

```typescript
// components/marketplace/ResaleButton.tsx
export function ResaleButton({ purchase }: { purchase: Purchase }) {
  const [showModal, setShowModal] = useState(false)
  const [resalePrice, setResalePrice] = useState(purchase.price_paid * 1.2)
  
  const calculateBreakdown = () => {
    const platformFee = resalePrice * 0.05
    const creatorRoyalty = resalePrice * 0.10
    const yourProfit = resalePrice - platformFee - creatorRoyalty
    
    return { platformFee, creatorRoyalty, yourProfit }
  }
  
  return (
    <>
      <button onClick={() => setShowModal(true)}>
        Resell This Item
      </button>
      
      {showModal && (
        <ResaleModal
          purchase={purchase}
          suggestedPrice={resalePrice}
          breakdown={calculateBreakdown()}
          onList={handleListForResale}
        />
      )}
    </>
  )
}
```

### 7.2 Resale Discovery

**Filters:**
- Show only resale listings
- Show edition numbers
- Compare to original price
- Sort by deal (% discount/markup)

```typescript
// app/marketplace/resale/page.tsx
- Filter: "Resale Market"
- Badge: "Resale" + edition number
- Price comparison: "Original: $25 → Resale: $35"
- Seller rating (not creator rating)
```

### 7.3 Transaction History & Provenance

```tsx
// components/marketplace/ProvenanceView.tsx
export function ProvenanceView({ editionId }: { editionId: string }) {
  const history = useEditionHistory(editionId)
  
  return (
    <div className="space-y-3">
      <h3>Ownership History</h3>
      
      {history.map((record, index) => (
        <div key={record.id} className="flex items-center gap-3">
          <div className="text-sm text-gray-400">
            {format(record.date, 'MMM d, yyyy')}
          </div>
          
          <div className="flex-1">
            {index === 0 ? (
              <span className="font-bold">Minted by {record.creator}</span>
            ) : (
              <span>
                Sold by {record.seller} to {record.buyer} for ${record.price}
              </span>
            )}
          </div>
        </div>
      ))}
    </div>
  )
}
```

---

## 8. Creator Portal

### 8.1 Onboarding Flow

```typescript
// app/creator/onboard/page.tsx

const ONBOARDING_STEPS = [
  {
    id: 'welcome',
    title: 'Become a Creator',
    component: WelcomeStep
  },
  {
    id: 'terms',
    title: 'Creator Agreement',
    component: TermsStep
  },
  {
    id: 'profile',
    title: 'Set Up Profile',
    component: ProfileStep
  },
  {
    id: 'stripe',
    title: 'Connect Payments',
    component: StripeConnectStep
  },
  {
    id: 'complete',
    title: 'You\'re Ready!',
    component: CompleteStep
  }
]
```

### 8.2 Dashboard Widgets

```tsx
// app/creator/dashboard/page.tsx

- Revenue Card: Total earnings, this month, last month
- Sales Chart: Time series of sales
- Top Sellers: 5 best-performing listings
- Recent Sales: Latest 10 transactions
- Analytics: Views, conversion rate, average rating
- Quick Actions: Create listing, view payouts, manage items
```

### 8.3 Listing Management

```tsx
// app/creator/listings/page.tsx

- Table view of all listings
- Status indicators (active, pending, sold out, delisted)
- Quick edit price
- Delist/relist toggle
- View analytics per listing
- Duplicate listing feature
```

---

## 9. Discovery & Search

### 9.1 Search System

**Full-text search using PostgreSQL:**

```sql
-- Add search index
CREATE INDEX idx_listings_search ON marketplace_listings 
USING GIN(to_tsvector('english', title || ' ' || description || ' ' || array_to_string(tags, ' ')));

-- Search query
SELECT *
FROM marketplace_listings
WHERE to_tsvector('english', title || ' ' || description || ' ' || array_to_string(tags, ' '))
  @@ to_tsquery('english', 'robot & helmet')
  AND status = 'active'
ORDER BY ts_rank(to_tsvector('english', title), to_tsquery('english', 'robot & helmet')) DESC;
```

### 9.2 Filters

```typescript
interface MarketplaceFilters {
  itemType?: 'bit' | 'collection' | 'avatar'
  priceMin?: number
  priceMax?: number
  category?: string
  tags?: string[]
  ratingMin?: number
  isLimitedEdition?: boolean
  availableOnly?: boolean // Not sold out
  creator?: string
  sortBy?: 'newest' | 'price_asc' | 'price_desc' | 'rating' | 'trending'
}
```

### 9.3 Curation & Featured

**Featured Listings:**
- Admin-selected highlights
- Time-limited featuring (featured_until)
- Higher commission (35% vs 30%)
- Prominent placement on homepage

**Curated Collections:**
- "Staff Picks"
- "Trending This Week"
- "Best Robot Heads"
- "Budget Builds Under $10"
- "Creator Spotlight: [Name]"

---

## 10. Admin Tools

### 10.1 Admin Dashboard

```tsx
// app/admin/marketplace/page.tsx

Sections:
- Pending Approvals (listings awaiting review)
- Flagged Reviews (moderation queue)
- Sales Overview (platform-wide stats)
- Creator Applications
- Featured Listings Management
- Revenue Reports
```

### 10.2 Listing Approval Workflow

```typescript
// app/api/admin/listings/[id]/approve/route.ts

export async function POST(req: Request, { params }: { params: { id: string } }) {
  const { approved, feedback } = await req.json()
  
  if (approved) {
    await supabase
      .from('marketplace_listings')
      .update({
        status: 'active',
        approved_at: new Date().toISOString()
      })
      .eq('id', params.id)
    
    // Notify creator
    await sendApprovalEmail(listing.creator_id)
  } else {
    await supabase
      .from('marketplace_listings')
      .update({
        status: 'rejected'
      })
      .eq('id', params.id)
    
    // Send rejection with feedback
    await sendRejectionEmail(listing.creator_id, feedback)
  }
}
```

### 10.3 Analytics & Reporting

```sql
-- Top sellers by revenue
SELECT 
  cl.creator_id,
  cp.display_name,
  COUNT(DISTINCT mp.id) as total_sales,
  SUM(mp.price_paid) as total_revenue,
  AVG(mr.rating) as avg_rating
FROM marketplace_purchases mp
JOIN marketplace_listings ml ON mp.listing_id = ml.id
JOIN creator_profiles cp ON ml.creator_id = cp.user_id
LEFT JOIN marketplace_reviews mr ON ml.id = mr.listing_id
WHERE mp.payment_status = 'completed'
GROUP BY cl.creator_id, cp.display_name
ORDER BY total_revenue DESC
LIMIT 20;

-- Platform revenue
SELECT 
  DATE_TRUNC('month', purchased_at) as month,
  SUM(platform_fee) as platform_revenue,
  SUM(price_paid) as gross_revenue,
  COUNT(*) as transaction_count
FROM marketplace_purchases
WHERE payment_status = 'completed'
GROUP BY month
ORDER BY month DESC;
```

---

## 11. Implementation Roadmap

### Phase 1: Foundation (2-3 weeks)

**Week 1: Database & API Core**
- [ ] Create all database tables and migrations
- [ ] Set up RLS policies
- [ ] Create base API routes (listings, purchases)
- [ ] Stripe Connect integration setup
- [ ] Basic purchase flow

**Week 2: Creator Tools**
- [ ] Creator profile system
- [ ] Stripe onboarding flow
- [ ] Create listing UI
- [ ] Upload collection builder
- [ ] Basic dashboard

**Week 3: Marketplace UI**
- [ ] Marketplace browse page
- [ ] Listing detail pages
- [ ] Purchase modal with Stripe
- [ ] My purchases page
- [ ] Search and filters

### Phase 2: Limited Editions & Resale (2 weeks)

**Week 4: Limited Edition System**
- [ ] Edition minting logic
- [ ] Edition numbering in database
- [ ] Edition display UI
- [ ] Sold-out handling
- [ ] Rarity tiers

**Week 5: Secondary Market**
- [ ] Resale listing creation
- [ ] Resale purchase flow
- [ ] Creator royalty calculations
- [ ] Provenance tracking
- [ ] Resale marketplace filters

### Phase 3: Community & Discovery (1-2 weeks)

**Week 6: Reviews & Ratings**
- [ ] Review submission
- [ ] Rating aggregation
- [ ] Moderation queue
- [ ] Review display

**Week 7: Discovery & Search**
- [ ] Full-text search
- [ ] Advanced filters
- [ ] Trending algorithm
- [ ] Curated collections
- [ ] Creator profiles public pages

### Phase 4: Admin & Analytics (1 week)

**Week 8: Admin Tools**
- [ ] Approval workflow
- [ ] Moderation dashboard
- [ ] Analytics dashboards
- [ ] Featured listings management
- [ ] Payout processing automation

### Phase 5: Polish & Testing (1 week)

**Week 9: Final Polish**
- [ ] Performance optimization
- [ ] Mobile responsiveness
- [ ] Error handling
- [ ] Loading states
- [ ] Success animations
- [ ] Email notifications
- [ ] End-to-end testing

**Total: 8-9 weeks**

---

## 12. Testing Strategy

### 12.1 Unit Tests

```typescript
// __tests__/marketplace/limitedEdition.test.ts
describe('Limited Edition Minting', () => {
  it('should mint sequential edition numbers', async () => {
    const listing = await createTestListing({ editionSize: 100 })
    
    const purchase1 = await mintEdition(listing.id, 'user1')
    const purchase2 = await mintEdition(listing.id, 'user2')
    
    expect(purchase1.editionNumber).toBe(1)
    expect(purchase2.editionNumber).toBe(2)
  })
  
  it('should prevent minting beyond edition size', async () => {
    const listing = await createTestListing({ editionSize: 2 })
    
    await mintEdition(listing.id, 'user1')
    await mintEdition(listing.id, 'user2')
    
    await expect(
      mintEdition(listing.id, 'user3')
    ).rejects.toThrow('Edition sold out')
  })
  
  it('should handle concurrent purchases correctly', async () => {
    const listing = await createTestListing({ editionSize: 100 })
    
    const purchases = await Promise.all([
      mintEdition(listing.id, 'user1'),
      mintEdition(listing.id, 'user2'),
      mintEdition(listing.id, 'user3'),
    ])
    
    const editions = purchases.map(p => p.editionNumber).sort()
    expect(editions).toEqual([1, 2, 3])
  })
})
```

### 12.2 Integration Tests

```typescript
// __tests__/marketplace/purchaseFlow.test.ts
describe('Purchase Flow', () => {
  it('should complete purchase and grant access', async () => {
    const listing = await createTestListing()
    const buyer = await createTestUser()
    
    // Create payment intent
    const intent = await createPurchaseIntent(listing.id, buyer.id)
    
    // Simulate Stripe payment success
    await simulateStripePayment(intent.id)
    
    // Process purchase
    const purchase = await processPurchase(intent.id)
    
    // Verify purchase record
    expect(purchase.buyer_id).toBe(buyer.id)
    expect(purchase.payment_status).toBe('completed')
    
    // Verify access granted
    const access = await checkItemAccess(buyer.id, listing.item_id)
    expect(access).toBe(true)
    
    // Verify creator notified
    const notifications = await getNotifications(listing.creator_id)
    expect(notifications).toContainEqual(
      expect.objectContaining({ type: 'sale', listing_id: listing.id })
    )
  })
})
```

### 12.3 E2E Tests (Playwright)

```typescript
// tests/marketplace/purchase.spec.ts
test('complete purchase flow', async ({ page }) => {
  // Login
  await page.goto('/login')
  await loginAsTestUser(page)
  
  // Browse marketplace
  await page.goto('/marketplace')
  await expect(page.locator('h1')).toContainText('Marketplace')
  
  // Click on a listing
  await page.click('[data-testid="listing-card-1"]')
  
  // Verify listing details
  await expect(page.locator('[data-testid="listing-title"]')).toBeVisible()
  await expect(page.locator('[data-testid="listing-price"]')).toBeVisible()
  
  // Click purchase
  await page.click('[data-testid="purchase-button"]')
  
  // Fill Stripe form (test mode)
  await fillStripeTestCard(page)
  
  // Submit payment
  await page.click('[data-testid="submit-payment"]')
  
  // Wait for success
  await expect(page.locator('[data-testid="purchase-success"]')).toBeVisible()
  
  // Verify in purchases
  await page.goto('/marketplace/purchases')
  await expect(page.locator('[data-testid="purchased-item"]')).toBeVisible()
})
```

---

## Success Metrics

**6-Month Targets:**
- 20+ active creators
- 200+ marketplace listings
- $10K+ monthly marketplace volume
- 15% buyer conversion rate
- 4.0+ average rating
- 50+ limited edition sellouts

**Key Performance Indicators:**
- Marketplace GMV (Gross Merchandise Value)
- Take rate (platform commission %)
- Creator retention rate
- Average order value
- Search-to-purchase conversion
- Creator payout velocity
- Customer satisfaction (NPS)

---

## Risk Mitigation

**Technical Risks:**
- Race conditions in edition minting → Use database transactions
- Payment failures → Stripe webhook handling + retry logic
- Storage costs → Monitor usage, implement CDN caching

**Business Risks:**
- Low-quality submissions → Robust approval process + creator tiers
- Copyright violations → DMCA process + creator verification
- Fraud/chargebacks → Stripe Radar + purchase limits for new users

**Legal Considerations:**
- Terms of Service for creators
- Marketplace policies (returns, disputes)
- Tax compliance (1099 forms for creators)
- GDPR/privacy compliance

---

## Next Steps

1. **Review & Approval:** Get stakeholder sign-off on this plan
2. **Technical Spike:** Test edition minting concurrency with load testing
3. **Design Mockups:** Create UI designs for key marketplace pages
4. **Stripe Setup:** Create Stripe Connect application
5. **Phase 1 Kickoff:** Start database migrations and API development

---

## Appendix

### A. Revenue Examples

**Example 1: First Sale**
- Bit price: $5.00
- Platform fee (30%): -$1.50
- Creator payout: $3.50

**Example 2: Resale**
- Resale price: $8.00
- Platform fee (5%): -$0.40
- Creator royalty (10%): -$0.80
- Seller payout: $6.80

**Example 3: Limited Edition (52/1000)**
- Base price: $10.00
- Rarity multiplier: 1.0x (common tier)
- Final price: $10.00

### B. Creator Tiers

**Standard Creator**
- 30% platform commission
- 10% royalty on resales
- Monthly payouts ($50 minimum)
- Standard support

**Premium Creator** (Invite-only)
- 25% platform commission
- 12% royalty on resales
- Weekly payouts ($50 minimum)
- Priority support
- Featured placement opportunities

**Partner Creator** (Top performers)
- 20% platform commission
- 15% royalty on resales
- Daily payouts ($50 minimum)
- Dedicated account manager
- Guaranteed featured slots
- Early access to new features

---

**End of Document**
