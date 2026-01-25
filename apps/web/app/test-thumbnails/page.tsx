'use client'

/**
 * Thumbnail Generator Test Page
 * 
 * Generates test thumbnails for all catalog bits with the updated algorithm.
 * Visit /test-thumbnails to use this page.
 */

import { useState } from 'react'
import { getAllBits } from '@/lib/bitCatalog'
import { generateThumbnail } from '@/lib/bitUpload'

interface ThumbnailResult {
  bitId: string
  bitName: string
  status: 'pending' | 'success' | 'error'
  thumbnailUrl?: string
  supabasePath?: string
  error?: string
}

export default function ThumbnailGeneratorTest() {
  const [results, setResults] = useState<ThumbnailResult[]>([])
  const [isGenerating, setIsGenerating] = useState(false)
  const [uploadToSupabase, setUploadToSupabase] = useState(true)
  const [currentIndex, setCurrentIndex] = useState(0)

  const allBits = getAllBits().filter(bit => !bit.isCustom) // Only built-in bits

  const generateAllThumbnails = async () => {
    setIsGenerating(true)
    setResults([])
    setCurrentIndex(0)

    const newResults: ThumbnailResult[] = []

    for (let i = 0; i < allBits.length; i++) {
      const bit = allBits[i]
      setCurrentIndex(i + 1)

      try {
        // Fetch the model file
        const response = await fetch(bit.modelPath)
        if (!response.ok) {
          throw new Error(`Failed to fetch model: ${response.statusText}`)
        }

        const arrayBuffer = await response.arrayBuffer()

        // Generate thumbnail using the same library function as upload
        const thumbnailBlob = await generateThumbnail(arrayBuffer)
        const thumbnailUrl = URL.createObjectURL(thumbnailBlob)

        let supabasePath: string | undefined

        // Upload to Supabase if enabled
        if (uploadToSupabase) {
          const uploadFormData = new FormData()
          uploadFormData.append('bitId', bit.id)
          uploadFormData.append('thumbnail', thumbnailBlob, `${bit.id}.jpg`)

          const uploadResponse = await fetch('/api/update-catalog-thumbnails', {
            method: 'POST',
            body: uploadFormData
          })

          if (uploadResponse.ok) {
            const uploadResult = await uploadResponse.json()
            supabasePath = uploadResult.thumbnailPath
          } else {
            console.error(`Failed to upload thumbnail for ${bit.id}`)
          }
        }

        newResults.push({
          bitId: bit.id,
          bitName: bit.name,
          status: 'success',
          thumbnailUrl,
          supabasePath
        })
      } catch (error) {
        newResults.push({
          bitId: bit.id,
          bitName: bit.name,
          status: 'error',
          error: error instanceof Error ? error.message : 'Unknown error'
        })
      }

      setResults([...newResults])
    }

    setIsGenerating(false)
  }

  const downloadThumbnail = (thumbnailUrl: string, bitName: string) => {
    const link = document.createElement('a')
    link.href = thumbnailUrl
    link.download = `${bitName.replace(/\s+/g, '-').toLowerCase()}-thumbnail.jpg`
    link.click()
  }

  const downloadAll = () => {
    results.forEach(result => {
      if (result.status === 'success' && result.thumbnailUrl) {
        setTimeout(() => {
          downloadThumbnail(result.thumbnailUrl!, result.bitName)
        }, 100)
      }
    })
  }

  return (
    <div className="min-h-screen bg-gray-950 text-white p-8">
      <div className="max-w-7xl mx-auto">
        <h1 className="text-3xl font-bold mb-6">Thumbnail Generator Test</h1>
        
        <div className="bg-gray-900 rounded-lg p-6 mb-8">
          <h2 className="text-xl font-semibold mb-4">Settings</h2>
          <ul className="text-sm text-gray-400 mb-4 space-y-1">
            <li>• Resolution: 640x480 (doubled from 320x240)</li>
            <li>• Framing: 90% viewport fill (tighter framing)</li>
            <li>• Camera distance multiplier: 0.75 (closer zoom)</li>
            <li>• Total bits to generate: {allBits.length}</li>
            <li>• Uses same generateThumbnail() function as bit upload</li>
          </ul>

          <div className="mb-4">
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={uploadToSupabase}
                onChange={(e) => setUploadToSupabase(e.target.checked)}
                disabled={isGenerating}
                className="w-4 h-4"
              />
              <span>Upload thumbnails to Supabase storage (catalog/ folder)</span>
            </label>
          </div>
          
          <div className="flex gap-4">
            <button
              onClick={generateAllThumbnails}
              disabled={isGenerating}
              className="bg-blue-600 hover:bg-blue-700 disabled:bg-gray-700 disabled:cursor-not-allowed px-6 py-2 rounded-lg font-medium transition-colors"
            >
              {isGenerating ? `Generating... (${currentIndex}/${allBits.length})` : 'Generate All Thumbnails'}
            </button>
            
            {results.length > 0 && !isGenerating && (
              <button
                onClick={downloadAll}
                className="bg-green-600 hover:bg-green-700 px-6 py-2 rounded-lg font-medium transition-colors"
              >
                Download All ({results.filter(r => r.status === 'success').length})
              </button>
            )}
          </div>
        </div>

        {/* Results Grid */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
          {results.map((result) => (
            <div
              key={result.bitId}
              className="bg-gray-900 rounded-lg overflow-hidden border border-gray-800"
            >
              {result.status === 'success' && result.thumbnailUrl ? (
                <>
                  <div className="aspect-[4/3] bg-gray-800">
                    <img
                      src={result.thumbnailUrl}
                      alt={result.bitName}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-4">
                    <h3 className="font-semibold mb-2">{result.bitName}</h3>
                    <div className="flex flex-col gap-2">
                      <span className="text-xs text-green-400">✓ Generated</span>
                      {result.supabasePath && (
                        <span className="text-xs text-blue-400">✓ Uploaded to Supabase</span>
                      )}
                      <button
                        onClick={() => downloadThumbnail(result.thumbnailUrl!, result.bitName)}
                        className="text-xs bg-gray-800 hover:bg-gray-700 px-3 py-1 rounded transition-colors"
                      >
                        Download
                      </button>
                      {result.supabasePath && (
                        <a
                          href={result.supabasePath}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs text-blue-400 hover:underline"
                        >
                          View on Supabase ↗
                        </a>
                      )}
                    </div>
                  </div>
                </>
              ) : result.status === 'error' ? (
                <div className="p-4">
                  <h3 className="font-semibold mb-2">{result.bitName}</h3>
                  <span className="text-xs text-red-400">✗ Error</span>
                  <p className="text-xs text-gray-500 mt-2">{result.error}</p>
                </div>
              ) : (
                <div className="p-4">
                  <h3 className="font-semibold mb-2">{result.bitName}</h3>
                  <span className="text-xs text-gray-500">⏳ Pending...</span>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
