'use client'

import { createContext, useContext, useRef, useCallback, useMemo, type ReactNode } from 'react'
import type { Object3D } from 'three'

interface SelectionRegistry {
  register(id: string, obj: Object3D): void
  unregister(id: string): void
  getObjects(ids: Set<string>): Object3D[]
  subscribe(callback: () => void): () => void
}

const SelectionRegistryContext = createContext<SelectionRegistry | null>(null)

export function SelectionRegistryProvider({ children }: { children: ReactNode }) {
  const map = useRef(new Map<string, Object3D>())
  const subscribers = useRef(new Set<() => void>())

  const notify = useCallback(() => {
    subscribers.current.forEach((cb) => cb())
  }, [])

  const register = useCallback((id: string, obj: Object3D) => {
    map.current.set(id, obj)
    notify()
  }, [notify])

  const unregister = useCallback((id: string) => {
    map.current.delete(id)
    notify()
  }, [notify])

  const getObjects = useCallback((ids: Set<string>): Object3D[] => {
    const result: Object3D[] = []
    for (const id of ids) {
      const obj = map.current.get(id)
      if (obj) result.push(obj)
    }
    return result
  }, [])

  const subscribe = useCallback((callback: () => void): (() => void) => {
    subscribers.current.add(callback)
    return () => subscribers.current.delete(callback)
  }, [])

  const value = useMemo(
    () => ({ register, unregister, getObjects, subscribe }),
    [register, unregister, getObjects, subscribe],
  )

  return (
    <SelectionRegistryContext.Provider value={value}>
      {children}
    </SelectionRegistryContext.Provider>
  )
}

export function useSelectionRegistry(): SelectionRegistry {
  const ctx = useContext(SelectionRegistryContext)
  if (!ctx) throw new Error('useSelectionRegistry must be used inside SelectionRegistryProvider')
  return ctx
}
