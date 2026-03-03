/**
 * API Route: Marketplace Reviews
 *
 * GET  /api/marketplace/reviews?listingId=<id>&page=<n>
 *   — Public; returns paginated approved reviews for a listing.
 *
 * POST /api/marketplace/reviews
 *   — Auth required; submit a review for a verified purchase.
 *   — One review per purchase (enforced by DB UNIQUE constraint on purchase_id).
 */

import { NextRequest, NextResponse } from 'next/server'
import { auth, clerkClient } from '@clerk/nextjs/server'
import { getSupabaseAdminAny as getSupabaseAdmin } from '@/lib/supabase'
import type {
  CreateReviewRequest,
  ListingReviewWithMeta,
  ReviewsResult,
} from '@/lib/types/marketplace'

const PAGE_SIZE = 10

// ---------------------------------------------------------------------------
// GET — paginated approved reviews
// ---------------------------------------------------------------------------

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const listingId = searchParams.get('listingId')
    const page = Math.max(1, parseInt(searchParams.get('page') ?? '1', 10))

    if (!listingId) {
      return NextResponse.json({ error: 'listingId is required' }, { status: 400 })
    }

    const supabase = getSupabaseAdmin()
    const offset = (page - 1) * PAGE_SIZE

    // Get approved reviews
    const { data, error, count } = await supabase
      .from('listing_reviews')
      .select(
        'id, listing_id, purchase_id, reviewer_id, rating, review_text, is_verified_purchase, moderation_status, created_at, updated_at',
        { count: 'exact' }
      )
      .eq('listing_id', listingId)
      .eq('moderation_status', 'approved')
      .order('created_at', { ascending: false })
      .range(offset, offset + PAGE_SIZE - 1)

    if (error) {
      console.error('[marketplace/reviews GET] Supabase error:', error)
      return NextResponse.json({ error: 'Failed to fetch reviews' }, { status: 500 })
    }

    const rows: any[] = data ?? []
    const total = count ?? 0

    // Enrich with reviewer display names from Clerk (batch)
    const reviewerIds = [...new Set(rows.map((r: any) => r.reviewer_id as string))]
    const reviewerMap: Record<string, { name: string; avatarUrl?: string }> = {}

    if (reviewerIds.length > 0) {
      try {
        const client = await clerkClient()
        await Promise.all(
          reviewerIds.map(async (id: string) => {
            try {
              const user = await client.users.getUser(id)
              reviewerMap[id] = {
                name: user.fullName ?? user.username ?? 'Anonymous',
                avatarUrl: user.imageUrl ?? undefined,
              }
            } catch {
              reviewerMap[id] = { name: 'Anonymous' }
            }
          })
        )
      } catch {
        // Non-fatal; skip reviewer enrichment
      }
    }

    const reviews: ListingReviewWithMeta[] = rows.map((r: any) => ({
      id: r.id,
      listingId: r.listing_id,
      purchaseId: r.purchase_id,
      reviewerId: r.reviewer_id,
      rating: r.rating,
      reviewText: r.review_text ?? undefined,
      isVerifiedPurchase: r.is_verified_purchase ?? false,
      moderationStatus: r.moderation_status,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      reviewerName: reviewerMap[r.reviewer_id]?.name,
      reviewerAvatarUrl: reviewerMap[r.reviewer_id]?.avatarUrl,
    }))

    const result: ReviewsResult = {
      reviews,
      total,
      page,
      hasMore: offset + rows.length < total,
    }

    return NextResponse.json(result)
  } catch (err) {
    console.error('[marketplace/reviews GET] Unexpected error:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// ---------------------------------------------------------------------------
// POST — submit a review
// ---------------------------------------------------------------------------

export async function POST(request: NextRequest) {
  try {
    const { userId } = await auth()
    if (!userId) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }

    const body: CreateReviewRequest = await request.json()
    const { listingId, purchaseId, rating, reviewText } = body

    // Basic validation
    if (!listingId || !purchaseId) {
      return NextResponse.json({ error: 'listingId and purchaseId are required' }, { status: 400 })
    }
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return NextResponse.json({ error: 'rating must be an integer between 1 and 5' }, { status: 400 })
    }

    const supabase = getSupabaseAdmin()

    // Verify purchase belongs to this user and is completed
    const { data: purchase, error: purchaseError } = await supabase
      .from('marketplace_purchases')
      .select('id, buyer_id, item_id, payment_status')
      .eq('id', purchaseId)
      .maybeSingle()

    if (purchaseError || !purchase) {
      return NextResponse.json({ error: 'Purchase not found' }, { status: 404 })
    }
    if (purchase.buyer_id !== userId) {
      return NextResponse.json({ error: 'You can only review your own purchases' }, { status: 403 })
    }
    if (purchase.payment_status !== 'completed') {
      return NextResponse.json({ error: 'Purchase is not completed' }, { status: 400 })
    }
    if (purchase.item_id !== listingId) {
      return NextResponse.json({ error: 'Purchase does not match listing' }, { status: 400 })
    }

    // Insert review (UNIQUE constraint on purchase_id prevents duplicates)
    const { data: review, error: insertError } = await supabase
      .from('listing_reviews')
      .insert({
        listing_id: listingId,
        purchase_id: purchaseId,
        reviewer_id: userId,
        rating,
        review_text: reviewText?.trim() || null,
        is_verified_purchase: true,
        moderation_status: 'approved', // Auto-approve; can add queue later
      })
      .select('id, listing_id, purchase_id, reviewer_id, rating, review_text, is_verified_purchase, moderation_status, created_at, updated_at')
      .single()

    if (insertError) {
      // Unique violation = already reviewed
      if (insertError.code === '23505') {
        return NextResponse.json({ error: 'You have already reviewed this purchase' }, { status: 409 })
      }
      console.error('[marketplace/reviews POST] Insert error:', insertError)
      return NextResponse.json({ error: 'Failed to submit review' }, { status: 500 })
    }

    const result: ListingReviewWithMeta = {
      id: review.id,
      listingId: review.listing_id,
      purchaseId: review.purchase_id,
      reviewerId: review.reviewer_id,
      rating: review.rating,
      reviewText: review.review_text ?? undefined,
      isVerifiedPurchase: review.is_verified_purchase,
      moderationStatus: review.moderation_status,
      createdAt: review.created_at,
      updatedAt: review.updated_at,
    }

    return NextResponse.json({ review: result }, { status: 201 })
  } catch (err) {
    console.error('[marketplace/reviews POST] Unexpected error:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
