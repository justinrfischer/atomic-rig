import { describe, it, expect } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import React from 'react'
import { SelectionRegistryProvider, useSelectionRegistry } from '@/components/three/selectionRegistry'
import type { Object3D } from 'three'

function makeObj(id: string): Object3D {
  return { uuid: id } as unknown as Object3D
}

function wrapper({ children }: { children: React.ReactNode }) {
  return React.createElement(SelectionRegistryProvider, null, children)
}

describe('selectionRegistry', () => {
  it('registers and retrieves an object', () => {
    const { result } = renderHook(() => useSelectionRegistry(), { wrapper })
    const obj = makeObj('a')
    act(() => result.current.register('bit-1', obj))
    expect(result.current.getObjects(new Set(['bit-1']))).toEqual([obj])
  })

  it('unregisters an object', () => {
    const { result } = renderHook(() => useSelectionRegistry(), { wrapper })
    const obj = makeObj('b')
    act(() => {
      result.current.register('bit-2', obj)
      result.current.unregister('bit-2')
    })
    expect(result.current.getObjects(new Set(['bit-2']))).toEqual([])
  })

  it('getObjects skips unknown ids', () => {
    const { result } = renderHook(() => useSelectionRegistry(), { wrapper })
    expect(result.current.getObjects(new Set(['does-not-exist']))).toEqual([])
  })

  it('getObjects returns only matching ids', () => {
    const { result } = renderHook(() => useSelectionRegistry(), { wrapper })
    const a = makeObj('a')
    const b = makeObj('b')
    act(() => {
      result.current.register('x', a)
      result.current.register('y', b)
    })
    expect(result.current.getObjects(new Set(['x']))).toEqual([a])
  })

  it('throws when used outside provider', () => {
    expect(() =>
      renderHook(() => useSelectionRegistry())
    ).toThrow('useSelectionRegistry must be used inside SelectionRegistryProvider')
  })
})
