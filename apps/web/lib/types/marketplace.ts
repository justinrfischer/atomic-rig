/**
 * Marketplace Types
 *
 * Shared TypeScript types for the marketplace feature.
 * Used by lib/ helpers, API routes, and UI components.
 */

// ---------------------------------------------------------------------------
// Subscription Tiers
// ---------------------------------------------------------------------------
// Tier identifiers are kept as internal strings; display names are defined
// in lib/subscriptionManager.ts and can be changed without touching these types.

export type SubscriptionTier = 'free' | 'beta' | 'pro' | 'dev' | 'studio'

// ---------------------------------------------------------------------------
// Platform / validation types
// ---------------------------------------------------------------------------

export type CompatiblePlatform = 'vrchat-pc' | 'vrchat-quest' | 'generic'

/** Performance rank labels used by VRChat */
export type VRChatPerformanceRank = 'Excellent' | 'Good' | 'Medium' | 'Poor' | 'VeryPoor'

/** Per-platform validation result stored in marketplace_items.platform_stats */
export interface PlatformValidationResult {
  /** Whether this platform target passed minimum listing thresholds */
  passed: boolean
  /** VRChat-style performance rank, if applicable */
  rank?: VRChatPerformanceRank
  /** Total triangle count */
  triCount: number
  /** Total bone count */
  boneCount?: number
  /** Number of skinned meshes */
  skinnedMeshCount?: number
  /** Number of materials */
  materialCount?: number
  /** Blocking error messages from the validator */
  errors: string[]
  /** Non-blocking warning messages */
  warnings: string[]
}

/**
 * Map of platform → validation result.
 * Stored as JSONB in marketplace_items.platform_stats.
 */
export type PlatformStats = Partial<Record<CompatiblePlatform, PlatformValidationResult>>

// ---------------------------------------------------------------------------
// Marketplace listing
// ---------------------------------------------------------------------------

export type MarketplaceItemType = 'bit' | 'collection' | 'avatar'
export type MarketplaceItemStatus = 'pending' | 'active' | 'rejected' | 'delisted'
export type ListingSource = 'hand-crafted' | 'ai-generated'

/** Full marketplace listing as returned from the DB / API */
export interface MarketplaceListing {
  id: string
  itemType: MarketplaceItemType
  creatorId: string
  creatorName?: string
  creatorAvatarUrl?: string
  creatorVerified?: boolean

  // Core data
  title: string
  description?: string
  priceUsd: number

  // Assets
  previewImages: string[]
  modelUrls?: Record<string, string | string[]>

  // Content references (only one will be set based on itemType)
  bitId?: string
  bitIds?: string[]
  avatarId?: string

  // Classification
  tags: string[]
  category?: string
  source: ListingSource
  commercialUse: boolean

  // Platform info
  compatiblePlatforms: CompatiblePlatform[]
  platformStats?: PlatformStats

  // Status
  status: MarketplaceItemStatus
  rejectionReason?: string

  // Stats
  viewCount: number
  purchaseCount: number
  totalRevenue: number
  averageRating?: number
  reviewCount: number

  // Timestamps
  createdAt: string
  updatedAt: string
  approvedAt?: string

  // Computed server-side — never stored in DB
  integrityWarnings?: string[]

  // Only present for itemType === 'collection'; the full BitCollectionSchema for preview
  collectionData?: import('@/lib/bitCollectionSchema').BitCollectionSchema
}

/** Lightweight card version used in browse grids */
export interface MarketplaceListingCard {
  id: string
  itemType: MarketplaceItemType
  creatorId: string
  creatorName?: string
  creatorVerified?: boolean
  title: string
  priceUsd: number
  previewImages: string[]
  tags: string[]
  source: ListingSource
  commercialUse: boolean
  compatiblePlatforms: CompatiblePlatform[]
  platformStats?: PlatformStats
  purchaseCount: number
  averageRating?: number
  reviewCount: number
  createdAt: string
  /** Set when itemType === 'collection'; the bit_collections row UUID for applyCollection() */
  collectionId?: string
}

// ---------------------------------------------------------------------------
// Marketplace purchase
// ---------------------------------------------------------------------------

export type PurchasePaymentStatus = 'pending' | 'completed' | 'failed' | 'refunded'

export interface MarketplacePurchase {
  id: string
  itemId: string
  buyerId: string
  creatorId: string

  // Financials
  pricePaid: number
  platformFee: number
  creatorPayout: number

  // Payment
  stripePaymentIntentId?: string
  paymentStatus: PurchasePaymentStatus

  // License snapshot
  subscriptionTierAtPurchase?: SubscriptionTier

