'use client'

import { useState, useCallback, useEffect, useRef } from 'react'

interface ResizeHandleProps {
  direction: 'horizontal' | 'vertical'
  onResize: (delta: number) => void
  className?: string
}

export function ResizeHandle({ direction, onResize, className = '' }: ResizeHandleProps) {
  const [isDragging, setIsDragging] = useState(false)
  const startPos = useRef(0)

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault()
    setIsDragging(true)
    startPos.current = direction === 'horizontal' ? e.clientX : e.clientY
  }, [direction])

  useEffect(() => {
    if (!isDragging) return

    const handleMouseMove = (e: MouseEvent) => {
      const currentPos = direction === 'horizontal' ? e.clientX : e.clientY
      const delta = currentPos - startPos.current
      startPos.current = currentPos
      onResize(delta)
    }

    const handleMouseUp = () => {
      setIsDragging(false)
    }

    document.addEventListener('mousemove', handleMouseMove)
    document.addEventListener('mouseup', handleMouseUp)

    return () => {
      document.removeEventListener('mousemove', handleMouseMove)
      document.removeEventListener('mouseup', handleMouseUp)
    }
  }, [isDragging, direction, onResize])

  const cursorClass = direction === 'horizontal' ? 'cursor-ew-resize' : 'cursor-ns-resize'
  const hoverClass = direction === 'horizontal' 
    ? 'hover:bg-blue-500/30' 
    : 'hover:bg-blue-500/30'
  const activeClass = isDragging ? 'bg-blue-500/50' : ''
  const sizeClass = direction === 'horizontal' ? 'w-1 h-full' : 'h-1 w-full'

  return (
    <div
      className={`${sizeClass} ${cursorClass} ${hoverClass} ${activeClass} transition-colors ${className}`}
      onMouseDown={handleMouseDown}
      role="separator"
      aria-orientation={direction}
    />
  )
}
