'use client'

import { useCallback, useState, useRef, useEffect } from 'react'
import { Upload, X, ImageIcon } from 'lucide-react'

interface ImageUploaderProps {
  onImageSelected: (file: File, preview: string) => void
  onClear: () => void
  disabled?: boolean
}

const MAX_FILE_SIZE = 10 * 1024 * 1024 // 10MB
const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/jpg']

export default function ImageUploader({ onImageSelected, onClear, disabled }: ImageUploaderProps) {
  const [preview, setPreview] = useState<string | null>(null)
  const [isDragOver, setIsDragOver] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const prevUrlRef = useRef<string | null>(null)

  // Cleanup object URLs on unmount
  useEffect(() => {
    return () => {
      if (prevUrlRef.current) {
        URL.revokeObjectURL(prevUrlRef.current)
      }
    }
  }, [])

  const validateAndSetFile = useCallback(
    (file: File) => {
      setError(null)

      if (!ALLOWED_TYPES.includes(file.type)) {
        setError('Only PNG and JPG images are supported')
        return
      }

      if (file.size > MAX_FILE_SIZE) {
        const sizeMB = (file.size / (1024 * 1024)).toFixed(1)
        setError(`Image is ${sizeMB}MB — max 10MB allowed`)
        return
      }

      // Revoke previous URL to prevent memory leak
      if (prevUrlRef.current) {
        URL.revokeObjectURL(prevUrlRef.current)
      }

      const url = URL.createObjectURL(file)
      prevUrlRef.current = url
      setPreview(url)
      onImageSelected(file, url)
    },
    [onImageSelected]
  )

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault()
      setIsDragOver(false)
      if (disabled) return

      const file = e.dataTransfer.files[0]
      if (file) validateAndSetFile(file)
    },
    [disabled, validateAndSetFile]
  )

  const handleDragOver = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault()
      if (!disabled) setIsDragOver(true)
    },
    [disabled]
  )

  const handleDragLeave = useCallback(() => {
    setIsDragOver(false)
  }, [])

  const handleFileChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0]
      if (file) validateAndSetFile(file)
    },
    [validateAndSetFile]
  )

  const handleClear = useCallback(() => {
    if (preview) URL.revokeObjectURL(preview)
    setPreview(null)
    setError(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
    onClear()
  }, [preview, onClear])

  // Show preview if image is selected
  if (preview) {
    return (
      <div className="relative rounded-2xl overflow-hidden border border-blue-100">
        <img
          src={preview}
          alt="Upload preview"
          className="w-full aspect-square object-contain bg-slate-50"
        />
        {!disabled && (
          <button
            onClick={handleClear}
            className="absolute top-2 right-2 p-1.5 bg-white/80 hover:bg-white rounded-full shadow-sm transition-colors"
            title="Remove image"
          >
            <X className="w-4 h-4 text-slate-500" />
          </button>
        )}
      </div>
    )
  }

  // Drop zone
  return (
    <div>
      <div
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onClick={() => !disabled && fileInputRef.current?.click()}
        className={`relative flex flex-col items-center justify-center gap-3 p-6 rounded-2xl border-2 border-dashed transition-colors cursor-pointer ${
          disabled
            ? 'border-slate-200 bg-slate-50/50 cursor-not-allowed opacity-50'
            : isDragOver
            ? 'border-blue-500 bg-blue-100/30'
            : 'border-blue-200 bg-white/40 hover:border-blue-400 hover:bg-blue-50/30'
        }`}
      >
        <div className={`p-3 rounded-full ${isDragOver ? 'bg-blue-100' : 'bg-slate-100'}`}>
          {isDragOver ? (
            <Upload className="w-6 h-6 text-blue-500" />
          ) : (
            <ImageIcon className="w-6 h-6 text-slate-300" />
          )}
        </div>
        <div className="text-center">
          <p className="text-sm text-slate-600">
            {isDragOver ? 'Drop image here' : 'Drop image here or click to browse'}
          </p>
          <p className="text-xs text-slate-400 mt-1">PNG, JPG · Max 10MB</p>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/jpg"
          onChange={handleFileChange}
          className="hidden"
          disabled={disabled}
        />
      </div>
      {error && (
        <p className="text-xs text-red-600 mt-2">{error}</p>
      )}
    </div>
  )
}
