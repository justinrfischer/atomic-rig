/**
 * Bit Upload Modal Component
 * 
 * Provides UI for uploading custom .glb bit models with metadata.
 * Features drag-drop, form fields, progress tracking, and robot-themed messages.
 */

'use client'

import { useState, useRef, useEffect } from 'react'
import { toast } from 'sonner'
import { BODY_REGIONS } from '@/lib/constants/bodyRegions'
import type { NormalsCheckResult } from '@/lib/bitUpload'

// ============================================
// Types
// ============================================

interface BitUploadModalProps {
  open: boolean
  onClose: () => void
  onSuccess: (bitId: string) => void
  preloadedFile?: File | null
}

interface FormData {
  name: string
  description: string
  category: string
  customCategory: string
  tags: string
  preferredJointTypes: string[]
}

// ============================================
// Constants
// ============================================

// Body-region categories are derived from the shared BODY_REGIONS constant so
// adding a new region (e.g. 'Wings') only requires one edit in bodyRegions.ts.
// Non-body-region upload types are appended below.
const CATEGORIES = [
  ...BODY_REGIONS.filter(r => r.label !== 'All').map(r => r.label as string),
  'Weapons',
  'Accessories',
  'Other',
]

const JOINT_TYPES_GROUPED = {
  Head: ['HeadTop', 'HeadFront', 'HeadBack', 'HeadLeft', 'HeadRight'],
  Torso: ['TorsoTop', 'TorsoBottom', 'TorsoFront', 'TorsoBack', 'TorsoLeft', 'TorsoRight'],
  Limbs: ['LeftShoulder', 'LeftElbow', 'RightShoulder', 'RightElbow', 'LeftHip', 'LeftKnee', 'RightHip', 'RightKnee'],
  Hands: ['LeftWrist', 'RightWrist'],
  Digits: ['LeftThumb', 'LeftIndex', 'LeftMiddle', 'LeftRing', 'LeftPinky', 'RightThumb', 'RightIndex', 'RightMiddle', 'RightRing', 'RightPinky'],
  Feet: ['LeftAnkle', 'RightAnkle']
}

const ROBOT_MESSAGES = [
  "⚙️ Scanning servo motors...",
  "🔩 Calibrating joint angles...",
  "🔨 Welding armor plates...",
  "✨ Applying rust-proof coating...",
  "💾 Installing micro-processors...",
  "🔋 Charging power cells...",
  "🎨 Polishing chrome finish...",
  "🤖 Testing hydraulic systems...",
  "🔒 Encrypting AI core...",
  "🚀 Deploying to assembly line..."
]

// ============================================
// Component
// ============================================

