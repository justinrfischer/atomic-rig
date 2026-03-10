/**
 * Marketplace Constants — single source of truth
 *
 * All display labels, filter options, and sort orders for the marketplace are
 * defined here. Import from this file in every consumer so that renaming a
 * label, adding a platform, or reordering sort options requires a single edit.
 *
 * Consumers:
 *  - app/marketplace/[id]/page.tsx
 *  - components/marketplace/MarketplaceFilters.tsx
 *  - components/marketplace/MarketplaceBrowseGrid.tsx
 *  - components/marketplace/MarketplaceListingCard.tsx
 *  - components/marketplace/PublishListingModal.tsx
 *  - components/marketplace/PurchaseCard.tsx
 *  - components/editor/LibraryStoreFilters.tsx
 *  - components/editor/BitLibrary.tsx
 */

import type { MarketplaceItemType, CompatiblePlatform, ListingSource } from '@/lib/types/marketplace'

// ---------------------------------------------------------------------------
// Item-type labels
// ---------------------------------------------------------------------------

/**
 * Long-form display labels — use in detail pages, modals, and forms.
 */
export const ITEM_TYPE_LABELS: Record<MarketplaceItemType, string> = {
  bit: 'Individual Bit',
  collection: 'Bit Collection',
  avatar: 'Full Avatar',
}

/**
 * Short display labels — use in cards, badge pills, and compact layouts.
 */
export const ITEM_TYPE_SHORT_LABELS: Record<MarketplaceItemType, string> = {
  bit: 'Bit',
  collection: 'Collection',
  avatar: 'Avatar',
}

// ---------------------------------------------------------------------------
// Filter pill options — for the public marketplace page / MarketplaceFilters
// ---------------------------------------------------------------------------

/**
 * Item-type filter pills (public marketplace browse, URL-param style).
 * Empty-string value = "no filter" / "All".
 */
export const MARKETPLACE_ITEM_TYPE_OPTIONS: ReadonlyArray<{
  value: MarketplaceItemType | ''
  label: string
}> = [
  { value: '', label: 'All' },
  { value: 'collection', label: 'Collections' },
  { value: 'bit', label: 'Individual Bits' },
  { value: 'avatar', label: 'Full Avatars' },
]

/**
 * Item-type filter pills for the in-editor store panel (component-state style).
 * 'all' value = "no filter"; no 'avatar' because the editor store only
 * surfaces bits and collections.
 */
export const STORE_ITEM_TYPE_OPTIONS: ReadonlyArray<{
  value: 'all' | 'bit' | 'collection'
  label: string
}> = [
  { value: 'all', label: 'All' },
  { value: 'bit', label: 'Bits' },
  { value: 'collection', label: 'Collections' },
]

// ---------------------------------------------------------------------------
// Compatible platforms
// ---------------------------------------------------------------------------

/**
 * All platform options with full labels, short labels, and tooltip detail.
 *
 * - `label`      — full platform name (e.g. "VRChat PC")
 * - `shortLabel` — compact name used in filter pill buttons (e.g. "Hi-Res")
 * - `detail`     — tooltip / help text shown beside the filter
 */
export const COMPATIBLE_PLATFORM_OPTIONS: ReadonlyArray<{
  value: CompatiblePlatform
  label: string
  shortLabel: string
  detail: string
}> = [
  {
    value: 'vrchat-pc',
    label: 'VRChat PC',
    shortLabel: 'Hi-Res',
    detail:
      'Higher polygon budget (≤70k tris). Suitable for VRChat PC, high-end viewers, and desktop platforms.',
  },
  {
    value: 'vrchat-quest',
    label: 'VRChat Quest',
    shortLabel: 'Lo-Res',
    detail:
      'Lower polygon budget (≤32k tris). Optimised for VRChat Quest, mobile, and low-end hardware.',
  },
  {
    value: 'generic',
    label: 'Generic',
    shortLabel: 'Generic',
    detail: 'Platform-agnostic. No specific polygon budget; compatible with any viewer.',
  },
]

// ---------------------------------------------------------------------------
// Sort options
// ---------------------------------------------------------------------------

/**
 * Sort options shared by the public marketplace filters and the in-editor
 * store panel.
 */
export const MARKETPLACE_SORT_OPTIONS: ReadonlyArray<{
  value: string
  label: string
}> = [
  { value: 'newest', label: 'Newest' },
  { value: 'popular', label: 'Most Popular' },
  { value: 'rating', label: 'Top Rated' },
  { value: 'price-asc', label: 'Price: Low → High' },
  { value: 'price-desc', label: 'Price: High → Low' },
]

// ---------------------------------------------------------------------------
// Listing source options
// ---------------------------------------------------------------------------

/**
 * Source filter options for the public marketplace page (URL-param style).
 * Empty-string value = "no filter" / "All".
 */
export const LISTING_SOURCE_OPTIONS: ReadonlyArray<{
  value: ListingSource | ''
  label: string
}> = [
  { value: '', label: 'All' },
  { value: 'hand-crafted', label: 'Hand-crafted' },
  { value: 'ai-generated', label: 'AI Generated' },
]

/**
 * Source filter options for the in-editor store panel (component-state style).
 * 'all' value = "no filter".
 */
export const STORE_SOURCE_OPTIONS: ReadonlyArray<{
  value: ListingSource | 'all'
  label: string
}> = [
  { value: 'all', label: 'All' },
  { value: 'hand-crafted', label: 'Hand-crafted' },
  { value: 'ai-generated', label: 'AI Generated' },
]
