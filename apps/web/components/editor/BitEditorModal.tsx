'use client'

import { useState, useEffect, useCallback, Component, type ReactNode } from 'react'
import { toast } from 'sonner'
import LabelPicker, { type LabelCategoryDef } from './LabelPicker'
import BitRotationPreview from './BitRotationPreview'
import { bakeRotation, generateThumbnail, computeNormals, centerMeshPivot, setDefaultMaterial, type DefaultMaterialProps } from '@/lib/bitUpload'

function hexToRgb(hex: string): [number, number, number] {
  const r = parseInt(hex.slice(1, 3), 16) / 255
  const g = parseInt(hex.slice(3, 5), 16) / 255
  const b = parseInt(hex.slice(5, 7), 16) / 255
  return [r, g, b]
}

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

class RotationPreviewErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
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
  bitId: string | null      // null = closed
  onClose: () => void
  onSaved?: () => void      // called after a successful save
}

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

  const [pendingThumbnailBlob, setPendingThumbnailBlob] = useState<Blob | null>(null)
  const [pendingThumbnailUrl, setPendingThumbnailUrl] = useState<string | null>(null)
  const [recapturing, setRecapturing] = useState(false)

  const [pivotCentered, setPivotCentered] = useState(false)

  const [matColor, setMatColor] = useState('#ffffff')
  const [matRoughness, setMatRoughness] = useState(0.5)
  const [matMetalness, setMatMetalness] = useState(0.0)
  const [materialDirty, setMaterialDirty] = useState(false)

  const [normalsRepaired, setNormalsRepaired] = useState(false)
  const [repairingNormals, setRepairingNormals] = useState(false)

  useEffect(() => {
    if (!bitId) {
      setBit(null)
      return
    }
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
        setPivotCentered(false)
        setMatColor('#ffffff')
        setMatRoughness(0.5)
        setMatMetalness(0.0)
        setMaterialDirty(false)
        setPendingThumbnailBlob(null)
        setPendingThumbnailUrl(null)
        setNormalsRepaired(false)
      })
      .catch(() => toast.error('Failed to load bit'))
      .finally(() => setLoading(false))
  }, [bitId])

  useEffect(() => {
    if (!bitId) return
    fetch('/api/bit-labels')
      .then((r) => r.json())
      .then((data: { categories: LabelCategoryDef[] }) => setLabelCategories(data.categories ?? []))
      .catch(() => {})
  }, [bitId])

  useEffect(() => {
    return () => {
      if (pendingThumbnailUrl) URL.revokeObjectURL(pendingThumbnailUrl)
    }
  }, [pendingThumbnailUrl])

  const handleEulerChange = useCallback((e: [number, number, number]) => {
    setEuler(e)
    setRotationDirty(e[0] !== 0 || e[1] !== 0 || e[2] !== 0)
  }, [])

  const handleResetRotation = () => {
    setEuler([0, 0, 0])
    setRotationDirty(false)
  }

  const applyModelPipeline = async (modelBuffer: ArrayBuffer): Promise<ArrayBuffer> => {
    let buf = modelBuffer
    if (rotationDirty) buf = await bakeRotation(buf, euler)
    if (pivotCentered) buf = await centerMeshPivot(buf)
    if (normalsRepaired) buf = await computeNormals(buf)
    if (materialDirty) buf = await setDefaultMaterial(buf, { color: hexToRgb(matColor), roughness: matRoughness, metalness: matMetalness } satisfies DefaultMaterialProps)
    return buf
  }

  const handleRecapture = async () => {
    if (!bit) return
    setRecapturing(true)
    try {
      const modelResp = await fetch(bit.signedModelUrl ?? bit.model_path)
      const modelBuffer = await applyModelPipeline(await modelResp.arrayBuffer())
      const blob = await generateThumbnail(modelBuffer)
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

      if (rotationDirty || pivotCentered || normalsRepaired || materialDirty) {
        const modelResp = await fetch(bit.signedModelUrl ?? bit.model_path)
        const modelBuffer = await applyModelPipeline(await modelResp.arrayBuffer())
        fd.append('model', new File([modelBuffer], 'model.glb', { type: 'model/gltf-binary' }))

        if (!pendingThumbnailBlob) {
          const thumbBlob = await generateThumbnail(modelBuffer)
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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />

      <div className="relative z-10 w-full max-w-2xl max-h-[90vh] flex flex-col rounded-3xl bg-white/95 backdrop-blur shadow-2xl shadow-blue-200/40 border border-blue-100/50">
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

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-7">
          {loading && (
            <div className="flex items-center justify-center py-12 text-slate-400 text-sm">Loading…</div>
          )}

          {bit && (
            <>
              <section className="space-y-3">
                <h3 className="text-sm font-semibold text-slate-700 uppercase tracking-wide">Info</h3>
                <div className="space-y-2">
                  <label className="block">
                    <span className="text-xs text-slate-500 font-medium">Name</span>
                    <input
                      type="text"
                      value={name}
                      disabled={!isOwner}
                      onChange={(e) => setName(e.target.value)}
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:border-blue-400 disabled:opacity-60 disabled:cursor-not-allowed bg-white"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs text-slate-500 font-medium">Description</span>
                    <textarea
                      value={description}
                      disabled={!isOwner}
                      onChange={(e) => setDescription(e.target.value)}
                      rows={3}
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:border-blue-400 disabled:opacity-60 disabled:cursor-not-allowed bg-white resize-none"
                    />
                  </label>
                </div>
              </section>

              <section className="space-y-3">
                <h3 className="text-sm font-semibold text-slate-700 uppercase tracking-wide">Labels</h3>
                <LabelPicker
                  categories={labelCategories}
                  selected={labels}
                  onChange={(cat, vals) => setLabels((prev) => ({ ...prev, [cat]: vals }))}
                  disabled={!isOwner}
                />
              </section>

              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-700 uppercase tracking-wide">Starter Rotation</h3>
                  {isOwner && rotationDirty && (
                    <button
                      type="button"
                      onClick={handleResetRotation}
                      className="text-xs text-slate-400 hover:text-slate-600 transition-colors"
                    >
                      Reset
                    </button>
                  )}
                </div>
                <p className="text-xs text-slate-400">
                  Rotate to correct the canonical orientation baked into the GLB — this adjusts how auto-placement aligns the bit to the skeleton.
                </p>
                <RotationPreviewErrorBoundary>
                  <BitRotationPreview
                    modelUrl={bit.signedModelUrl ?? bit.model_path}
                    euler={euler}
                    onEulerChange={isOwner ? handleEulerChange : () => {}}
                    disabled={!isOwner}
                  />
                </RotationPreviewErrorBoundary>
              </section>

              {isOwner && (
                <section className="space-y-3">
                  <h3 className="text-sm font-semibold text-slate-700 uppercase tracking-wide">Pivot</h3>
                  <p className="text-xs text-slate-400">
                    Repositions mesh vertices so the bounding box center is at the GLB origin — fixes bits that auto-place off-center.
                  </p>
                  {pivotCentered ? (
                    <p className="text-xs text-emerald-600">Pivot will be centered on save</p>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setPivotCentered(true)}
                      className="px-4 py-2 text-sm rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 transition-colors"
                    >
                      Position around mesh center
                    </button>
                  )}
                </section>
              )}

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
                      <button
                        type="button"
                        onClick={handleRecapture}
                        disabled={recapturing}
                        className="px-4 py-2 text-sm rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 transition-colors disabled:opacity-50"
                      >
                        {recapturing ? 'Capturing…' : 'Recapture'}
                      </button>
                      {pendingThumbnailUrl && (
                        <p className="text-xs text-emerald-600">New thumbnail ready — will save on Save</p>
                      )}
                    </div>
                  )}
                </div>
              </section>

              {isOwner && (
                <section className="space-y-3">
                  <h3 className="text-sm font-semibold text-slate-700 uppercase tracking-wide">Default Material</h3>
                  <p className="text-xs text-slate-400">
                    PBR values baked into the GLB — applied as the starting material when the bit is first placed.
                  </p>
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-slate-500 font-medium">Base Color</span>
                      <input
                        type="color"
                        value={matColor}
                        onChange={(e) => { setMatColor(e.target.value); setMaterialDirty(true) }}
                        className="w-10 h-8 rounded-lg border border-slate-200 cursor-pointer p-0.5"
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between">
                        <span className="text-xs text-slate-500 font-medium">Roughness</span>
                        <span className="text-xs text-slate-400">{matRoughness.toFixed(2)}</span>
                      </div>
                      <input
                        type="range" min={0} max={1} step={0.01}
                        value={matRoughness}
                        onChange={(e) => { setMatRoughness(parseFloat(e.target.value)); setMaterialDirty(true) }}
                        className="w-full accent-blue-500"
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between">
                        <span className="text-xs text-slate-500 font-medium">Metalness</span>
                        <span className="text-xs text-slate-400">{matMetalness.toFixed(2)}</span>
                      </div>
                      <input
                        type="range" min={0} max={1} step={0.01}
                        value={matMetalness}
                        onChange={(e) => { setMatMetalness(parseFloat(e.target.value)); setMaterialDirty(true) }}
                        className="w-full accent-blue-500"
                      />
                    </div>
                  </div>
                  {materialDirty && (
                    <p className="text-xs text-amber-600">Material will be baked into the GLB on save</p>
                  )}
                </section>
              )}

              {isOwner && (
                <section className="space-y-3">
                  <h3 className="text-sm font-semibold text-slate-700 uppercase tracking-wide">Normals Repair</h3>
                  {normalsRepaired ? (
                    <p className="text-xs text-emerald-600">Normals repaired — will apply on save</p>
                  ) : (
                    <button
                      type="button"
                      onClick={handleRepairNormals}
                      disabled={repairingNormals}
                      className="px-4 py-2 text-sm rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 transition-colors disabled:opacity-50"
                    >
                      {repairingNormals ? 'Repairing…' : 'Repair Normals'}
                    </button>
                  )}
                </section>
              )}
            </>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 text-sm rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 transition-colors"
          >
            {isOwner ? 'Cancel' : 'Close'}
          </button>
          {isOwner && (
            <button
              type="button"
              onClick={handleSave}
              disabled={saving || loading}
              className="px-5 py-2 text-sm rounded-xl bg-blue-500 hover:bg-blue-600 text-white font-medium transition-colors disabled:opacity-50"
            >
              {saving ? 'Saving…' : 'Save'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
