import { Suspense } from 'react'
import EditorContent from '@/components/editor/EditorContent'

export default function EditorPage() {
  return (
    <Suspense fallback={
      <div className="h-screen w-screen flex items-center justify-center bg-black">
        <div className="text-white text-lg">Loading editor...</div>
      </div>
    }>
      <EditorContent />
    </Suspense>
  )
}
