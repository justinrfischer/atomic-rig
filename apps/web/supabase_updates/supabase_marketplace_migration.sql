-- =====================================================
-- Atomic Rig Marketplace Migration
-- =====================================================
-- Purpose: Create marketplace tables for selling bits, collections, and avatars
-- Run this in: Supabase Dashboard → Database → SQL Editor
-- Date: January 25, 2026
-- =====================================================

-- ============================================================================
-- 1. MARKETPLACE_ITEMS TABLE
-- ============================================================================
-- Central table for all marketplace listings (bits, collections, avatars)

CREATE TABLE IF NOT EXISTS marketplace_items (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  
  -- Item Details
  item_type TEXT NOT NULL, -- 'bit', 'collection', 'avatar'
  creator_id TEXT NOT NULL, -- Clerk user ID
  
  -- Core Info
  title TEXT NOT NULL,
  description TEXT,
  price_usd DECIMAL(10, 2) NOT NULL,
  
  -- Assets
  preview_images TEXT[], -- Array of image URLs
  model_urls JSONB, -- { bit: "url", collection: ["url1", "url2"], avatar: "url" }
  
  -- Content References
  bit_id UUID, -- If item_type = 'bit', references bits.id
  bit_ids UUID[], -- If item_type = 'collection', array of bit IDs
  avatar_id UUID, -- If item_type = 'avatar', references avatars.id
  
  -- Metadata
  tags TEXT[] DEFAULT '{}',
  category TEXT,
  
  -- Status
  status TEXT DEFAULT 'pending', -- 'pending', 'active', 'rejected', 'delisted'
  rejection_reason TEXT,
  
  -- Stats (cached for performance)
  view_count INTEGER DEFAULT 0,
  purchase_count INTEGER DEFAULT 0,
  total_revenue DECIMAL(10, 2) DEFAULT 0,
  
  -- Timestamps
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  approved_at TIMESTAMPTZ,
  
  -- Commission (customizable per creator in future)
  platform_commission_rate DECIMAL(5, 2) DEFAULT 30.00,
  
  -- Future-proofing fields (unused in MVP, ready for v2)
  is_limited_edition BOOLEAN DEFAULT FALSE,
  edition_size INTEGER,
  editions_sold INTEGER DEFAULT 0,
  resale_allowed BOOLEAN DEFAULT FALSE,
  
  -- Constraints
  CONSTRAINT check_item_type CHECK (item_type IN ('bit', 'collection', 'avatar')),
  CONSTRAINT check_status CHECK (status IN ('pending', 'active', 'rejected', 'delisted')),
  CONSTRAINT check_price CHECK (price_usd >= 0),
  CONSTRAINT check_commission CHECK (platform_commission_rate >= 0 AND platform_commission_rate <= 100)
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_items_creator ON marketplace_items(creator_id);
CREATE INDEX IF NOT EXISTS idx_items_status ON marketplace_items(status) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS idx_items_type ON marketplace_items(item_type);
CREATE INDEX IF NOT EXISTS idx_items_category ON marketplace_items(category);
CREATE INDEX IF NOT EXISTS idx_items_created ON marketplace_items(created_at DESC);

-- Updated_at trigger
DROP TRIGGER IF EXISTS update_marketplace_items_updated_at ON marketplace_items;
CREATE TRIGGER update_marketplace_items_updated_at
  BEFORE UPDATE ON marketplace_items
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- ============================================================================
-- 2. MARKETPLACE_PURCHASES TABLE
-- ============================================================================
-- Track all purchases and ownership

CREATE TABLE IF NOT EXISTS marketplace_purchases (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  
  item_id UUID NOT NULL REFERENCES marketplace_items(id) ON DELETE RESTRICT,
  buyer_id TEXT NOT NULL, -- Clerk user ID
  creator_id TEXT NOT NULL, -- Denormalized for easier queries
  
  -- Financial breakdown
  price_paid DECIMAL(10, 2) NOT NULL,
  platform_fee DECIMAL(10, 2) NOT NULL,
  creator_payout DECIMAL(10, 2) NOT NULL,
  
  -- Payment processing
  stripe_payment_intent_id TEXT UNIQUE,
  payment_status TEXT DEFAULT 'pending',
  
  -- Downloads
  download_url TEXT, -- Temporary signed URL
  download_count INTEGER DEFAULT 0,
  last_download_at TIMESTAMPTZ,
  
  -- Timestamps
  purchased_at TIMESTAMPTZ DEFAULT NOW(),
  
  -- Future fields for v2
  edition_number INTEGER,
  is_resale BOOLEAN DEFAULT FALSE,
  
  -- Constraints
  CONSTRAINT check_payment_status CHECK (payment_status IN ('pending', 'completed', 'failed', 'refunded')),
  CONSTRAINT check_amounts CHECK (
    price_paid >= 0 AND 
    platform_fee >= 0 AND 
    creator_payout >= 0 AND
    price_paid = platform_fee + creator_payout
  )
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_purchases_buyer ON marketplace_purchases(buyer_id);
CREATE INDEX IF NOT EXISTS idx_purchases_creator ON marketplace_purchases(creator_id);
CREATE INDEX IF NOT EXISTS idx_purchases_item ON marketplace_purchases(item_id);
CREATE INDEX IF NOT EXISTS idx_purchases_payment_intent ON marketplace_purchases(stripe_payment_intent_id);
CREATE INDEX IF NOT EXISTS idx_purchases_date ON marketplace_purchases(purchased_at DESC);

-- Prevent duplicate purchases (can't buy same item twice)
CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_purchase ON marketplace_purchases(buyer_id, item_id) 
  WHERE payment_status = 'completed';

-- ============================================================================
-- 3. CREATOR_ACCOUNTS TABLE
-- ============================================================================
-- Creator profiles and payment information

CREATE TABLE IF NOT EXISTS creator_accounts (
  user_id TEXT PRIMARY KEY, -- Clerk user ID
  
  -- Profile
  display_name TEXT NOT NULL,
  bio TEXT,
  avatar_url TEXT,
  
  -- Status
  is_verified BOOLEAN DEFAULT FALSE,
  creator_tier TEXT DEFAULT 'standard', -- 'standard', 'premium', 'partner'
  
  -- Stripe Connect
  stripe_account_id TEXT UNIQUE,
  stripe_onboarding_complete BOOLEAN DEFAULT FALSE,
  stripe_details_submitted BOOLEAN DEFAULT FALSE,
  stripe_charges_enabled BOOLEAN DEFAULT FALSE,
  stripe_payouts_enabled BOOLEAN DEFAULT FALSE,
  
  -- Stats (cached, updated via triggers/functions)
  total_sales INTEGER DEFAULT 0,
  total_revenue DECIMAL(10, 2) DEFAULT 0,
  pending_payout DECIMAL(10, 2) DEFAULT 0,
  lifetime_payout DECIMAL(10, 2) DEFAULT 0,
  
  -- Settings
  commission_rate DECIMAL(5, 2) DEFAULT 30.00,
  auto_approve BOOLEAN DEFAULT FALSE, -- Enabled after 5 successful sales
  
  -- Timestamps
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  last_payout_at TIMESTAMPTZ,
  
  -- Constraints
  CONSTRAINT check_creator_tier CHECK (creator_tier IN ('standard', 'premium', 'partner')),
  CONSTRAINT check_commission_rate CHECK (commission_rate >= 0 AND commission_rate <= 100)
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_creator_tier ON creator_accounts(creator_tier);
CREATE INDEX IF NOT EXISTS idx_creator_verified ON creator_accounts(is_verified);
CREATE INDEX IF NOT EXISTS idx_creator_stripe ON creator_accounts(stripe_account_id);

-- Updated_at trigger
DROP TRIGGER IF EXISTS update_creator_accounts_updated_at ON creator_accounts;
CREATE TRIGGER update_creator_accounts_updated_at
  BEFORE UPDATE ON creator_accounts
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- Auto-upgrade creator tier based on sales
CREATE OR REPLACE FUNCTION check_creator_tier_upgrade()
RETURNS TRIGGER AS $$
BEGIN
  -- Upgrade to Premium (25%) after 10 sales OR $500 revenue
  IF (NEW.total_sales >= 10 OR NEW.total_revenue >= 500) 
     AND NEW.creator_tier = 'standard' THEN
    NEW.creator_tier = 'premium';
    NEW.commission_rate = 25.00;
  END IF;
  
  -- Upgrade to Partner (20%) after $5000 revenue
  IF NEW.total_revenue >= 5000 
     AND NEW.creator_tier = 'premium' THEN
    NEW.creator_tier = 'partner';
    NEW.commission_rate = 20.00;
  END IF;
  
  -- Enable auto-approve after 5 successful sales
  IF NEW.total_sales >= 5 THEN
    NEW.auto_approve = TRUE;
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS upgrade_creator_tier ON creator_accounts;
CREATE TRIGGER upgrade_creator_tier
  BEFORE UPDATE ON creator_accounts
  FOR EACH ROW
  WHEN (OLD.total_sales IS DISTINCT FROM NEW.total_sales OR 
        OLD.total_revenue IS DISTINCT FROM NEW.total_revenue)
  EXECUTE FUNCTION check_creator_tier_upgrade();

-- ============================================================================
-- 4. BIT_FINGERPRINTS TABLE
-- ============================================================================
-- Anti-duplicate detection for uploaded bits

CREATE TABLE IF NOT EXISTS bit_fingerprints (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  
  bit_id UUID NOT NULL, -- References bits.id or marketplace_items.bit_id
  creator_id TEXT NOT NULL,
  
  -- Fingerprint data
  vertex_hash TEXT NOT NULL,
  poly_count INTEGER NOT NULL,
  bounding_box_hash TEXT NOT NULL,
  
  -- Metadata
  created_at TIMESTAMPTZ DEFAULT NOW(),
  
  -- Prevent exact duplicates
  UNIQUE(vertex_hash, poly_count)
);

-- Indexes for fast duplicate detection
CREATE INDEX IF NOT EXISTS idx_fingerprints_vertex_hash ON bit_fingerprints(vertex_hash);
CREATE INDEX IF NOT EXISTS idx_fingerprints_creator ON bit_fingerprints(creator_id);
CREATE INDEX IF NOT EXISTS idx_fingerprints_bit ON bit_fingerprints(bit_id);

-- ============================================================================
-- 5. PURCHASE_ACCESS TABLE
-- ============================================================================
-- Denormalized table for fast access checks

CREATE TABLE IF NOT EXISTS purchase_access (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  
  user_id TEXT NOT NULL, -- Clerk user ID
  item_type TEXT NOT NULL, -- 'bit', 'avatar'
  item_id UUID NOT NULL, -- The actual bit_id or avatar_id they can access
  
  -- Source of access
  purchase_id UUID NOT NULL REFERENCES marketplace_purchases(id) ON DELETE CASCADE,
  purchased_from_item_id UUID NOT NULL REFERENCES marketplace_items(id) ON DELETE RESTRICT,
  
  -- Timestamps
  granted_at TIMESTAMPTZ DEFAULT NOW(),
  
  -- Prevent duplicate access records
  UNIQUE(user_id, item_id, item_type),
  
  -- Constraints
  CONSTRAINT check_access_item_type CHECK (item_type IN ('bit', 'avatar'))
);

-- Indexes for fast access checks
CREATE INDEX IF NOT EXISTS idx_access_user ON purchase_access(user_id);
CREATE INDEX IF NOT EXISTS idx_access_item ON purchase_access(item_type, item_id);
CREATE INDEX IF NOT EXISTS idx_access_purchase ON purchase_access(purchase_id);

-- ============================================================================
-- 6. ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================================

-- Enable RLS on all marketplace tables
ALTER TABLE marketplace_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace_purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE creator_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE bit_fingerprints ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_access ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- MARKETPLACE_ITEMS POLICIES
-- ============================================================================

-- Anyone can view active listings
DROP POLICY IF EXISTS "Anyone can view active marketplace items" ON marketplace_items;
CREATE POLICY "Anyone can view active marketplace items"
  ON marketplace_items FOR SELECT
  USING (status = 'active');

-- Creators can view their own items (any status)
DROP POLICY IF EXISTS "Creators can view their own items" ON marketplace_items;
CREATE POLICY "Creators can view their own items"
  ON marketplace_items FOR SELECT
  USING (auth.uid()::text = creator_id);

-- Creators can create listings
DROP POLICY IF EXISTS "Users can create marketplace listings" ON marketplace_items;
CREATE POLICY "Users can create marketplace listings"
  ON marketplace_items FOR INSERT
  WITH CHECK (auth.uid()::text = creator_id);

-- Creators can update their own listings
DROP POLICY IF EXISTS "Creators can update their own listings" ON marketplace_items;
CREATE POLICY "Creators can update their own listings"
  ON marketplace_items FOR UPDATE
  USING (auth.uid()::text = creator_id);

-- Creators can delete/delist their own items
DROP POLICY IF EXISTS "Creators can delete their own listings" ON marketplace_items;
CREATE POLICY "Creators can delete their own listings"
  ON marketplace_items FOR DELETE
  USING (auth.uid()::text = creator_id);

-- ============================================================================
-- MARKETPLACE_PURCHASES POLICIES
-- ============================================================================

-- Buyers can view their own purchases
DROP POLICY IF EXISTS "Buyers can view their purchases" ON marketplace_purchases;
CREATE POLICY "Buyers can view their purchases"
  ON marketplace_purchases FOR SELECT
  USING (auth.uid()::text = buyer_id);

-- Creators can view purchases of their items
DROP POLICY IF EXISTS "Creators can view their sales" ON marketplace_purchases;
CREATE POLICY "Creators can view their sales"
  ON marketplace_purchases FOR SELECT
  USING (auth.uid()::text = creator_id);

-- System can insert purchases (via API with service role)
-- No policy needed for INSERT - will use service role

-- ============================================================================
-- CREATOR_ACCOUNTS POLICIES
-- ============================================================================

-- Anyone can view creator profiles
DROP POLICY IF EXISTS "Anyone can view creator profiles" ON creator_accounts;
CREATE POLICY "Anyone can view creator profiles"
  ON creator_accounts FOR SELECT
  USING (TRUE);

-- Users can create their own creator account
DROP POLICY IF EXISTS "Users can create creator account" ON creator_accounts;
CREATE POLICY "Users can create creator account"
  ON creator_accounts FOR INSERT
  WITH CHECK (auth.uid()::text = user_id);

-- Users can update their own creator account
DROP POLICY IF EXISTS "Users can update their creator account" ON creator_accounts;
CREATE POLICY "Users can update their creator account"
  ON creator_accounts FOR UPDATE
  USING (auth.uid()::text = user_id);

-- ============================================================================
-- BIT_FINGERPRINTS POLICIES
-- ============================================================================

-- System manages fingerprints (via API with service role)
-- No SELECT policy - only accessible via service role

-- ============================================================================
-- PURCHASE_ACCESS POLICIES
-- ============================================================================

-- Users can view their own access grants
DROP POLICY IF EXISTS "Users can view their access" ON purchase_access;
CREATE POLICY "Users can view their access"
  ON purchase_access FOR SELECT
  USING (auth.uid()::text = user_id);

-- System manages access grants (via API with service role)
-- No INSERT/UPDATE/DELETE policies - only service role

-- ============================================================================
-- 7. HELPER FUNCTIONS
-- ============================================================================

-- Function to update marketplace item stats after purchase
CREATE OR REPLACE FUNCTION update_item_stats_after_purchase()
RETURNS TRIGGER AS $$
BEGIN
  -- Only update stats for completed purchases
  IF NEW.payment_status = 'completed' AND 
     (TG_OP = 'INSERT' OR OLD.payment_status != 'completed') THEN
    
    UPDATE marketplace_items
    SET 
      purchase_count = purchase_count + 1,
      total_revenue = total_revenue + NEW.price_paid
    WHERE id = NEW.item_id;
    
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS update_item_stats_trigger ON marketplace_purchases;
CREATE TRIGGER update_item_stats_trigger
  AFTER INSERT OR UPDATE ON marketplace_purchases
  FOR EACH ROW
  EXECUTE FUNCTION update_item_stats_after_purchase();

-- Function to update creator stats after purchase
CREATE OR REPLACE FUNCTION update_creator_stats_after_purchase()
RETURNS TRIGGER AS $$
BEGIN
  -- Only update stats for completed purchases
  IF NEW.payment_status = 'completed' AND 
     (TG_OP = 'INSERT' OR OLD.payment_status != 'completed') THEN
    
    UPDATE creator_accounts
    SET 
      total_sales = total_sales + 1,
      total_revenue = total_revenue + NEW.creator_payout,
      pending_payout = pending_payout + NEW.creator_payout
    WHERE user_id = NEW.creator_id;
    
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS update_creator_stats_trigger ON marketplace_purchases;
CREATE TRIGGER update_creator_stats_trigger
  AFTER INSERT OR UPDATE ON marketplace_purchases
  FOR EACH ROW
  EXECUTE FUNCTION update_creator_stats_after_purchase();

-- ============================================================================
-- 8. VIEWS FOR COMMON QUERIES
-- ============================================================================

-- Active marketplace items with creator info
DROP VIEW IF EXISTS active_marketplace_items;
CREATE OR REPLACE VIEW active_marketplace_items AS
SELECT 
  mi.*,
  ca.display_name as creator_name,
  ca.avatar_url as creator_avatar,
  ca.is_verified as creator_verified,
  ca.creator_tier
FROM marketplace_items mi
JOIN creator_accounts ca ON mi.creator_id = ca.user_id
WHERE mi.status = 'active'
ORDER BY mi.created_at DESC;

-- Pending items for admin approval
DROP VIEW IF EXISTS pending_approval_items;
CREATE OR REPLACE VIEW pending_approval_items AS
SELECT 
  mi.*,
  ca.display_name as creator_name,
  ca.auto_approve,
  ca.total_sales as creator_total_sales
FROM marketplace_items mi
JOIN creator_accounts ca ON mi.creator_id = ca.user_id
WHERE mi.status = 'pending'
ORDER BY mi.created_at ASC;

-- =====================================================
-- MIGRATION COMPLETE
-- =====================================================
-- Next steps:
-- 1. Run this SQL in Supabase Dashboard
-- 2. Verify all 5 tables created successfully
-- 3. Test RLS policies with test user
-- 4. Create API routes for marketplace operations
-- =====================================================
