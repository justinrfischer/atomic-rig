'use client'

import { useEffect } from 'react'

/**
 * Emits a localStorage event so that the editor (BitLibrary) can reload
 * purchased bits/collections without a full page refresh.
 *
 * Usage: mount inside the listing detail page when `purchased=true`.
 */
export default function PurchaseBroadcast({ listingId }: { listingId: string }) {
  useEffect(() => {
    try {
      localStorage.setItem(
        'atomicrig_purchase_broadcast',
        JSON.stringify({ ts: Date.now(), listingId })
      )
    } catch {
      // localStorage may be unavailable in certain browser modes — non-fatal
    }
  }, [listingId])

  return null
}
