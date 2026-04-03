#!/usr/bin/env node
/**
 * Batch compute vertex normals for GLB files using gltf-transform
 * Usage: node scripts/compute-normals-batch.mjs <input_dir> [--output_dir <dir>]
 */

import { Document, NodeIO } from '@gltf-transform/core'
import { readdirSync, existsSync, mkdirSync, statSync } from 'fs'
import { join } from 'path'

const args = process.argv.slice(2)
if (args.length === 0) {
  console.error('Usage: node compute-normals-batch.mjs <input_dir> [--output_dir <dir>]')
  process.exit(1)
}

const inputDir = args[0]
const outputDirIndex = args.indexOf('--output_dir')
const outputDir = outputDirIndex !== -1 ? args[outputDirIndex + 1] : inputDir

if (!existsSync(inputDir)) {
  console.error(`Input directory not found: ${inputDir}`)
  process.exit(1)
}

if (!existsSync(outputDir)) {
  mkdirSync(outputDir, { recursive: true })
}

const files = readdirSync(inputDir).filter(f => f.endsWith('.glb'))

if (files.length === 0) {
  console.log('No .glb files found')
  process.exit(0)
}

console.log(`Found ${files.length} .glb file(s)`)

const io = new NodeIO()
let processed = 0
let errors = 0

async function processFile(filename) {
  const inputPath = join(inputDir, filename)
  const outputPath = join(outputDir, filename)
  const origSize = statSync(inputPath).size

  try {
    // Read GLB
    const doc = await io.read(inputPath)

    let primitiveCount = 0
    let fixedCount = 0

    // Iterate all primitives and compute normals if missing
    doc
      .getRoot()
      .listMeshes()
      .forEach((mesh) => {
        mesh.listPrimitives().forEach((prim) => {
          primitiveCount++
          // If no NORMAL semantic, compute them manually
          if (!prim.getAttribute('NORMAL')) {
            const positionAccessor = prim.getAttribute('POSITION')
            if (!positionAccessor) return // Can't compute normals without positions

            const indices = prim.getIndices()
            const positions = positionAccessor.getArray()
            const itemSize = positionAccessor.getElementSize()

            // Initialize normals array
            const normals = new Float32Array(positions.length)

            // Compute face normals and accumulate to vertices
            if (indices) {
              const indicesArray = indices.getArray()
              for (let i = 0; i < indicesArray.length; i += 3) {
                const a = indicesArray[i] * itemSize
                const b = indicesArray[i + 1] * itemSize
                const c = indicesArray[i + 2] * itemSize

                // Get vertices
                const ax = positions[a], ay = positions[a + 1], az = positions[a + 2]
                const bx = positions[b], by = positions[b + 1], bz = positions[b + 2]
                const cx = positions[c], cy = positions[c + 1], cz = positions[c + 2]

                // Compute edge vectors
                const ex1 = bx - ax, ey1 = by - ay, ez1 = bz - az
                const ex2 = cx - ax, ey2 = cy - ay, ez2 = cz - az

                // Cross product for face normal
                const nx = ey1 * ez2 - ez1 * ey2
                const ny = ez1 * ex2 - ex1 * ez2
                const nz = ex1 * ey2 - ey1 * ex2

                // Accumulate to all three vertices
                normals[a] += nx
                normals[a + 1] += ny
                normals[a + 2] += nz
                normals[b] += nx
                normals[b + 1] += ny
                normals[b + 2] += nz
                normals[c] += nx
                normals[c + 1] += ny
                normals[c + 2] += nz
              }
            } else {
              // Non-indexed: each 3 vertices = 1 face
              for (let i = 0; i < positions.length; i += itemSize * 3) {
                const ax = positions[i], ay = positions[i + 1], az = positions[i + 2]
                const bx = positions[i + itemSize], by = positions[i + itemSize + 1], bz = positions[i + itemSize + 2]
                const cx = positions[i + itemSize * 2], cy = positions[i + itemSize * 2 + 1], cz = positions[i + itemSize * 2 + 2]

                const ex1 = bx - ax, ey1 = by - ay, ez1 = bz - az
                const ex2 = cx - ax, ey2 = cy - ay, ez2 = cz - az

                const nx = ey1 * ez2 - ez1 * ey2
                const ny = ez1 * ex2 - ex1 * ez2
                const nz = ex1 * ey2 - ey1 * ex2

                normals[i] += nx
                normals[i + 1] += ny
                normals[i + 2] += nz
                normals[i + itemSize] += nx
                normals[i + itemSize + 1] += ny
                normals[i + itemSize + 2] += nz
                normals[i + itemSize * 2] += nx
                normals[i + itemSize * 2 + 1] += ny
                normals[i + itemSize * 2 + 2] += nz
              }
            }

            // Normalize all vectors
            for (let i = 0; i < normals.length; i += 3) {
              const nx = normals[i], ny = normals[i + 1], nz = normals[i + 2]
              const len = Math.sqrt(nx * nx + ny * ny + nz * nz)
              if (len > 0) {
                normals[i] /= len
                normals[i + 1] /= len
                normals[i + 2] /= len
              }
            }

            // Create and set NORMAL attribute
            const normalAccessor = doc.createAccessor().setType('VEC3').setArray(normals)
            prim.setAttribute('NORMAL', normalAccessor)
            fixedCount++
          }
        })
      })

    // Write back to GLB
    await io.write(outputPath, doc)

    const newSize = statSync(outputPath).size
    const delta = newSize - origSize
    const sign = delta > 0 ? '+' : ''
    console.log(
      `✓ ${filename} (${primitiveCount} prim${primitiveCount !== 1 ? 's' : ''}, fixed ${fixedCount}) [${sign}${delta} bytes]`
    )
    processed++
  } catch (err) {
    console.error(`✗ ${filename}: ${err instanceof Error ? err.message : String(err)}`)
    errors++
  }
}

(async () => {
  console.log(`\nProcessing ${files.length} file(s)...\n`)

  for (const file of files) {
    await processFile(file)
  }

  console.log(`\n${processed}/${files.length} files processed successfully`)
  if (errors > 0) {
    console.log(`${errors} error(s) encountered`)
    process.exit(1)
  }
})()
