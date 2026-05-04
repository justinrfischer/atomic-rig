'use client'

import { useState } from 'react'
import { useAvatarStore, type BitInstance } from '@/lib/avatarStore'
import { toast } from 'sonner'

interface UnpurchasedBitsModalProps {
  /** Called when the user successfully purchases all items or chooses to remove them */
  onSaveReady: () => void
  /** Called when the user cancels the modal without saving */
  onCancel: () => void
}

export default function UnpurchasedBitsModal({ onSaveReady, onCancel }: UnpurchasedBitsModalProps) {
  const placedBits = useAvatarStore(s => s.placedBits)
  const removeBit = useAvatarStore(s => s.removeBit)
  const markMarketplaceBitsPurchased = useAvatarStore(s => s.markMarketplaceBitsPurchased)

  const unpurchased: BitInstance[] = placedBits.filter(b => b.marketplaceItemId && !b.isPurchased)

  const total = unpurchased.reduce((sum, b) => sum + (b.marketplacePriceUsd ?? 0), 0)
  const [isPurchasing, setIsPurchasing] = useState(false)

  const handlePurchaseAll = async () => {
    setIsPurchasing(true)
    try {
      // Build a list of unique item IDs to purchase (a user may have placed the same listing twice)
      const uniqueItemIds = [...new Set(unpurchased.map(b => b.marketplaceItemId!))]

      // For each unique item, call the purchase endpoint
      // In a production flow these would be batched or handled via a Stripe multi-line checkout.
      // For now, we redirect to Stripe Checkout for the first item and handle others via webhooks.
      // Simplified: open the marketplace purchase flow in a new tab for each item.
      if (uniqueItemIds.length === 1) {
        const itemId = uniqueItemIds[0]
        const res = await fetch(`/api/marketplace/listings/${itemId}/purchase`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ successUrl: window.location.href, cancelUrl: window.location.href }),
        })
        if (!res.ok) {
          const err = await res.json()
          throw new Error(err.error ?? 'Purchase failed')
        }
        const { checkoutUrl } = await res.json()
        if (checkoutUrl) {
          // Open Stripe checkout — the webhook will mark purchases complete on return
          window.open(checkoutUrl, '_blank', 'noopener,noreferrer')
          return
        }
      } else {
        // Multiple distinct items: open the marketplace page for the user to purchase
        toast.info('Multiple items to purchase', {
          description: 'Opening the marketplace so you can complete your purchases.',
        })
        window.open('/marketplace', '_blank')
        return
      }
    } catch (err) {
      toast.error('Purchase failed', { description: err instanceof Error ? err.message : 'Unknown error' })
    } finally {
      setIsPurchasing(false)
    }
  }

  const handleRemoveAndSave = () => {
    // Remove all unpurchased marketplace bits from the avatar, then allow save
    for (const bit of unpurchased) {
      removeBit(bit.id)
    }
    toast(`Removed ${unpurchased.length} unpurchased item${unpurchased.length !== 1 ? 's' : ''}`)
    onSaveReady()
  }

  return (
    <div className="absolute inset-0 z-50 flex items-end justify-center">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={onCancel} />

      {/* Sheet */}
      <div className="relative z-10 w-full bg-white rounded-t-3xl shadow-2xl max-h-[90%] flex flex-col">
        {/* Handle */}
        <div className="flex justify-center pt-3 pb-1 flex-shrink-0">
          <div className="w-10 h-1 bg-slate-200 rounded-full" />
        </div>

        {/* Header */}
        <div className="px-5 pb-3 flex-shrink-0">
          <h2 className="text-sm font-bold text-slate-800">Unpurchased Bits</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Your avatar includes {unpurchased.length} item{unpurchased.length !== 1 ? 's' : ''} that {unpurchased.length !== 1 ? 'haven\'t' : 'hasn\'t'} been purchased yet.
          </p>
        </div>

        {/* Items list */}
        <div className="flex-1 overflow-y-auto px-5 space-y-2 pb-2">
          {unpurchased.map(bit => (
            <div
              key={bit.id}
              className="flex items-center gap-3 p-3 rounded-2xl border border-slate-100 bg-slate-50/80"
            >
              {/* Thumbnail */}
              <div className="w-12 h-12 rounded-xl overflow-hidden flex-shrink-0 bg-slate-200">
                {bit.marketplacePreviewImage ? (
                  <img
                    src={bit.marketplacePreviewImage}
                    alt={bit.marketplaceTitle}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-xl">📦</div>
                )}
              </div>

              {/* Info */}
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-slate-700 truncate">{bit.marketplaceTitle ?? 'Marketplace bit'}</p>
                <p className="text-[10px] text-slate-400">
                  {bit.marketplacePriceUsd === 0 ? 'Free' : `$${(bit.marketplacePriceUsd ?? 0).toFixed(2)}`}
                </p>
              </div>
            </div>
          ))}
        </div>

        {/* Actions */}
        <div className="px-5 pb-6 pt-3 flex-shrink-0 space-y-2">
          <button
            onClick={handlePurchaseAll}
            disabled={isPurchasing}
            className="w-full py-3 rounded-2xl text-sm font-bold text-white bg-blue-500 hover:bg-blue-600 disabled:opacity-60 transition-colors"
          >
            {isPurchasing
              ? 'Redirecting to checkout…'
              : total > 0
              ? `Purchase All — $${total.toFixed(2)}`
              : 'Complete Purchase'}
          </button>

          <button
            onClick={handleRemoveAndSave}
            className="w-full py-3 rounded-2xl text-sm font-semibold text-slate-600 border border-slate-200 hover:bg-slate-50 transition-colors"
          >
            Remove them &amp; Save
          </button>

          <button
            onClick={onCancel}
            className="w-full py-2.5 text-xs text-slate-400 hover:text-slate-600 transition-colors"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  )
}
