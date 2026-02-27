import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

// Client for use in browser (respects RLS)
export const supabase = createClient(supabaseUrl, supabaseAnonKey)

// Admin client for use in API routes (bypasses RLS)
// Only use this on the server side after authenticating the user yourself (e.g., with Clerk)
// Lazy initialization to avoid creating on client side
let _supabaseAdmin: ReturnType<typeof createClient> | null = null

export const getSupabaseAdmin = () => {
  if (typeof window !== 'undefined') {
    throw new Error('supabaseAdmin can only be used on the server side')
  }
  
  if (!_supabaseAdmin) {
    _supabaseAdmin = createClient(
      supabaseUrl,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false
        }
      }
    )
  }
  
  return _supabaseAdmin
}

// Database types
export type Avatar = {
  id: string
  user_id: string
  name: string
  description?: string
  data: any // JSON structure of placed bits
  thumbnail_url?: string
  is_public: boolean
  created_at: string
  updated_at: string
}

export type BitMetadata = {
  id: string
  name: string
  category: string
  description?: string
  tags: string[]
  model_url: string
  thumbnail_url?: string
  attachment_points: string[]
  is_active: boolean
  created_at: string
  updated_at: string
}

export type Collection = {
  id: string
  user_id: string
  name: string
  description?: string
  avatar_ids: string[]
  is_public: boolean
  created_at: string
  updated_at: string
}

/**
 * Returns the admin Supabase client cast to `any`.
 * Use this in API routes that interact with tables not yet present in the
 * generated Supabase schema (e.g., marketplace tables before the migration
 * has been run and types regenerated with `supabase gen types`).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const getSupabaseAdminAny = (): any => getSupabaseAdmin()

// Helper functions for avatar operations
export async function saveAvatar(avatar: Omit<Avatar, 'id' | 'created_at' | 'updated_at'>) {
  const { data, error } = await supabase
    .from('avatars')
    .insert(avatar)
    .select()
    .single()
  
  if (error) throw error
  return data
}

export async function updateAvatar(id: string, updates: Partial<Avatar>) {
  const { data, error } = await supabase
    .from('avatars')
    .update(updates)
    .eq('id', id)
    .select()
    .single()
  
  if (error) throw error
  return data
}

export async function getAvatarsByUser(userId: string) {
  const { data, error } = await supabase
    .from('avatars')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
  
  if (error) throw error
  return data
}

export async function getAvatar(id: string) {
  const { data, error } = await supabase
    .from('avatars')
    .select('*')
    .eq('id', id)
    .single()
  
  if (error) throw error
  return data
}

export async function deleteAvatar(id: string) {
  const { error } = await supabase
    .from('avatars')
    .delete()
    .eq('id', id)
  
  if (error) throw error
}
