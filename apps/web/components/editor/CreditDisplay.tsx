'use client'

import { useCredits } from '@/lib/hooks/useCredits'
import { purchaseCredits, claimFreeTrial } from '@/lib/imageToModelService'
import { getAllCreditPacks } from '@/lib/creditManager'
import { useState } from 'react'
import { toast } from 'sonner'
import { Coins, Sparkles, Loader2 } from 'lucide-react'

interface CreditDisplayProps {
  onCreditsChanged?: () => void
}

export default function CreditDisplay({ onCreditsChanged }: CreditDisplayProps) {
  const { balance, isLoading, hasCredits, refresh } = useCredits({ pollIntervalMs: 0 })
  const [showPacks, setShowPacks] = useState(false)
  const [purchasing, setPurchasing] = useState<string | null>(null)
  const [claimingTrial, setClaimingTrial] = useState(false)

  const packs = getAllCreditPacks()

  const handlePurchase = async (packId: string) => {
    setPurchasing(packId)
    try {
      const result = await purchaseCredits(packId)
      if (result.success && result.checkoutUrl) {
        window.open(result.checkoutUrl, '_blank')
      } else {
        toast.error(result.error || 'Purchase failed')
      }
    } catch {
      toast.error('Failed to start purchase')
    } finally {
      setPurchasing(null)
    }
  }

  const handleClaimTrial = async () => {
    setClaimingTrial(true)
    try {
      const result = await claimFreeTrial()
      if (result.success) {
        toast.success(`🤖 ${result.creditsGranted} free credits granted, human!`)
        refresh()
        onCreditsChanged?.()
      } else {
        toast.error(result.error || 'Trial already claimed')
      }
    } catch {
      toast.error('Failed to claim trial')
    } finally {
      setClaimingTrial(false)
    }
  }

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 text-slate-400 text-sm">
        <Loader2 className="w-3 h-3 animate-spin" />
        <span>Loading credits...</span>
      </div>
    )
  }

  return (
    <div className="space-y-2">
      {/* Credit balance */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Coins className="w-4 h-4 text-amber-400" />
          <span className="text-sm text-slate-600">
            <span className="font-semibold text-slate-800">{balance?.remaining ?? 0}</span> credits
          </span>
        </div>
        <button
          onClick={() => setShowPacks(!showPacks)}
          className="text-xs text-blue-500 hover:text-blue-600 transition-colors"
        >
          {showPacks ? 'Hide' : 'Buy More'}
        </button>
      </div>

      {/* Free trial */}
      {balance && !balance.freeTrialUsed && !hasCredits && (
        <button
          onClick={handleClaimTrial}
          disabled={claimingTrial}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 bg-blue-50/80 hover:bg-blue-100/50 text-blue-600 text-sm rounded-full border border-blue-200 transition-colors disabled:opacity-50"
        >
          {claimingTrial ? (
            <Loader2 className="w-3 h-3 animate-spin" />
          ) : (
            <Sparkles className="w-3 h-3" />
          )}
          Claim 3 Free Generations
        </button>
      )}

      {/* Credit packs */}
      {showPacks && (
        <div className="space-y-2 pt-2 border-t border-blue-100/40">
          {packs.map((pack) => (
            <button
              key={pack.id}
              onClick={() => handlePurchase(pack.id)}
              disabled={!!purchasing}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border text-sm transition-colors disabled:opacity-50 ${
                'recommended' in pack && pack.recommended
                  ? 'bg-blue-50/80 border-blue-200 hover:bg-blue-100 text-blue-700'
                  : 'bg-white/60 border-blue-100 hover:bg-blue-50 text-slate-700'
              }`}
            >
              <div className="text-left">
                <div className="font-medium">
                  {pack.name}
                  {'recommended' in pack && pack.recommended && (
                    <span className="ml-2 text-[10px] bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded-full uppercase">
                      Best Value
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-400">
                  {pack.credits} credits · ${pack.pricePerGeneration.toFixed(2)} each
                </div>
              </div>
              <div className="font-semibold">
                {purchasing === pack.id ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  `$${pack.priceUsd}`
                )}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
