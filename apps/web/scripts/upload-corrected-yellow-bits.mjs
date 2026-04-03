#!/usr/bin/env node
/**
 * Upload corrected yellow bit GLB files from ~/Downloads to Supabase
 * This replaces the old files (without normals) with the new ones (with computed normals).
 */

import { createClient } from '@supabase/supabase-js'
import { readFileSync, existsSync } from 'fs'
import { join } from 'path'
import dotenv from 'dotenv'

// Load environment variables
dotenv.config({ path: '.env.local' })

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY

if (!supabaseUrl || !supabaseKey) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local')
  process.exit(1)
}

const supabase = createClient(supabaseUrl, supabaseKey)

const downloadDir = join(process.env.HOME || '/root', 'Downloads')
const yellowFiles = [
  'yellow_hydraulic_shaft.glb',
  'yellow_plated_foot.glb',
  'yellow_plated_hips.glb',
  'yellow_plated_section.glb',
  'yellow_plated_thigh.glb',
  'yellow_plated_toe.glb',
  'yellow_plated_tub.glb',
  'yellow_plated_upleg.glb',
  'yellow_plating_helmet.glb',
  'yellow_plating_rod.glb',
  'yellow_plating_shaft.glb',
  'yellow_plating_torso.glb',
  'yellow_plating_torso_v2.glb', // Upload as "yellow plated torso" (overwrite)
  'yellow_random_pad.glb',
  'yellow_shoulder_pad.glb',
]

async function main() {
  console.log('Fetching starter bits from Supabase...')

  // Query all starter bits
  const { data: bits, error } = await supabase
    .from('bits')
    .select('id, name, model_path, is_starter')
    .eq('is_starter', true)

  if (error) {
    console.error('Error fetching bits:', error)
    process.exit(1)
  }

  console.log(`Found ${bits?.length || 0} starter bits in Supabase\n`)

  let successCount = 0
  let skipCount = 0

  for (const file of yellowFiles) {
    const filePath = join(downloadDir, file)

    // Check if file exists locally
    if (!existsSync(filePath)) {
      console.log(`⊘ ${file}: Not found in ~/Downloads, skipping`)
      skipCount++
      continue
    }

    // Convert file name to bit name format: yellow_plated_tub.glb → "yellow plated tub"
    let expectedBitName = file
      .replace('.glb', '')
      .split('_')
      .join(' ')

    // Special case: v2 should map to the non-v2 version
    if (expectedBitName.includes('v2')) {
      expectedBitName = expectedBitName.replace(' v2', '')
    }

    // Find exact matching bit in Supabase
    let matchingBit = bits?.find((b) => b.name?.toLowerCase() === expectedBitName.toLowerCase())

    // Fallback: fuzzy match if exact match fails (e.g., "plating" vs "plated")
    if (!matchingBit) {
      const normalized = expectedBitName.toLowerCase().replace(/plating|plated/, '').trim()
      matchingBit = bits?.find((b) => {
        const bitNorm = b.name?.toLowerCase().replace(/plating|plated/, '').trim()
        return bitNorm === normalized
      })
    }

    if (!matchingBit) {
      console.log(`⊘ ${file}: No matching bit found (looking for "${expectedBitName}")`)
      skipCount++
      continue
    }

    try {
      const fileBuffer = readFileSync(filePath)
      const { bucket, path } = extractBucketPath(matchingBit.model_path)

      console.log(`📤 Uploading ${file}...`)
      console.log(`   Bit name: "${matchingBit.name}"`)
      console.log(`   Storage: ${bucket}/${path}`)
      console.log(`   File size: ${fileBuffer.length} bytes`)

      const { error: uploadError } = await supabase.storage
        .from(bucket)
        .update(path, fileBuffer, { contentType: 'model/gltf-binary', upsert: true })

      if (uploadError) {
        console.error(`✗ Upload failed: ${uploadError.message}`)
      } else {
        console.log(`✓ ${file} uploaded successfully (${fileBuffer.length} bytes)\n`)
        successCount++
      }
    } catch (err) {
      console.error(`✗ ${file}: ${err instanceof Error ? err.message : String(err)}\n`)
    }
  }

  console.log(`\n${'─'.repeat(60)}`)
  console.log(`Results: ${successCount} uploaded, ${skipCount} skipped`)
  console.log('Starter set yellow bits in Supabase have been updated!')
}

function extractBucketPath(modelPath) {
  // Handle full Supabase public URLs: https://xxx.supabase.co/storage/v1/object/public/BUCKET/PATH
  const publicUrlMatch = modelPath.match(/\/storage\/v1\/object\/public\/([^/]+)\/(.+)$/)
  if (publicUrlMatch) {
    return { bucket: publicUrlMatch[1], path: publicUrlMatch[2] }
  }

  // Handle formats like "user-uploads:user_xxx/seed_xxx.glb"
  if (modelPath.includes(':') && !modelPath.startsWith('http')) {
    const [bucket, ...rest] = modelPath.split(':')
    return { bucket, path: rest.join(':') }
  }

  // Default fallback
  const marker = '/user-uploads/'
  const idx = modelPath.indexOf(marker)
  if (idx >= 0) {
    return { bucket: 'user-uploads', path: modelPath.substring(idx + marker.length) }
  }

  return { bucket: 'user-uploads', path: modelPath }
}

main().catch(console.error)
