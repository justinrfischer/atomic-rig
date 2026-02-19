'use client'

import { useEffect, useState, useCallback } from 'react'
import { fetchGenerationHistory, type GenerationJob } from '@/lib/imageToModelService'
import { Loader2, Clock, CheckCircle, XCircle, AlertCircle, Plus } from 'lucide-react'
import { formatDistanceToNow } from 'date-fns'

interface GenerationHistoryProps {
  onSelectJob: (job: GenerationJob) => void
  onNewGeneration: () => void
}

export default function GenerationHistory({
  onSelectJob,
  onNewGeneration,
}: GenerationHistoryProps) {
  const [jobs, setJobs] = useState<GenerationJob[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [total, setTotal] = useState(0)

  const loadHistory = useCallback(async () => {
    setIsLoading(true)
    const result = await fetchGenerationHistory({ limit: 20 })
    if (result.success && result.jobs) {
      setJobs(result.jobs)
      setTotal(result.total || 0)
    }
    setIsLoading(false)
  }, [])

  useEffect(() => {
    loadHistory()
  }, [loadHistory])

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'completed':
        return <CheckCircle className="w-3 h-3 text-emerald-500" />
      case 'processing':
      case 'pending':
        return <Loader2 className="w-3 h-3 text-blue-500 animate-spin" />
      case 'failed':
        return <XCircle className="w-3 h-3 text-red-500" />
      default:
        return <AlertCircle className="w-3 h-3 text-slate-400" />
    }
  }

  const getStatusLabel = (status: string) => {
    switch (status) {
      case 'completed':
        return 'Done'
      case 'processing':
        return 'Processing'
      case 'pending':
        return 'Queued'
      case 'failed':
        return 'Failed'
      default:
        return status
    }
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-8">
        <Loader2 className="w-5 h-5 text-slate-400 animate-spin" />
      </div>
    )
  }

  if (jobs.length === 0) {
    return (
      <div className="text-center py-8 space-y-3">
        <p className="text-sm text-gray-500">No generations yet, human.</p>
        <button
          onClick={onNewGeneration}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 rounded-lg border border-blue-500/30 transition-colors"
        >
          <Plus className="w-4 h-4" />
          Create Your First 3D Model
        </button>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {/* New generation button */}
      <button
        onClick={onNewGeneration}
        className="w-full flex items-center justify-center gap-2 px-3 py-2 text-sm bg-blue-50/80 hover:bg-blue-100/50 text-blue-600 rounded-full border border-blue-200 transition-colors"
      >
        <Plus className="w-4 h-4" />
        New Generation
      </button>

      {/* Job grid */}
      <div className="grid grid-cols-3 gap-2">
        {jobs.map((job) => (
          <button
            key={job.id}
            onClick={() => job.status === 'completed' && onSelectJob(job)}
            disabled={job.status !== 'completed'}
            className={`group relative rounded-2xl overflow-hidden border transition-colors ${
              job.status === 'completed'
                ? 'border-blue-200 hover:border-blue-400 cursor-pointer'
                : 'border-slate-100 opacity-60 cursor-default'
            }`}
          >
            {/* Thumbnail */}
              <div className="aspect-square bg-slate-50 relative">
                {job.thumbnailUrl ? (
                  <img
                    src={job.thumbnailUrl}
                    alt={job.modelName || 'Generated model'}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                  {job.status === 'processing' || job.status === 'pending' ? (
                    <Loader2 className="w-5 h-5 text-slate-300 animate-spin" />
                  ) : (
                    <AlertCircle className="w-5 h-5 text-slate-200" />
                  )}
                </div>
              )}
            </div>

            {/* Info */}
            <div className="p-1.5">
              <p className="text-[10px] text-slate-600 truncate">
                {job.modelName || 'Untitled'}
              </p>
              <div className="flex items-center gap-1 mt-0.5">
                {getStatusIcon(job.status)}
                <span className="text-[9px] text-slate-400">
                  {job.createdAt
                    ? formatDistanceToNow(new Date(job.createdAt), { addSuffix: true })
                    : getStatusLabel(job.status)}
                </span>
              </div>
            </div>
          </button>
        ))}
      </div>

      {/* Total count */}
      {total > 20 && (
        <p className="text-xs text-slate-400 text-center">
          Showing 20 of {total} generations
        </p>
      )}

      {/* Hint */}
      <p className="text-[10px] text-slate-400 text-center">
        Click any completed model to preview &amp; place
      </p>
    </div>
  )
}
