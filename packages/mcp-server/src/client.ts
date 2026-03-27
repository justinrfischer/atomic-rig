/**
 * Atomic Rig API client
 *
 * Thin fetch wrapper that injects `Authorization: Bearer <key>` on every call.
 * Configure via env: ATOMIC_RIG_API_KEY, ATOMIC_RIG_BASE_URL
 */

const BASE_URL = (process.env.ATOMIC_RIG_BASE_URL ?? 'http://localhost:3000').replace(/\/$/, '')
const API_KEY = process.env.ATOMIC_RIG_API_KEY ?? ''

async function apiRequest<T = unknown>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const url = `${BASE_URL}${path}`
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${API_KEY}`,
    ...(options.headers as Record<string, string> | undefined),
  }

  const res = await fetch(url, { ...options, headers })

  if (!res.ok) {
    let message = `API error ${res.status}`
    try {
      const body = await res.json()
      message = body.error ?? message
    } catch {
      // ignore parse failures
    }
    throw new Error(message)
  }

  if (res.status === 204) return undefined as T
  return res.json() as Promise<T>
}

// ── Catalog ──────────────────────────────────────────────────────────────────

export interface ListCatalogParams {
  category?: string
  tags?: string[]
}

export const listCatalog = (params?: ListCatalogParams) => {
  const qs = new URLSearchParams()
  if (params?.category) qs.set('category', params.category)
  if (params?.tags?.length) qs.set('tags', params.tags.join(','))
  const query = qs.toString() ? `?${qs}` : ''
  return apiRequest(`/api/bits/catalog${query}`)
}

export const listUserBits = () => apiRequest('/api/user-bits')

export const listBones = () => apiRequest('/api/avatars/bones')

// ── Collections ───────────────────────────────────────────────────────────────

export const listCollections = () => apiRequest('/api/bit-collections')

export const getCollection = (id: string) => apiRequest(`/api/bit-collections/${id}`)

export const createCollection = (data: object) =>
  apiRequest('/api/bit-collections', { method: 'POST', body: JSON.stringify(data) })

export const updateCollection = (id: string, data: object) =>
  apiRequest(`/api/bit-collections/${id}`, { method: 'PUT', body: JSON.stringify(data) })

export const deleteCollection = (id: string) =>
  apiRequest(`/api/bit-collections/${id}`, { method: 'DELETE' })

// ── Avatars ───────────────────────────────────────────────────────────────────

export const listAvatars = () => apiRequest('/api/avatars')

export const getAvatar = (id: string) => apiRequest(`/api/avatars/${id}`)

export const createAvatar = (data: object) =>
  apiRequest('/api/avatars', { method: 'POST', body: JSON.stringify(data) })

export const updateAvatar = (id: string, data: object) =>
  apiRequest(`/api/avatars/${id}`, { method: 'PUT', body: JSON.stringify(data) })

export const getExportLink = (avatarId: string) =>
  apiRequest(`/api/export-link?avatarId=${avatarId}`)

// ── Avatar bits ───────────────────────────────────────────────────────────────

export const listAvatarBits = (avatarId: string) =>
  apiRequest(`/api/avatars/${avatarId}/bits`)

export const addBit = (avatarId: string, data: object) =>
  apiRequest(`/api/avatars/${avatarId}/bits`, { method: 'POST', body: JSON.stringify(data) })

export const removeBit = (avatarId: string, instanceId: string) =>
  apiRequest(`/api/avatars/${avatarId}/bits/${instanceId}`, { method: 'DELETE' })

export const duplicateBit = (avatarId: string, instanceId: string, transform?: object) =>
  apiRequest(`/api/avatars/${avatarId}/bits/${instanceId}/duplicate`, {
    method: 'POST',
    body: JSON.stringify(transform ? { transform } : {}),
  })

export const transformBit = (
  avatarId: string,
  instanceId: string,
  transform: { position?: number[]; rotation?: number[]; scale?: number[] }
) =>
  apiRequest(`/api/avatars/${avatarId}/bits/${instanceId}/transform`, {
    method: 'PUT',
    body: JSON.stringify(transform),
  })

export const attachBitToBone = (avatarId: string, instanceId: string, boneName: string) =>
  apiRequest(`/api/avatars/${avatarId}/bits/${instanceId}/bone`, {
    method: 'PUT',
    body: JSON.stringify({ boneName }),
  })

export const changeBitMaterial = (avatarId: string, instanceId: string, materialSlotId: string) =>
  apiRequest(`/api/avatars/${avatarId}/bits/${instanceId}/material`, {
    method: 'PUT',
    body: JSON.stringify({ materialSlotId }),
  })

export const editBitMaterialProperties = (
  avatarId: string,
  instanceId: string,
  overrides: object
) =>
  apiRequest(`/api/avatars/${avatarId}/bits/${instanceId}/material`, {
    method: 'PATCH',
    body: JSON.stringify(overrides),
  })

export const resetBitTransform = (avatarId: string, instanceId: string) =>
  apiRequest(`/api/avatars/${avatarId}/bits/${instanceId}/transform`, {
    method: 'PUT',
    body: JSON.stringify({ position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] }),
  })

export const cloneAvatar = (avatarId: string, name?: string) =>
  apiRequest(`/api/avatars/${avatarId}/clone`, {
    method: 'POST',
    body: JSON.stringify(name ? { name } : {}),
  })