  // Downloads
  downloadCount: number
  lastDownloadAt?: string

  purchasedAt: string

  // Joined listing data (populated in /api/marketplace/purchases)
  listing?: MarketplaceListingCard
}

// ---------------------------------------------------------------------------
// Creator profile
// ---------------------------------------------------------------------------

export type CreatorAccountTier = 'standard' | 'premium' | 'partner'

export interface CreatorProfile {
  userId: string
  displayName: string
  bio?: string
  avatarUrl?: string

  isVerified: boolean
  creatorTier: CreatorAccountTier
  termsAccepted: boolean
  payoutEnabled: boolean

  stripeAccountId?: string
  stripeOnboardingComplete: boolean
  stripeChargesEnabled: boolean
  stripePayoutsEnabled: boolean

  totalSales: number
  totalRevenue: number
  pendingPayout: number
  lifetimePayout: number

  commissionRate: number

  createdAt: string
  updatedAt: string
}

// ---------------------------------------------------------------------------
// Review
// ---------------------------------------------------------------------------

export type ReviewModerationStatus = 'approved' | 'pending' | 'rejected'

export interface ListingReview {
  id: string
  listingId: string
  purchaseId: string
  reviewerId: string

  rating: number
  reviewText?: string
  isVerifiedPurchase: boolean
  moderationStatus: ReviewModerationStatus

  createdAt: string
  updatedAt: string
}

// ---------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------

export type ReportReason = 'spam' | 'copyright' | 'inappropriate' | 'other'
export type ReportStatus = 'pending' | 'reviewed' | 'dismissed'

export interface ListingReport {
  id: string
  listingId: string
  reporterId: string
  reason: ReportReason
  details?: string
  status: ReportStatus
  reviewedBy?: string
  createdAt: string
  updatedAt: string
}

// ---------------------------------------------------------------------------
// API request/response shapes
// ---------------------------------------------------------------------------

/** Body for POST /api/marketplace/reviews */
export interface CreateReviewRequest {
  listingId: string
  purchaseId: string
  rating: number       // 1–5
  reviewText?: string
}

/** Single review as returned from the API (with optional reviewer display name) */
export interface ListingReviewWithMeta extends ListingReview {
  reviewerName?: string
  reviewerAvatarUrl?: string
}

/** Paginated reviews response */
export interface ReviewsResult {
  reviews: ListingReviewWithMeta[]
  total: number
  page: number
  hasMore: boolean
}

/** Body for POST /api/marketplace/reports */
export interface CreateReportRequest {
  listingId: string
  reason: ReportReason
  details?: string
}

/** Body for PATCH /api/admin/marketplace/listings/[id] */
export interface AdminModerationRequest {
  action: 'approve' | 'reject'
  rejectionReason?: string
}

/** Admin-facing listing row (includes pending items) */
export interface AdminListingRow {
  id: string
  title: string
  creatorId: string
  creatorName?: string
  creatorEmail?: string
  itemType: MarketplaceItemType
  priceUsd: number
  previewImages: string[]
  platformStats?: PlatformStats
  source: ListingSource
  status: MarketplaceItemStatus
  createdAt: string
  reportCount?: number
}

/** Body for POST /api/marketplace/listings */
export interface CreateListingRequest {
  itemType: MarketplaceItemType
  itemId: string // bit_id, collection_id, or avatar_id
  title: string
  description?: string
  priceUsd: number
  tags?: string[]
  source: ListingSource
  commercialUse?: boolean
  previewImages?: string[]
  /** Platform stats pre-computed client-side; server does sanity checks */
  platformStats: PlatformStats
  meshFingerprint?: string
}

/** Body for PATCH /api/marketplace/listings/[id] */
export interface UpdateListingRequest {
  title?: string
  description?: string
  priceUsd?: number
  tags?: string[]
  status?: 'delisted' // Only creators can delist (not approve)
}

/** Browse query params */
export interface BrowseQuery {
  page?: number
  limit?: number
  itemType?: MarketplaceItemType
  platform?: CompatiblePlatform
  minPrice?: number
  maxPrice?: number
  tags?: string[]
  source?: ListingSource
  sort?: 'newest' | 'popular' | 'price-asc' | 'price-desc' | 'rating'
  q?: string
}

/** Paginated browse result */
export interface BrowseResult {
  listings: MarketplaceListingCard[]
  total: number
  page: number
  limit: number
  hasMore: boolean
}

/** Creator dashboard summary */
export interface CreatorDashboard {
  activeListings: number
  totalSales: number
  totalRevenue: number
  pendingPayout: number
  recentSales: Array<{
    date: string
    count: number
    revenue: number
  }>
}
