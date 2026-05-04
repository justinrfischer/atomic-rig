'use client'

import { useState, useEffect, useCallback, Component, type ReactNode } from 'react'
import { toast } from 'sonner'
import LabelPicker, { type LabelCategoryDef } from './LabelPicker'
import BitRotationPreview from './BitRotationPreview'
import StandaloneMaterialEditor from './StandaloneMaterialEditor'
import { bakeRotation, generateThumbnail, computeNormals, centerMeshPivot, setDefaultMaterial } from '@/lib/bitUpload'
import { defaultChannels, type MaterialChannels } from '@/lib/materialTypes'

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

class PreviewErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    if (this.state.failed) {
      return (
        <div className="rounded-2xl bg-slate-900 flex items-center justify-center text-slate-400 text-xs" style={{ height: 320 }}>
          Preview unavailable
        </div>
      )
    }
    return this.props.children
  }
}

interface BitEditorModalProps {
  bitId: string | null
  onClose: () => void
  onSaved?: () => void
}

export default function BitEditorModal({ bitId, onClose, onSaved }: BitEditorModalProps) {
  const [bit, setBit] = useState<BitEditorData | null>(null)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)

  // Info
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [labels, setLabels] = useState<Record<string, string[]>>({})
  const [labelCategories, setLabelCategories] = useState<LabelCategoryDef[]>([])

  // Initial preview — rotation + pivot
  const [euler, setEuler] = useState<[number, number, number]>([0, 0, 0])
  const [rotationDirty, setRotationDirty] = useState(false)
  // When the user clicks "Position around mesh center", we immediately run the
  // centerMeshPivot operation, store the result, and show it in the preview canvas.
  const [centeredModelBuffer, setCenteredModelBuffer] = useState<ArrayBuffer | null>(null)
  const [centeredModelUrl, setCenteredModelUrl] = useState<string | null>(null)
  const [centering, setCentering] = useState(false)

  // Material
  const [materialChannels, setMaterialChannels] = useState<MaterialChannels>(() => defaultChannels(null))
  const [materialDirty, setMaterialDirty] = useState(false)

  // Thumbnail
  const [pendingThumbnailBlob, setPendingThumbnailBlob] = useState<Blob | null>(null)
  const [pendingThumbnailUrl, setPendingThumbnailUrl] = useState<string | null>(null)
  const [recapturing, setRecapturing] = useState(false)

  // Normals
  const [normalsRepaired, setNormalsRepaired] = useState(false)
  const [repairingNormals, setRepairingNormals] = useState(false)

  // Load bit data on open
  useEffect(() => {
    if (!bitId) { setBit(null); return }
    setLoading(true)
    fetch(`/api/bits/${bitId}`)
      .then((r) => r.json())
      .then((data: BitEditorData) => {
        setBit(data)
        setName(data.name)
        setDescription(data.description ?? '')
        setLabels(data.labels ?? {})
        setEuler([0, 0, 0])
        setRotationDirty(false)
        setCenteredModelBuffer(null)
        if (centeredModelUrl) { URL.revokeObjectURL(centeredModelUrl); setCenteredModelUrl(null) }
        setMaterialChannels(defaultChannels(null))
        setMaterialDirty(false)
        setPendingThumbnailBlob(null)
        setPendingThumbnailUrl(null)
        setNormalsRepaired(false)
      })
      .catch(() => toast.error('Failed to load bit'))
      .finally(() => setLoading(false))
  }, [bitId])

  // Fetch label categories
  useEffect(() => {
    if (!bitId) return
    fetch('/api/bit-labels')
      .then((r) => r.json())
      .then((data: { categories: LabelCategoryDef[] }) => setLabelCategories(data.categories ?? []))
      .catch(() => {})
  }, [bitId])

  // Revoke object URLs when they change or modal closes
  useEffect(() => {
    return () => { if (pendingThumbnailUrl) URL.revokeObjectURL(pendingThumbnailUrl) }
  }, [pendingThumbnailUrl])

  useEffect(() => {
    return () => { if (centeredModelUrl) URL.revokeObjectURL(centeredModelUrl) }
  }, [centeredModelUrl])

  const handleEulerChange = useCallback((e: [number, number, number]) => {
    setEuler(e)
    setRotationDirty(e[0] !== 0 || e[1] !== 0 || e[2] !== 0)
  }, [])

  const handleMaterialChange = useCallback((ch: MaterialChannels) => {
    setMaterialChannels(ch)
    setMaterialDirty(true)
  }, [])

  // Immediately run centerMeshPivot, store the result, and update the preview URL
  const handleCenterPivot = async () => {
    if (!bit || centering) return
    setCentering(true)
    try {
      const src = centeredModelBuffer ?? await fetch(bit.signedModelUrl ?? bit.model_path).then((r) => r.arrayBuffer())
      const buf = await centerMeshPivot(src)
      setCenteredModelBuffer(buf)
      const url = URL.createObjectURL(new Blob([buf], { type: 'model/gltf-binary' }))
      if (centeredModelUrl) URL.revokeObjectURL(centeredModelUrl)
      setCenteredModelUrl(url)
    } catch {
      toast.error('Center pivot failed')
    } finally {
      setCentering(false)
    }
  }

  // Compose all pending geometry/material transforms.
  // Uses centeredModelBuffer as the base if the user already applied pivot-centering
  // (avoids re-fetching and re-running the operation on save).
  const applyModelPipeline = useCallback(async (): Promise<ArrayBuffer> => {
    let buf: ArrayBuffer
    if (centeredModelBuffer) {
      buf = centeredModelBuffer
    } else {
      const resp = await fetch(bit!.signedModelUrl ?? bit!.model_path)
      buf = await resp.arrayBuffer()
    }
    if (rotationDirty) buf = await bakeRotation(buf, euler)
    if (normalsRepaired) buf = await computeNormals(buf)
    if (materialDirty) buf = await setDefaultMaterial(buf, materialChannels)
    return buf
  }, [bit, centeredModelBuffer, rotationDirty, euler, normalsRepaired, materialDirty, materialChannels])

  const handleRecapture = async () => {
    if (!bit) return
    setRecapturing(true)
    try {
      const buf = await applyModelPipeline()
      const blob = await generateThumbnail(buf)
      setPendingThumbnailBlob(blob)
      if (pendingThumbnailUrl) URL.revokeObjectURL(pendingThumbnailUrl)
      setPendingThumbnailUrl(URL.createObjectURL(blob))
    } catch {
      toast.error('Thumbnail capture failed')
    } finally {
      setRecapturing(false)
    }
  }

  const handleRepairNormals = async () => {
    setRepairingNormals(true)
    try {
      setNormalsRepaired(true)
      toast.success('Normals will be repaired on save')
    } finally {
      setRepairingNormals(false)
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

      const modelChanged = !!centeredModelBuffer || rotationDirty || normalsRepaired || materialDirty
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
      if (!res.ok) {
        const { error } = await res.json()
        throw new Error(error ?? 'Save failed')
      }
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
  // centeredModelUrl (blob URL) takes priority so the pivot result is shown immediately
  const modelUrl = centeredModelUrl ?? bit?.signedModelUrl ?? bit?.model_path ?? ''

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />

      <div className="relative z-10 w-full max-w-2xl max-h-[90vh] flex flex-col rounded-3xl bg-white/95 backdrop-blur shadow-2xl shadow-blue-200/40 border border-blue-100/50">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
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

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-7">
          {loading && (
            <div className="flex items-center justify-center py-12 text-slate-400 text-sm">Loading…</div>
          )}

          {bit && (
            <>
              {/* Info */}
              <section className="space-y-3">
                <h3 className="text-sm font-semibold text-slate-700 uppercase tracking-wide">Info</h3>
                <div className="space-y-2">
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
                </div>
              </section>

              {/* Labels */}
              <section className="space-y-3">
                <h3 className="text-sm font-semibold text-slate-700 uppercase tracking-wide">Labels</h3>
                <LabelPicker
                  categories={labelCategories}
                  selected={labels}
                  onChange={(cat, vals) => setLabels((prev) => ({ ...prev, [cat]: vals }))}
                  disabled={!isOwner}
                />
              </section>

              {/* Initial Preview — rotation + pivot */}
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-700 uppercase tracking-wide">Initial Preview</h3>
                  {isOwner && rotationDirty && (
                    <button type="button" onClick={() => { setEuler([0, 0, 0]); setRotationDirty(false) }}
                      className="text-xs text-slate-400 hover:text-slate-600 transition-colors">
                      Reset rotation
                    </button>
                  )}
                </div>
                <p className="text-xs text-slate-400">
                  Adjust the starter orientation and pivot — these are baked into the GLB and affect how auto-placement positions the bit on the skeleton.
                </p>
                <PreviewErrorBoundary>
                  {modelUrl && (
                    <BitRotationPreview
                      modelUrl={modelUrl}
                      euler={euler}
                      onEulerChange={isOwner ? handleEulerChange : () => {}}
                      disabled={!isOwner}
                      material={materialDirty ? materialChannels : undefined}
                    />
                  )}
                </PreviewErrorBoundary>
                {isOwner && (
                  <button type="button" onClick={handleCenterPivot} disabled={centering}
                    className="px-4 py-2 text-sm rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 transition-colors disabled:opacity-50">
                    {centering ? 'Centering…' : centeredModelUrl ? 'Re-center around mesh center' : 'Position around mesh center'}
                  </button>
                )}
              </section>

              {/* Default Material */}
              {isOwner && (
                <section className="space-y-3">
                  <h3 className="text-sm font-semibold text-slate-700 uppercase tracking-wide">Default Material</h3>
                  <p className="text-xs text-slate-400">
                    PBR values baked into the GLB — applied as the starting material when the bit is first placed. Preview updates live above.
                  </p>
                  <div className="rounded-2xl border border-blue-100/50 overflow-hidden">
                    <StandaloneMaterialEditor value={materialChannels} onChange={handleMaterialChange} />
                  </div>
                  {materialDirty && (
                    <p className="text-xs text-amber-600">Material will be baked into the GLB on save</p>
                  )}
                </section>
              )}

              {/* Thumbnail */}
              <section className="space-y-3">
                <h3 className="text-sm font-semibold text-slate-700 uppercase tracking-wide">Thumbnail</h3>
                <div className="flex items-start gap-4">
                  <div className="w-24 h-24 rounded-2xl overflow-hidden bg-slate-100 flex-shrink-0">
                    {pendingThumbnailUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={pendingThumbnailUrl} alt="New thumbnail" className="w-full h-full object-cover" />
                    ) : bit.thumbnail_path ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={bit.thumbnail_path} alt="Current thumbnail" className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-slate-300 text-3xl">📦</div>
                    )}
                  </div>
                  {isOwner && (
                    <div className="space-y-2 pt-1">
                      <button type="button" onClick={handleRecapture} disabled={recapturing}
                        className="px-4 py-2 text-sm rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 transition-colors disabled:opacity-50">
                        {recapturing ? 'Capturing…' : 'Recapture'}
                      </button>
                      {pendingThumbnailUrl && (
                        <p className="text-xs text-emerald-600">New thumbnail ready — will save on Save</p>
                      )}
                    </div>
                  )}
                </div>
              </section>

              {/* Normals Repair */}
              {isOwner && (
                <section className="space-y-3">
                  <h3 className="text-sm font-semibold text-slate-700 uppercase tracking-wide">Normals Repair</h3>
                  {normalsRepaired ? (
                    <p className="text-xs text-emerald-600">Normals repaired — will apply on save</p>
                  ) : (
                    <button type="button" onClick={handleRepairNormals} disabled={repairingNormals}
                      className="px-4 py-2 text-sm rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 transition-colors disabled:opacity-50">
                      {repairingNormals ? 'Repairing…' : 'Repair Normals'}
                    </button>
                  )}
                </section>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-slate-100">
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
