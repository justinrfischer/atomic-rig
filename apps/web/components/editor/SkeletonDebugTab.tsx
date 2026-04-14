'use client'

/**
 * SkeletonDebugTab
 *
 * The "Skeleton" tab inside ExportQualityDebug.  Shows:
 *   - Left viewport: pre-export skeleton (pose + reference)
 *   - Right viewport: post-export skeleton (pose + reference)
 *   - Metrics table: per-bone drift with sortable columns and threshold controls
 *
 * All threshold changes recompute BoneDelta.isHighDrift live without re-running analysis.
 */

import { useState, useMemo, useRef } from 'react'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { SkeletonDebugCapture, BoneDelta, SkeletonQualityMetrics } from '@/lib/skeletonDebug'
import { computeSkeletonDeltas } from '@/lib/skeletonDebug'
import SkeletonDebugViewport from '@/components/three/SkeletonDebugViewport'

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface SkeletonDebugTabProps {
  capture: SkeletonDebugCapture
  /** Initial metrics (from the analysis run). Thresholds can be changed here live. */
  initialMetrics: SkeletonQualityMetrics
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

type SortKey = 'bone' | 'refPos' | 'refRot' | 'refScale' | 'posePos' | 'poseRot' | 'poseScale'

function fmt(meters: number): string {
  return (meters * 1000).toFixed(2) + 'mm'
}
function fmtDeg(deg: number): string {
  return deg.toFixed(2) + '°'
}
function fmtPct(pct: number): string {
  return pct.toFixed(2) + '%'
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function SkeletonDebugTab({ capture, initialMetrics }: SkeletonDebugTabProps) {
  // Live threshold controls — changing these recomputes deltas without re-running export
  const [thresholdPosM, setThresholdPosM] = useState(initialMetrics.thresholds.positionM * 1000) // stored as mm
  const [thresholdRotDeg, setThresholdRotDeg] = useState(initialMetrics.thresholds.rotationDeg)
  const [thresholdScalePct, setThresholdScalePct] = useState(initialMetrics.thresholds.scalePct)

  const thresholds = useMemo(
    () => ({
      positionM: thresholdPosM / 1000,
      rotationDeg: thresholdRotDeg,
      scalePct: thresholdScalePct,
    }),
    [thresholdPosM, thresholdRotDeg, thresholdScalePct]
  )

  // Recompute deltas when thresholds change
  const referenceDrift = useMemo(
    () => capture.preExportReference
      ? computeSkeletonDeltas(capture.preExportReference, capture.postExportReference, thresholds)
      : [],
    [capture, thresholds]
  )
  const poseDrift = useMemo(
    () => computeSkeletonDeltas(capture.preExportPose, capture.postExportPose, thresholds),
    [capture, thresholds]
  )

  const refPassRate = useMemo(
    () => (referenceDrift.length > 0
      ? (referenceDrift.filter((d) => !d.isHighDrift).length / referenceDrift.length) * 100
      : 100),
    [referenceDrift]
  )
  const posePassRate = useMemo(
    () => (poseDrift.length > 0
      ? (poseDrift.filter((d) => !d.isHighDrift).length / poseDrift.length) * 100
      : 100),
    [poseDrift]
  )

  // Maps for viewport markers
  const refDeltasMap = useMemo(
    () => new Map(referenceDrift.map((d) => [d.boneName, d])),
    [referenceDrift]
  )
  const poseDeltasMap = useMemo(
    () => new Map(poseDrift.map((d) => [d.boneName, d])),
    [poseDrift]
  )

  // Table sort
  const [sortKey, setSortKey] = useState<SortKey>('refPos')
  const [sortAsc, setSortAsc] = useState(false)

  const onSort = (key: SortKey) => {
    if (sortKey === key) setSortAsc((a) => !a)
    else { setSortKey(key); setSortAsc(false) }
  }

  // Build merged rows keyed by boneName
  const tableRows = useMemo(() => {
    const refMap = new Map(referenceDrift.map((d) => [d.boneName, d]))
    return poseDrift.map((pDelta) => ({
      boneName: pDelta.boneName,
      ref: refMap.get(pDelta.boneName) ?? null,
      pose: pDelta,
    }))
  }, [referenceDrift, poseDrift])

  const sortedRows = useMemo(() => {
    const mul = sortAsc ? 1 : -1
    return [...tableRows].sort((a, b) => {
      switch (sortKey) {
        case 'bone': return mul * a.boneName.localeCompare(b.boneName)
        case 'refPos': return mul * ((a.ref?.worldPositionDeltaM ?? 0) - (b.ref?.worldPositionDeltaM ?? 0))
        case 'refRot': return mul * ((a.ref?.worldRotationDeltaDeg ?? 0) - (b.ref?.worldRotationDeltaDeg ?? 0))
        case 'refScale': return mul * ((a.ref?.worldScaleDeltaPct ?? 0) - (b.ref?.worldScaleDeltaPct ?? 0))
        case 'posePos': return mul * (a.pose.worldPositionDeltaM - b.pose.worldPositionDeltaM)
        case 'poseRot': return mul * (a.pose.worldRotationDeltaDeg - b.pose.worldRotationDeltaDeg)
        case 'poseScale': return mul * (a.pose.worldScaleDeltaPct - b.pose.worldScaleDeltaPct)
        default: return 0
      }
    })
  }, [tableRows, sortKey, sortAsc])

  // Viewport display mode toggle (pre-export vs post-export vs both)
  const [shownMode, setShownMode] = useState<'pre' | 'post' | 'both'>('both')

  // Shared orbit controls ref for viewport camera sync
  const sharedControlsRef = useRef<OrbitControls | null>(null)

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  const thCol = (key: SortKey, label: string) => (
    <th
      onClick={() => onSort(key)}
      className="px-2 py-1 text-right cursor-pointer select-none hover:text-gray-200 whitespace-nowrap"
    >
      {label}
      {sortKey === key && (
        <span className="ml-0.5 text-blue-400">{sortAsc ? '↑' : '↓'}</span>
      )}
    </th>
  )

  const passColor = (rate: number) =>
    rate >= 99 ? 'text-green-400' : rate >= 90 ? 'text-amber-400' : 'text-red-400'

  const cellClass = (exceeds: boolean) =>
    exceeds ? 'bg-red-900/60 text-red-300' : 'text-gray-300'

  return (
    <div className="space-y-4">
      {/* Viewport mode toggle */}
      <div className="flex items-center gap-2">
        <span className="text-xs text-gray-500">Show:</span>
        <div className="flex rounded-lg overflow-hidden border border-gray-700 text-xs">
          {([
            { key: 'pre', label: 'Pre Export' },
            { key: 'post', label: 'Post Export' },
            { key: 'both', label: 'Both' },
          ] as const).map(({ key, label }) => (
            <button
              key={key}
              onClick={() => setShownMode(key)}
              className={`px-3 py-1.5 transition-colors ${
                shownMode === key
                  ? 'bg-blue-600 text-white'
                  : 'bg-gray-800 text-gray-400 hover:text-gray-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Two side-by-side viewports: left = Bind Pose / Rest Joints, right = Final Skel Joints */}
      <div className="grid grid-cols-2 gap-4">
        <SkeletonDebugViewport
          label={`BIND POSE / REST JOINTS — ${capture.format.toUpperCase()}`}
          preLabel="Live Bind Pose (boneInverses)"
          postLabel={capture.format === 'fbx'
            ? 'boneWorldMatricesNoScale → Lcl Translation'
            : 'boneInverses⁻¹ (GLB inverseBindMatrices)'}
          preSnapshot={capture.preExportReference ?? null}
          postSnapshot={capture.postExportReference}
          deltasMap={refDeltasMap}
          shownMode={shownMode}
          sharedControlsRef={sharedControlsRef}
          isLeader={true}
        />
        <SkeletonDebugViewport
          label={`FINAL SKEL JOINTS — ${capture.format.toUpperCase()}`}
          preLabel="Live Pose"
          postLabel={capture.format === 'fbx'
            ? 'boneWorldMatrices (vertex bake base)'
            : 'Post-export pose (Y-up, metres)'}
          preSnapshot={capture.preExportPose}
          postSnapshot={capture.postExportPose}
          deltasMap={poseDeltasMap}
          shownMode={shownMode}
          sharedControlsRef={sharedControlsRef}
          isLeader={false}
        />
      </div>

      {/* Metrics panel */}
      <div className="bg-gray-900 border border-gray-800 rounded-xl p-4">
        {/* Pass rate summary */}
        <div className="flex items-center gap-6 mb-3 flex-wrap">
          <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Bone Metrics</h3>
          <span className={`text-sm font-mono font-bold ${passColor(refPassRate)}`}>
            Bind Pose / Rest Joints: {refPassRate.toFixed(1)}% within threshold
          </span>
          <span className={`text-sm font-mono font-bold ${passColor(posePassRate)}`}>
            Final Skel Joints: {posePassRate.toFixed(1)}% within threshold
          </span>
        </div>

        {/* Threshold controls */}
        <div className="flex items-center gap-4 mb-3 flex-wrap text-xs text-gray-400">
          <span className="text-gray-500">Thresholds:</span>
          <label className="flex items-center gap-1">
            Pos
            <input
              type="number"
              value={thresholdPosM}
              onChange={(e) => setThresholdPosM(Math.max(0, parseFloat(e.target.value) || 0))}
              className="w-16 px-1 py-0.5 bg-gray-800 border border-gray-700 rounded text-white text-xs ml-1"
              step={0.1}
              min={0}
            />
            <span className="text-gray-600">mm</span>
          </label>
          <label className="flex items-center gap-1">
            Rot
            <input
              type="number"
              value={thresholdRotDeg}
              onChange={(e) => setThresholdRotDeg(Math.max(0, parseFloat(e.target.value) || 0))}
              className="w-16 px-1 py-0.5 bg-gray-800 border border-gray-700 rounded text-white text-xs ml-1"
              step={0.1}
              min={0}
            />
            <span className="text-gray-600">°</span>
          </label>
          <label className="flex items-center gap-1">
            Scale
            <input
              type="number"
              value={thresholdScalePct}
              onChange={(e) => setThresholdScalePct(Math.max(0, parseFloat(e.target.value) || 0))}
              className="w-16 px-1 py-0.5 bg-gray-800 border border-gray-700 rounded text-white text-xs ml-1"
              step={0.1}
              min={0}
            />
            <span className="text-gray-600">%</span>
          </label>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-xs font-mono border-collapse">
            <thead>
              <tr className="text-gray-500 border-b border-gray-800">
                {thCol('bone', 'Bone')}
                {thCol('refPos', 'Bind ΔPos')}
                {thCol('refRot', 'Bind ΔRot')}
                {thCol('refScale', 'Bind ΔScale')}
                {thCol('posePos', 'Skel ΔPos')}
                {thCol('poseRot', 'Skel ΔRot')}
                {thCol('poseScale', 'Skel ΔScale')}
              </tr>
            </thead>
            <tbody>
              {sortedRows.map(({ boneName, ref, pose }) => (
                <tr
                  key={boneName}
                  className="border-t border-gray-800 hover:bg-gray-800/30"
                >
                  <td className={`px-2 py-1 text-left ${
                    (ref?.isHighDrift || pose.isHighDrift) ? 'text-red-300 font-semibold' : 'text-gray-200'
                  } max-w-[140px] truncate`}>
                    {boneName}
                  </td>
                  {/* Ref deltas */}
                  <td className={`px-2 py-1 text-right ${ref ? cellClass(ref.worldPositionDeltaM > thresholds.positionM) : 'text-gray-600'}`}>
                    {ref ? fmt(ref.worldPositionDeltaM) : '—'}
                  </td>
                  <td className={`px-2 py-1 text-right ${ref ? cellClass(ref.worldRotationDeltaDeg > thresholds.rotationDeg) : 'text-gray-600'}`}>
                    {ref ? fmtDeg(ref.worldRotationDeltaDeg) : '—'}
                  </td>
                  <td className={`px-2 py-1 text-right ${ref ? cellClass(ref.worldScaleDeltaPct > thresholds.scalePct) : 'text-gray-600'}`}>
                    {ref ? fmtPct(ref.worldScaleDeltaPct) : '—'}
                  </td>
                  {/* Pose deltas */}
                  <td className={`px-2 py-1 text-right ${cellClass(pose.worldPositionDeltaM > thresholds.positionM)}`}>
                    {fmt(pose.worldPositionDeltaM)}
                  </td>
                  <td className={`px-2 py-1 text-right ${cellClass(pose.worldRotationDeltaDeg > thresholds.rotationDeg)}`}>
                    {fmtDeg(pose.worldRotationDeltaDeg)}
                  </td>
                  <td className={`px-2 py-1 text-right ${cellClass(pose.worldScaleDeltaPct > thresholds.scalePct)}`}>
                    {fmtPct(pose.worldScaleDeltaPct)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
