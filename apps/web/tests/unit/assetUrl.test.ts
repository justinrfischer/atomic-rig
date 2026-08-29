import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

const ORIGINAL = process.env.NEXT_PUBLIC_ASSET_CDN_URL

async function load(cdn: string | undefined) {
  vi.resetModules()
  if (cdn === undefined) delete process.env.NEXT_PUBLIC_ASSET_CDN_URL
  else process.env.NEXT_PUBLIC_ASSET_CDN_URL = cdn
  return import('@/lib/assetUrl')
}

afterEach(() => {
  if (ORIGINAL === undefined) delete process.env.NEXT_PUBLIC_ASSET_CDN_URL
  else process.env.NEXT_PUBLIC_ASSET_CDN_URL = ORIGINAL
})

describe('assetUrl', () => {
  it('returns the local path unchanged when no CDN is configured', async () => {
    const { assetUrl } = await load(undefined)
    expect(assetUrl('/models/bits/Avocado.glb')).toBe('/models/bits/Avocado.glb')
  })

  it('prefixes the CDN base when configured', async () => {
    const { assetUrl } = await load('https://cdn.example.com/assets')
    expect(assetUrl('/models/bits/Avocado.glb'))
      .toBe('https://cdn.example.com/assets/models/bits/Avocado.glb')
  })

  it('strips a trailing slash from the CDN base', async () => {
    const { assetUrl } = await load('https://cdn.example.com/assets/')
    expect(assetUrl('/models/x.glb')).toBe('https://cdn.example.com/assets/models/x.glb')
  })

  it('normalises a path given without a leading slash', async () => {
    const { assetUrl } = await load('https://cdn.example.com')
    expect(assetUrl('models/x.glb')).toBe('https://cdn.example.com/models/x.glb')
  })

  it('passes through absolute URLs untouched', async () => {
    const { assetUrl } = await load('https://cdn.example.com')
    expect(assetUrl('https://other.example/x.glb')).toBe('https://other.example/x.glb')
  })

  it('hasAssetCdn reflects configuration', async () => {
    expect((await load(undefined)).hasAssetCdn()).toBe(false)
    expect((await load('')).hasAssetCdn()).toBe(false)
    expect((await load('https://cdn.example.com')).hasAssetCdn()).toBe(true)
  })
})
