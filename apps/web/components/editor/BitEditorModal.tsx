'use client'

import { useState, useEffect, useCallback, Component, type ReactNode } from 'react'
import { toast } from 'sonner'
import LabelPicker, { type LabelCategoryDef } from './LabelPicker'
import BitRotationPreview from './BitRotationPreview'
import StandaloneMaterialEditor from './StandaloneMaterialEditor'
import { bakeRotation, generateThumbnail, computeNormals, centerMeshPivot, setDefaultMaterial, readMaterialFromGlb } from '@/lib/bitUpload'
import { fetchGlbCached, evictGlbCache } from '@/lib/glbCache'
import { defaultChannels, type MaterialChannels } from '@/lib/materialTypes'

// ─── Types ────────────────────────────────────────────────────────────────────

interface BitEditorData {
  id: string
  name: string
  description: string | null
  labels: Record<string, string[]>
  thumbnail_path: string | null
  model_path: string
  signedModelUrl: string | null
  preferred_joint_types: string[]
  user_id: string
  isOwner: boolean
}

interface BitEditorModalProps {
  bitId: string | null
  onClose: () => void
  onSaved?: () => void
}

// ─── Error boundary for the 3-D canvas ───────────────────────────────────────

class PreviewErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    if (this.state.failed) {
      return (
        <div className="h-full flex items-center justify-center text-slate-400 text-xs bg-slate-900">
          Preview unavailable
        </div>
      )
    }
    return this.props.children
  }
}

// ─── Collapsible section ──────────────────────────────────────────────────────

function Section({
  title,
  defaultOpen = true,
  badge,
  children,
}: {
  title: string
  defaultOpen?: boolean
  badge?: string
  children: ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div className="border-b border-slate-100 last:border-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-slate-50/60 transition-colors"
      >
        <span className="text-xs font-semibold text-slate-600 uppercase tracking-wide">{title}</span>
        <div className="flex items-center gap-2">
          {badge && <span className="text-[10px] font-medium text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded-full">{badge}</span>}
          <svg
            className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
            fill="none" stroke="currentColor" viewBox="0 0 24 24"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
          </svg>
        </div>
      </button>
      {open && <div className="px-4 pb-4 space-y-3">{children}</div>}
    </div>
  )
}

// ─── Main modal ───────────────────────────────────────────────────────────────

