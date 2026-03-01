'use client'

import { useState } from 'react'
import { useUser } from '@clerk/nextjs'
import { useRouter } from 'next/navigation'

interface BuyButtonProps {
  listingId: string
  priceUsd: number
  /** Pass true if the current user already owns this listing */
  alreadyOwned?: boolean
}

export default function BuyButton({ listingId, priceUsd, alreadyOwned = false }: BuyButtonProps) {
  const { isSignedIn } = useUser()
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleBuy() {
    if (!isSignedIn) {
      router.push('/sign-in?redirect_url=' + encodeURIComponent(window.location.href))
      return
    }

    setLoading(true)
    setError(null)

    try {
      const res = await fetch(`/api/marketplace/listings/${listingId}/purchase`, {
        method: 'POST',
      })

      const data = await res.json()

      if (!res.ok) {
        setError(data.error ?? 'Something went wrong. Please try again.')
        return
      }

      if (data.checkoutUrl) {
        window.location.href = data.checkoutUrl
      }
    } catch {
      setError('Network error. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  if (alreadyOwned) {
    return (
      <div className="flex items-center gap-2 w-full justify-center bg-emerald-50 border border-emerald-200 text-emerald-700 font-medium py-3 rounded-xl text-sm">
        <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        You own this item
      </div>
    )
  }

  return (
    <div className="space-y-2">
      <button
        onClick={handleBuy}
        disabled={loading}
        className="block w-full text-center bg-blue-600 hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed text-white font-semibold py-3 rounded-xl transition-colors"
      >
        {loading ? 'Redirecting to checkout…' : `Buy for $${priceUsd.toFixed(2)}`}
      </button>
      {error && (
        <p className="text-xs text-red-600 text-center">{error}</p>
      )}
    </div>
  )
}