export default function BitUploadModal({
  open,
  onClose,
  onSuccess,
  preloadedFile = null
}: BitUploadModalProps) {
  const [file, setFile] = useState<File | null>(preloadedFile)
  const [uploading, setUploading] = useState(false)
  const [progress, setProgress] = useState(0)
  const [statusMessage, setStatusMessage] = useState('')
  const [isDragging, setIsDragging] = useState(false)
  const [normalsStatus, setNormalsStatus] = useState<NormalsCheckResult | null>(null)
  const [normalsChecking, setNormalsChecking] = useState(false)
  const [normalsFixing, setNormalsFixing] = useState(false)
  const [fixedFile, setFixedFile] = useState<File | null>(null)
  
  const [formData, setFormData] = useState<FormData>({
    name: '',
    description: '',
    category: 'Accessories',
    customCategory: '',
    tags: '',
    preferredJointTypes: []
  })
  
  const fileInputRef = useRef<HTMLInputElement>(null)
  const statusIntervalRef = useRef<NodeJS.Timeout | null>(null)
  
  // Update file and name when preloaded file changes
  useEffect(() => {
    if (preloadedFile) {
      setFile(preloadedFile)
      const nameWithoutExtension = preloadedFile.name.replace(/\.glb$/i, '')
      setFormData(prev => ({ ...prev, name: nameWithoutExtension }))
    }
  }, [preloadedFile])
  
  // Cleanup interval on unmount
  useEffect(() => {
    return () => {
      if (statusIntervalRef.current) {
        clearInterval(statusIntervalRef.current)
      }
    }
  }, [])
  
  // Reset state when modal closes
  useEffect(() => {
    if (!open) {
      setFile(null)
      setUploading(false)
      setProgress(0)
      setStatusMessage('')
      setNormalsStatus(null)
      setNormalsChecking(false)
      setNormalsFixing(false)
      setFixedFile(null)
      setFormData({
        name: '',
        description: '',
        category: 'Accessories',
        customCategory: '',
        tags: '',
        preferredJointTypes: []
      })
      if (statusIntervalRef.current) {
        clearInterval(statusIntervalRef.current)
        statusIntervalRef.current = null
      }
    }
  }, [open])
  
  // Handle file selection
  const handleFileSelect = async (selectedFile: File) => {
    if (selectedFile.name.toLowerCase().endsWith('.glb')) {
      setFile(selectedFile)
      setFixedFile(null)
      setNormalsStatus(null)
      const nameWithoutExtension = selectedFile.name.replace(/\.glb$/i, '')
      setFormData(prev => ({ ...prev, name: nameWithoutExtension }))

      // Run normals check in the background — non-blocking
      setNormalsChecking(true)
      try {
        const { checkNormals } = await import('@/lib/bitUpload')
        const buffer = await selectedFile.arrayBuffer()
        const result = await checkNormals(buffer)
        setNormalsStatus(result)
      } catch {
        // Don't block the upload if check fails
      } finally {
        setNormalsChecking(false)
      }
    } else {
      toast.error('Invalid file type', {
        description: 'Only .glb files are supported'
      })
    }
  }
  
  // Compute vertex normals on meshes missing them, replace the in-memory file
  const handleFixNormals = async () => {
    if (!file) return
    setNormalsFixing(true)
    try {
      const { computeNormals } = await import('@/lib/bitUpload')
      const buffer = await file.arrayBuffer()
      const fixedBuffer = await computeNormals(buffer)
      const blob = new Blob([fixedBuffer], { type: 'model/gltf-binary' })
      setFixedFile(new File([blob], file.name, { type: 'model/gltf-binary' }))
      setNormalsStatus(prev => prev ? { ...prev, status: 'ok' } : null)
    } catch (e) {
      toast.error('Failed to compute normals', {
        description: e instanceof Error ? e.message : 'Unknown error'
      })
    } finally {
      setNormalsFixing(false)
    }
  }

  // Handle drag-drop
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(true)
  }
  
  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(false)
  }
  
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(false)
    
    const droppedFile = e.dataTransfer.files[0]
    if (droppedFile) {
      handleFileSelect(droppedFile)
    }
  }
  
  // Handle file input change
  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0]
    if (selectedFile) {
      handleFileSelect(selectedFile)
    }
  }
  
  // Handle form field changes
  const handleInputChange = (field: keyof FormData, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }))
  }
  
  // Handle joint type selection
  const toggleJointType = (jointType: string) => {
    setFormData(prev => ({
      ...prev,
      preferredJointTypes: prev.preferredJointTypes.includes(jointType)
        ? prev.preferredJointTypes.filter(t => t !== jointType)
        : [...prev.preferredJointTypes, jointType]
    }))
  }
  
  // Handle upload
  const handleUpload = async () => {
    if (!file) return
    const uploadFile = fixedFile ?? file
    
    // Validate required fields
    if (!formData.name.trim()) {
      toast.error('Name is required')
      return
    }
    
    if (!formData.category) {
      toast.error('Category is required')
      return
    }
    
    if (formData.category === 'Other' && !formData.customCategory.trim()) {
      toast.error('Please specify a custom category')
      return
    }
    
    setUploading(true)
    setProgress(0)
    
    // Start rotating status messages
    let messageIndex = 0
    setStatusMessage(ROBOT_MESSAGES[0])
    statusIntervalRef.current = setInterval(() => {
      messageIndex = (messageIndex + 1) % ROBOT_MESSAGES.length
      setStatusMessage(ROBOT_MESSAGES[messageIndex])
    }, 500)
    
    try {
      // Import client-side functions dynamically
      const { analyzeModel, generateThumbnail } = await import('@/lib/bitUpload')
      
      // Read file as ArrayBuffer
      const fileBuffer = await uploadFile.arrayBuffer()
      
      // Analyze model (client-side using Three.js)
      setProgress(10)
      const analysis = await analyzeModel(fileBuffer)
      
      // Generate thumbnail (client-side using Three.js)
      setProgress(30)
      const thumbnailBlob = await generateThumbnail(fileBuffer)
      
      // Create FormData with all data
      setProgress(50)
      const data = new FormData()
      data.append('file', uploadFile)
      data.append('thumbnail', thumbnailBlob, 'thumbnail.jpg')
      data.append('name', formData.name.trim())
      data.append('description', formData.description.trim())
      data.append('category', formData.category === 'Other' ? formData.customCategory.trim() : formData.category)
      data.append('tags', formData.tags)
      data.append('preferredJointTypes', formData.preferredJointTypes.join(','))
      data.append('boundingBox', JSON.stringify(analysis.boundingBox))
      data.append('vertexCount', analysis.vertexCount.toString())
      
      // Animate progress while uploading
      setProgress(60)
      const progressInterval = setInterval(() => {
        setProgress(prev => {
          if (prev >= 90) {
            clearInterval(progressInterval)
            return prev
          }
          return prev + 2
        })
      }, 200)
      
      // Upload to API
      const response = await fetch('/api/upload-bit', {
        method: 'POST',
        body: data
      })
      
      clearInterval(progressInterval)
      
      const result = await response.json()
      
      if (result.success) {
        setProgress(100)
        
        // Stop status messages
        if (statusIntervalRef.current) {
          clearInterval(statusIntervalRef.current)
        }
        
        toast.success('Bit uploaded successfully!', {
          description: result.finalName 
            ? `Saved as "${result.finalName}" (name was taken)`
            : `"${formData.name}" is ready to use`
        })
        
        // Wait a moment before closing to show 100% progress
        setTimeout(() => {
          onSuccess(result.bitId)
          onClose()
        }, 500)
      } else {
        throw new Error(result.error || 'Upload failed')
      }
    } catch (error) {
      console.error('Upload error:', error)
      toast.error('Upload failed', {
        description: error instanceof Error ? error.message : 'Unknown error occurred'
      })
      setUploading(false)
      setProgress(0)
      if (statusIntervalRef.current) {
        clearInterval(statusIntervalRef.current)
      }
    }
  }
  
  if (!open) return null
  
  return (
    <div data-tour="bit-upload-modal" className="fixed inset-0 z-50 flex items-center justify-center bg-blue-950/20 backdrop-blur-sm">
      <div className="glass-panel rounded-[2rem] w-full max-w-2xl max-h-[90vh] overflow-y-auto m-4 shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-blue-100/40">
          <h2 className="text-base font-semibold text-slate-800">Upload Custom Bit</h2>
          <button
            onClick={onClose}
            disabled={uploading}
            className="text-slate-400 hover:text-slate-700 transition-colors disabled:opacity-50"
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        
        {/* Content */}
        <div className="p-6 space-y-6">
          {/* File Drop Zone */}
          {!file && (
            <div
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-2xl p-12 text-center cursor-pointer transition-colors ${
                isDragging
                  ? 'border-blue-500 bg-blue-100/30'
                  : 'border-blue-200 hover:border-blue-400 hover:bg-blue-50/30'
              }`}
            >
              <div className="flex flex-col items-center space-y-3">
                <svg className="w-16 h-16 text-slate-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                </svg>
                <div>
                  <p className="text-lg text-slate-700 font-medium">Drop .glb file here</p>
                  <p className="text-sm text-slate-400 mt-1">or click to browse</p>
                </div>
                <p className="text-xs text-slate-400">Maximum file size: 10 MB</p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".glb"
                onChange={handleFileInputChange}
                className="hidden"
              />
            </div>
          )}
          
          {/* Selected File */}
          {file && !uploading && (
            <div className="flex items-center justify-between p-4 bg-blue-50/60 rounded-2xl border border-blue-100">
              <div className="flex items-center space-x-3">
                <svg className="w-8 h-8 text-blue-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                <div>
                  <p className="text-slate-800 font-medium">{file.name}</p>
                  <p className="text-sm text-slate-500">{(file.size / (1024 * 1024)).toFixed(2)} MB</p>
                </div>
              </div>
              <button
                onClick={() => setFile(null)}
                className="text-slate-400 hover:text-red-500 transition-colors"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          )}
          
          {/* Normals status — shown after file is selected */}
          {file && !uploading && normalsChecking && (
            <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-blue-50/60 border border-blue-100 text-sm text-slate-500">
              <svg className="w-4 h-4 animate-spin shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582M20 20v-5h-.581M4.582 9A8 8 0 0120 15M19.418 15A8 8 0 014 9" />
              </svg>
              Checking mesh normals...
            </div>
          )}

          {file && !uploading && !normalsChecking && normalsStatus && normalsStatus.status !== 'ok' && fixedFile === null && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 space-y-3">
              <div className="flex items-start gap-3">
                <svg className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
                </svg>
                <div>
                  <p className="text-sm font-medium text-amber-800">
                    {normalsStatus.status === 'missing'
                      ? `${normalsStatus.meshesAffected} of ${normalsStatus.totalMeshes} mesh${normalsStatus.totalMeshes !== 1 ? 'es' : ''} missing vertex normals`
                      : `${normalsStatus.meshesAffected} of ${normalsStatus.totalMeshes} mesh${normalsStatus.totalMeshes !== 1 ? 'es' : ''} have corrupt normals`}
                  </p>
                  <p className="text-xs text-amber-700 mt-1">
                    PBR material presets (steel, chrome, etc.) will appear flat without vertex normals.
                    You can let us compute smooth normals now, or upload as-is if your workflow handles this separately.
                  </p>
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={handleFixNormals}
                  disabled={normalsFixing}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-amber-500 text-white hover:bg-amber-600 transition-colors disabled:opacity-50"
                >
                  {normalsFixing ? (
                    <>
                      <svg className="w-3.5 h-3.5 animate-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582M20 20v-5h-.581M4.582 9A8 8 0 0120 15M19.418 15A8 8 0 014 9" />
                      </svg>
                      Computing...
                    </>
                  ) : 'Fix Normals (Recommended)'}
                </button>
                <button
                  onClick={() => setNormalsStatus(prev => prev ? { ...prev, status: 'ok' } : null)}
                  disabled={normalsFixing}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-amber-300 text-amber-700 hover:bg-amber-100 transition-colors disabled:opacity-50"
                >
                  Upload As-Is
                </button>
              </div>
            </div>
          )}

          {file && !uploading && fixedFile !== null && (
            <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-green-50/70 border border-green-200 text-sm text-green-700">
              <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
              Normals computed — PBR materials will shade correctly
            </div>
          )}

          {/* Form Fields */}
          {file && !uploading && (
            <div className="space-y-4">
              {/* Name */}
              <div>
                <label className="block text-sm font-medium text-slate-600 mb-2">
                  Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => handleInputChange('name', e.target.value)}
                  className="w-full px-3 py-2 bg-white/60 border border-blue-200 text-slate-800 rounded-xl focus:border-blue-400 focus:outline-none"
                  placeholder="e.g., Heavy Armor Chest Plate"
                />
              </div>
              
              {/* Description */}
              <div>
                <label className="block text-sm font-medium text-slate-600 mb-2">
                  Description
                </label>
                <textarea
                  value={formData.description}
                  onChange={(e) => handleInputChange('description', e.target.value)}
                  rows={3}
                  className="w-full px-3 py-2 bg-white/60 border border-blue-200 text-slate-800 rounded-xl focus:border-blue-400 focus:outline-none resize-none"
                  placeholder="Optional description of this bit..."
                />
              </div>
              
              {/* Category */}
              <div>
                <label className="block text-sm font-medium text-slate-600 mb-2">
                  Category <span className="text-red-500">*</span>
                </label>
                <select
                  value={formData.category}
                  onChange={(e) => handleInputChange('category', e.target.value)}
                  className="w-full px-3 py-2 bg-white/60 border border-blue-200 text-slate-800 rounded-xl focus:border-blue-400 focus:outline-none"
                >
                  {CATEGORIES.map(cat => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              </div>
              
              {/* Custom Category (if Other selected) */}
              {formData.category === 'Other' && (
                <div>
                  <label className="block text-sm font-medium text-slate-600 mb-2">
                    Custom Category <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={formData.customCategory}
                    onChange={(e) => handleInputChange('customCategory', e.target.value)}
                    className="w-full px-3 py-2 bg-white/60 border border-blue-200 text-slate-800 rounded-xl focus:border-blue-400 focus:outline-none"
                    placeholder="e.g., Jetpacks, Wings, etc."
                  />
                </div>
              )}
              
              {/* Tags */}
              <div>
                <label className="block text-sm font-medium text-slate-600 mb-2">
                  Tags
                </label>
                <input
                  type="text"
                  value={formData.tags}
                  onChange={(e) => handleInputChange('tags', e.target.value)}
                  className="w-full px-3 py-2 bg-white/60 border border-blue-200 text-slate-800 rounded-xl focus:border-blue-400 focus:outline-none"
                  placeholder="sci-fi, armor, weapon (comma-separated)"
                />
              </div>
              
              {/* Preferred Joint Types */}
              <div>
                <label className="block text-sm font-medium text-slate-600 mb-3">
                  Preferred Joint Types
                </label>
                <div className="space-y-3 max-h-64 overflow-y-auto bg-blue-50/40 rounded-2xl border border-blue-100 p-4">
                  {Object.entries(JOINT_TYPES_GROUPED).map(([group, joints]) => (
                    <div key={group}>
                      <p className="text-xs font-semibold text-slate-500 uppercase mb-2">{group}</p>
                      <div className="grid grid-cols-2 gap-2">
                        {joints.map(joint => (
                          <label key={joint} className="flex items-center space-x-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={formData.preferredJointTypes.includes(joint)}
                              onChange={() => toggleJointType(joint)}
                              className="w-4 h-4 text-blue-600 bg-white border-blue-300 rounded focus:ring-blue-400"
                            />
                            <span className="text-sm text-slate-700">{joint}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
          
          {/* Upload Progress */}
          {uploading && (
            <div className="space-y-4">
              <div className="space-y-2">
                <div className="w-full bg-blue-100/60 rounded-full h-3 overflow-hidden">
                  <div
                    className="bg-blue-500 h-full transition-all duration-300 ease-out"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <p className="text-center text-sm text-slate-600">
                  {statusMessage}
                </p>
                <p className="text-center text-xs text-slate-400">
                  {Math.round(progress)}% complete
                </p>
              </div>
            </div>
          )}
        </div>
        
        {/* Footer */}
        <div className="flex items-center justify-end space-x-3 p-6 border-t border-blue-100/40">
          <button
            onClick={onClose}
            disabled={uploading}
            className="px-4 py-2 text-sm text-slate-600 hover:text-slate-800 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Cancel
          </button>
          <button
            onClick={handleUpload}
            disabled={!file || uploading || !formData.name.trim()}
            className="blue-glow-btn px-6 py-2 rounded-full text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {uploading ? 'Uploading...' : 'Upload'}
          </button>
        </div>
      </div>
    </div>
  )
}