export default function BitEditorModal({ bitId, onClose, onSaved }: BitEditorModalProps) {
  const [bit, setBit] = useState<BitEditorData | null>(null)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)

  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [labels, setLabels] = useState<Record<string, string[]>>({})
  const [labelCategories, setLabelCategories] = useState<LabelCategoryDef[]>([])

  const [euler, setEuler] = useState<[number, number, number]>([0, 0, 0])
  const [rotationDirty, setRotationDirty] = useState(false)

  // Single processed buffer — updated in-place by each eager geometry op (pivot, normals).
  // Operations compose: clicking "Repair Normals" after "Center Pivot" applies normals
  // to the already-centered buffer, not the original.
  const [processedModelBuffer, setProcessedModelBuffer] = useState<ArrayBuffer | null>(null)
  const [processedModelUrl, setProcessedModelUrl] = useState<string | null>(null)
  // Blob URL created from the cached ArrayBuffer — lets BitRotationPreview's
  // useGLTF load from a local blob instead of issuing a second network request.
  const [cachedModelBlobUrl, setCachedModelBlobUrl] = useState<string | null>(null)
  const [centering, setCentering] = useState(false)
  const [repairingNormals, setRepairingNormals] = useState(false)
  const [pivotApplied, setPivotApplied] = useState(false)
  const [normalsApplied, setNormalsApplied] = useState(false)

  const [materialChannels, setMaterialChannels] = useState<MaterialChannels>(() => defaultChannels(null))
  const [materialDirty, setMaterialDirty] = useState(false)

  const [pendingThumbnailBlob, setPendingThumbnailBlob] = useState<Blob | null>(null)
  const [pendingThumbnailUrl, setPendingThumbnailUrl] = useState<string | null>(null)
  const [recapturing, setRecapturing] = useState(false)

  // Load bit on open
  useEffect(() => {
    if (!bitId) { setBit(null); return }
    let cancelled = false
    setLoading(true)
    fetch(`/api/bits/${bitId}`)
      .then((r) => r.json())
      .then(async (data: BitEditorData) => {
        if (cancelled) return
        setBit(data)
        setName(data.name)
        setDescription(data.description ?? '')
        setLabels(data.labels ?? {})
        setEuler([0, 0, 0])
        setRotationDirty(false)
        setProcessedModelBuffer(null)
        setProcessedModelUrl((prev) => { if (prev) URL.revokeObjectURL(prev); return null })
        setCachedModelBlobUrl((prev) => { if (prev) URL.revokeObjectURL(prev); return null })
        setPivotApplied(false)
        setNormalsApplied(false)
        setMaterialDirty(false)
        setPendingThumbnailBlob(null)
        setPendingThumbnailUrl((prev) => { if (prev) URL.revokeObjectURL(prev); return null })

        try {
          const modelUrl = data.signedModelUrl ?? data.model_path
          const buf = await fetchGlbCached(modelUrl)
          if (!cancelled) {
            const blobUrl = URL.createObjectURL(new Blob([buf], { type: 'model/gltf-binary' }))
            setCachedModelBlobUrl((prev) => { if (prev) URL.revokeObjectURL(prev); return blobUrl })
          }
          const channels = await readMaterialFromGlb(buf)
          if (!cancelled) setMaterialChannels(channels)
        } catch (e) {
          if (!cancelled) {
            console.warn('BitEditorModal: material readback failed, using defaults', e)
            setMaterialChannels(defaultChannels(null))
          }
        }
      })
      .catch(() => { if (!cancelled) toast.error('Failed to load bit') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [bitId])

  // Fetch label categories
  useEffect(() => {
    if (!bitId) return
    fetch('/api/bit-labels')
      .then((r) => r.json())
      .then((data: { categories: LabelCategoryDef[] }) => setLabelCategories(data.categories ?? []))
      .catch(() => {})
  }, [bitId])

  // Revoke object URLs when they change
  useEffect(() => () => { if (pendingThumbnailUrl) URL.revokeObjectURL(pendingThumbnailUrl) }, [pendingThumbnailUrl])
  useEffect(() => () => { if (processedModelUrl) URL.revokeObjectURL(processedModelUrl) }, [processedModelUrl])
  useEffect(() => () => { if (cachedModelBlobUrl) URL.revokeObjectURL(cachedModelBlobUrl) }, [cachedModelBlobUrl])

  const handleEulerChange = useCallback((e: [number, number, number]) => {
    setEuler(e)
    setRotationDirty(e[0] !== 0 || e[1] !== 0 || e[2] !== 0)
  }, [])

  const handleMaterialChange = useCallback((ch: MaterialChannels) => {
    setMaterialChannels(ch)
    setMaterialDirty(true)
  }, [])

  const getBaseBuffer = useCallback(async (): Promise<ArrayBuffer> => {
    if (processedModelBuffer) return processedModelBuffer
    return fetchGlbCached(bit!.signedModelUrl ?? bit!.model_path)
  }, [bit, processedModelBuffer])

  async function applyGeometryOp(
    op: (buf: ArrayBuffer) => Promise<ArrayBuffer>,
    setBusy: (v: boolean) => void,
    onSuccess: () => void,
    errorMsg: string,
  ) {
    if (!bit) return
    setBusy(true)
    try {
      const buf = await op(await getBaseBuffer())
      setProcessedModelBuffer(buf)
      const url = URL.createObjectURL(new Blob([buf], { type: 'model/gltf-binary' }))
      setProcessedModelUrl((prev) => { if (prev) URL.revokeObjectURL(prev); return url })
      onSuccess()
    } catch {
      toast.error(errorMsg)
    } finally {
      setBusy(false)
    }
  }

  const handleCenterPivot = () =>
    applyGeometryOp(centerMeshPivot, setCentering, () => setPivotApplied(true), 'Center pivot failed')

  const handleRepairNormals = () =>
    applyGeometryOp(computeNormals, setRepairingNormals, () => setNormalsApplied(true), 'Normals repair failed')

  // Build the final model buffer on save.
  // processedModelBuffer already has centering + normals baked in — no need to re-run them.
  const applyModelPipeline = useCallback(async (): Promise<ArrayBuffer> => {
    let buf = await getBaseBuffer()
    if (rotationDirty) buf = await bakeRotation(buf, euler)
    if (materialDirty) buf = await setDefaultMaterial(buf, materialChannels)
    return buf
  }, [getBaseBuffer, rotationDirty, euler, materialDirty, materialChannels])

  const handleRecapture = async () => {
    if (!bit) return
    setRecapturing(true)
    try {
      const buf = await applyModelPipeline()
      const blob = await generateThumbnail(buf)
      setPendingThumbnailBlob(blob)
      setPendingThumbnailUrl(URL.createObjectURL(blob))
    } catch {
      toast.error('Thumbnail capture failed')
    } finally {
      setRecapturing(false)
    }
  }

  const handleSave = async () => {
    if (!bit || !bit.isOwner) return
    setSaving(true)
    try {
      const fd = new FormData()
      fd.append('name', name)
      fd.append('description', description)
      fd.append('labels', JSON.stringify(labels))

      const modelChanged = !!processedModelBuffer || rotationDirty || materialDirty
      if (modelChanged) {
        const buf = await applyModelPipeline()
        fd.append('model', new File([buf], 'model.glb', { type: 'model/gltf-binary' }))
        if (!pendingThumbnailBlob) {
          const thumbBlob = await generateThumbnail(buf)
          fd.append('thumbnail', new File([thumbBlob], 'thumbnail.jpg', { type: 'image/jpeg' }))
        }
      }
      if (pendingThumbnailBlob) {
        fd.append('thumbnail', new File([pendingThumbnailBlob], 'thumbnail.jpg', { type: 'image/jpeg' }))
      }

      const res = await fetch(`/api/bits/${bit.id}`, { method: 'PATCH', body: fd })
      if (!res.ok) { const { error } = await res.json(); throw new Error(error ?? 'Save failed') }
      // Evict the cached buffer so the next open re-fetches the freshly-baked GLB
      evictGlbCache(bit.signedModelUrl ?? bit.model_path)
      toast.success('Bit saved')
      onSaved?.()
      onClose()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Save failed')
    } finally {
      setSaving(false)
    }
  }

  if (!bitId) return null

  const isOwner = bit?.isOwner ?? false
  const title = loading ? 'Loading…' : isOwner ? 'Edit Bit' : 'View Bit'
  const DEG = 180 / Math.PI

  // processedModelUrl (blob URL) reflects the latest geometry op result.
  // cachedModelBlobUrl is the blob created from the fetchGlbCached buffer —
  // keeps BitRotationPreview's useGLTF from issuing a second network request.
  const modelUrl = processedModelUrl ?? cachedModelBlobUrl ?? ''

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />

      {/* Modal shell — wide two-column card */}
      <div className="relative z-10 w-full max-w-5xl max-h-[90vh] flex flex-col rounded-3xl bg-white/95 backdrop-blur shadow-2xl shadow-blue-200/40 border border-blue-100/50 overflow-hidden">

        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 flex-shrink-0">
          <div className="flex items-center gap-3">
            <h2 className="text-lg font-semibold text-slate-800">{title}</h2>
            {bit && !isOwner && (
              <span className="text-xs bg-slate-100 text-slate-500 px-2 py-0.5 rounded-full">View only</span>
            )}
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 transition-colors">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Two-column body — min-h-0 so flex children can scroll */}
        <div className="flex-1 flex min-h-0">

          {/* Left: scrollable options */}
          <div className="w-80 flex-shrink-0 overflow-y-auto border-r border-slate-100">
            {loading && (
              <div className="flex items-center justify-center py-12 text-slate-400 text-sm">Loading…</div>
            )}

            {bit && (
              <>
                {/* Info */}
                <Section title="Info" defaultOpen>
                  <label className="block">
                    <span className="text-xs text-slate-500 font-medium">Name</span>
                    <input type="text" value={name} disabled={!isOwner} onChange={(e) => setName(e.target.value)}
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:border-blue-400 disabled:opacity-60 disabled:cursor-not-allowed bg-white" />
                  </label>
                  <label className="block">
                    <span className="text-xs text-slate-500 font-medium">Description</span>
                    <textarea value={description} disabled={!isOwner} onChange={(e) => setDescription(e.target.value)}
                      rows={3} className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:border-blue-400 disabled:opacity-60 disabled:cursor-not-allowed bg-white resize-none" />
                  </label>
                </Section>

                {/* Labels */}
                <Section title="Labels" defaultOpen={false}>
                  <LabelPicker categories={labelCategories} selected={labels}
                    onChange={(cat, vals) => setLabels((prev) => ({ ...prev, [cat]: vals }))}
                    disabled={!isOwner} />
                </Section>

                {/* Starter Rotation + Pivot */}
                <Section
                  title="Starter Rotation"
                  defaultOpen
                  badge={(rotationDirty || pivotApplied) ? 'modified' : undefined}
                >
                  <p className="text-xs text-slate-400 -mt-1">
                    Rotation and pivot are baked into the GLB — affects how auto-placement orients the bit.
                  </p>

                  {/* Euler inputs */}
                  <div className="grid grid-cols-3 gap-2">
                    {(['X', 'Y', 'Z'] as const).map((axis, i) => (
                      <label key={axis} className="flex flex-col gap-1">
                        <span className="text-xs text-slate-500 font-medium">{axis}</span>
                        <input
                          type="number"
                          disabled={!isOwner}
                          value={Math.round(euler[i] * DEG * 10) / 10}
                          onChange={(e) => {
                            const deg = parseFloat(e.target.value) || 0
                            const next = [...euler] as [number, number, number]
                            next[i] = deg / DEG
                            handleEulerChange(next)
                          }}
                          className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-400 disabled:opacity-50 disabled:cursor-not-allowed"
                          step={5}
                        />
                      </label>
                    ))}
                  </div>

                  {isOwner && rotationDirty && (
                    <button type="button" onClick={() => { setEuler([0, 0, 0]); setRotationDirty(false) }}
                      className="text-xs text-slate-400 hover:text-slate-600 transition-colors">
                      Reset rotation
                    </button>
                  )}

                  {isOwner && (
                    <button type="button" onClick={handleCenterPivot} disabled={centering || repairingNormals}
                      className="w-full px-4 py-2 text-sm rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 transition-colors disabled:opacity-50">
                      {centering ? 'Centering…' : pivotApplied ? 'Re-center around mesh center' : 'Position around mesh center'}
                    </button>
                  )}
                </Section>

                {/* Default Material */}
                {isOwner && (
                  <Section
                    title="Default Material"
                    defaultOpen={false}
                    badge={materialDirty ? 'modified' : undefined}
                  >
                    <p className="text-xs text-slate-400 -mt-1">
                      PBR values baked into the GLB. Preview updates live on the right.
                    </p>
                    <div className="rounded-2xl border border-blue-100/50 overflow-hidden -mx-1">
                      <StandaloneMaterialEditor value={materialChannels} onChange={handleMaterialChange} />
                    </div>
                  </Section>
                )}

                {/* Thumbnail */}
                <Section title="Thumbnail" defaultOpen={false}>
                  <div className="flex items-start gap-3">
                    <div className="w-20 h-20 rounded-2xl overflow-hidden bg-slate-100 flex-shrink-0">
                      {pendingThumbnailUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={pendingThumbnailUrl} alt="New thumbnail" className="w-full h-full object-cover" />
                      ) : bit.thumbnail_path ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={bit.thumbnail_path} alt="Current thumbnail" className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-slate-300 text-2xl">📦</div>
                      )}
                    </div>
                    {isOwner && (
                      <div className="space-y-1.5 pt-0.5">
                        <button type="button" onClick={handleRecapture} disabled={recapturing}
                          className="px-3 py-1.5 text-xs rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 transition-colors disabled:opacity-50">
                          {recapturing ? 'Capturing…' : 'Recapture'}
                        </button>
                        {pendingThumbnailUrl && (
                          <p className="text-[10px] text-emerald-600">Ready — will save on Save</p>
                        )}
                      </div>
                    )}
                  </div>
                </Section>

                {/* Normals Repair */}
                {isOwner && (
                  <Section title="Normals Repair" defaultOpen={false} badge={normalsApplied ? 'applied' : undefined}>
                    <p className="text-xs text-slate-400 -mt-1">
                      Recomputes vertex normals on the GLB — fixes shading artifacts on models with missing or corrupt normals.
                    </p>
                    <button type="button" onClick={handleRepairNormals} disabled={centering || repairingNormals}
                      className="w-full px-4 py-2 text-sm rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 transition-colors disabled:opacity-50">
                      {repairingNormals ? 'Repairing…' : normalsApplied ? 'Re-repair Normals' : 'Repair Normals'}
                    </button>
                  </Section>
                )}
              </>
            )}
          </div>

          {/* Right: preview canvas — fills remaining space */}
          <div className="flex-1 flex flex-col min-h-0 bg-slate-900">
            {bit && modelUrl ? (
              <PreviewErrorBoundary>
                <BitRotationPreview
                  modelUrl={modelUrl}
                  euler={euler}
                  onEulerChange={isOwner ? handleEulerChange : () => {}}
                  disabled={!isOwner}
                  material={materialDirty ? materialChannels : undefined}
                  showInputs={false}
                  style={{ flex: 1, minHeight: 0 }}
                />
              </PreviewErrorBoundary>
            ) : (
              <div className="flex-1 flex items-center justify-center text-slate-600 text-sm">
                {loading ? 'Loading…' : 'No preview'}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-slate-100 flex-shrink-0">
          <button type="button" onClick={onClose}
            className="px-5 py-2 text-sm rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 transition-colors">
            {isOwner ? 'Cancel' : 'Close'}
          </button>
          {isOwner && (
            <button type="button" onClick={handleSave} disabled={saving || loading}
              className="px-5 py-2 text-sm rounded-xl bg-blue-500 hover:bg-blue-600 text-white font-medium transition-colors disabled:opacity-50">
              {saving ? 'Saving…' : 'Save'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
