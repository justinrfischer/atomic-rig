import { auth } from '@clerk/nextjs/server'
import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase'
import { labelsToPreferredJointTypes } from '@/lib/constants/bitLabels'
import { resolveStoragePath } from '@/lib/storageUtils'

export const runtime = 'nodejs'
export const maxDuration = 60

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ bitId: string }> },
) {
  const { userId } = await auth()
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { bitId } = await params
  const supabaseAdmin = getSupabaseAdmin()
  const { data: bit, error } = await supabaseAdmin
    .from('bits')
    .select('id, name, description, labels, thumbnail_path, model_path, preferred_joint_types, user_id, is_public')
    .eq('id', bitId)
    .single()

  if (error || !bit) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const bitAny = bit as any

  // Bits default to is_public=false on upload/generation (see upload-bit,
  // generate-3d/save-bit). Only the owner or a bit an admin has published
  // (is_public=true — starter/catalog/marketplace-approved) may be viewed.
  if (bitAny.user_id !== userId && bitAny.is_public !== true) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  // Sign a 1-hour URL so the Bit Editor canvas can load the model directly,
  // regardless of whether the storage bucket is public or private.
  let signedModelUrl: string | null = null
  if (bitAny.model_path) {
    const { bucket, path } = resolveStoragePath(bitAny.model_path, 'user-uploads')
    const { data: signed } = await supabaseAdmin.storage.from(bucket).createSignedUrl(path, 3600)
    signedModelUrl = signed?.signedUrl ?? null
  }

  return NextResponse.json({ ...bitAny, isOwner: bitAny.user_id === userId, signedModelUrl })
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ bitId: string }> },
) {
  const { userId } = await auth()
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { bitId } = await params
  const supabaseAdmin = getSupabaseAdmin()

  const { data: existing, error: fetchError } = await supabaseAdmin
    .from('bits')
    .select('id, user_id, model_path, thumbnail_path')
    .eq('id', bitId)
    .single()

  if (fetchError || !existing) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const existingAny = existing as any
  if (existingAny.user_id !== userId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const formData = await req.formData()
  const updates: Record<string, unknown> = {}

  const name = formData.get('name') as string | null
  const description = formData.get('description') as string | null
  const labelsString = formData.get('labels') as string | null
  const thumbnailFile = formData.get('thumbnail') as File | null
  const modelFile = formData.get('model') as File | null

  if (name !== null) updates.name = name
  if (description !== null) updates.description = description || null

  if (labelsString !== null) {
    let labels: Record<string, string[]> = {}
    try { labels = JSON.parse(labelsString) } catch { /* ignore malformed JSON */ }
    updates.labels = labels
    updates.tags = Object.values(labels).flat()
    updates.preferred_joint_types = labelsToPreferredJointTypes(labels)

    const registryRows = Object.entries(labels).flatMap(([category, values]) =>
      values.map((value) => ({ category, value, is_predefined: false, is_approved: true, created_by: userId })),
    )
    if (registryRows.length > 0) {
      try {
        await (supabaseAdmin as any)
          .from('bit_label_registry')
          .upsert(registryRows, { onConflict: 'category,value', ignoreDuplicates: true })
      } catch { /* non-critical */ }
    }
  }

  if (modelFile) {
    const { bucket, path } = resolveStoragePath(existingAny.model_path, 'user-uploads')
    const { error: uploadError } = await supabaseAdmin.storage
      .from(bucket)
      .upload(path, modelFile, { contentType: 'model/gltf-binary', upsert: true })
    if (uploadError) {
      return NextResponse.json({ error: `Model upload failed: ${uploadError.message}` }, { status: 500 })
    }
  }

  if (thumbnailFile) {
    const { bucket, path } = resolveStoragePath(existingAny.thumbnail_path ?? '', 'thumbnails')
    await supabaseAdmin.storage
      .from(bucket)
      .upload(path, thumbnailFile, { contentType: 'image/jpeg', upsert: true })
      .catch(() => {})
  }

  if (Object.keys(updates).length === 0 && !modelFile && !thumbnailFile) {
    return NextResponse.json({ success: true })
  }

  const { error: updateError } = await (supabaseAdmin as any)
    .from('bits')
    .update(updates)
    .eq('id', bitId)

  if (updateError) {
    return NextResponse.json({ error: updateError.message }, { status: 500 })
  }

  return NextResponse.json({ success: true })
}
