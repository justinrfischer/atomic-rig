/**
 * MCP tool registrations for Atomic Rig
 *
 * COORDINATE SPACE (critical — read before writing transforms):
 *   All bit transform values are in Armature-local space.
 *   The Armature root has scale=0.01 (Mixamo centimetre→metre convention).
 *   Multiply any desired world-metre value by 100 to get the local value.
 *     e.g. 0.5 m wide chest  → scale[0]    = 50
 *     e.g. +0.2 m above bone → position[1] = 20
 *   Rotation: Euler XYZ in RADIANS — 90° = 1.5708, 45° = 0.7854
 */

import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import * as client from './client.js'

// ── Tool definitions ──────────────────────────────────────────────────────────

const TOOLS = [
  {
    name: 'list_user_bits',
    description: 'List custom bits uploaded by the authenticated user.',
    inputSchema: { type: 'object' as const, properties: {} },
  },
  {
    name: 'list_collections',
    description: "List the user's saved bit collections.",
    inputSchema: { type: 'object' as const, properties: {} },
  },
  {
    name: 'get_collection',
    description: 'Get full data for a specific bit collection.',
    inputSchema: {
      type: 'object' as const,
      properties: { id: { type: 'string', description: 'Collection ID' } },
      required: ['id'],
    },
  },
  {
    name: 'create_collection',
    description: 'Create a new bit collection.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        name: { type: 'string' },
        description: { type: 'string' },
        data: { type: 'object', description: 'Collection data JSON' },
        tags: { type: 'array', items: { type: 'string' } },
      },
      required: ['name', 'data'],
    },
  },
  {
    name: 'update_collection',
    description: 'Update an existing bit collection.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        id: { type: 'string' },
        name: { type: 'string' },
        description: { type: 'string' },
        data: { type: 'object' },
        tags: { type: 'array', items: { type: 'string' } },
      },
      required: ['id'],
    },
  },
  {
    name: 'delete_collection',
    description: 'Delete a bit collection.',
    inputSchema: {
      type: 'object' as const,
      properties: { id: { type: 'string' } },
      required: ['id'],
    },
  },
  {
    name: 'list_avatars',
    description: "List the user's saved avatars.",
    inputSchema: { type: 'object' as const, properties: {} },
  },
  {
    name: 'get_avatar',
    description: 'Get full avatar JSON including all placed bits.',
    inputSchema: {
      type: 'object' as const,
      properties: { avatarId: { type: 'string', description: 'Avatar ID' } },
      required: ['avatarId'],
    },
  },
  {
    name: 'create_avatar',
    description: 'Save a new avatar.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        name: { type: 'string' },
        description: { type: 'string' },
        data: { type: 'object', description: 'Avatar data JSON (bits array etc.)' },
      },
      required: ['name', 'data'],
    },
  },
  {
    name: 'update_avatar',
    description: 'Rename, re-describe, or replace the full bit data of an existing avatar.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        avatarId: { type: 'string' },
        name: { type: 'string' },
        description: { type: 'string' },
        data: { type: 'object', description: 'Full avatar data JSON (replaces existing bits array). Use list_avatar_bits to read first.' },
      },
      required: ['avatarId'],
    },
  },
  {
    name: 'clone_avatar',
    description: 'Duplicate an avatar (snapshot/rollback point). Creates a copy with "(Copy)" appended to the name. Use before large edit sessions as a safety checkpoint.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        avatarId: { type: 'string', description: 'Avatar to clone' },
        name: { type: 'string', description: 'Name for the copy (defaults to original name + " (Copy)")' },
      },
      required: ['avatarId'],
    },
  },
  {
    name: 'get_export_link',
    description: 'Get an editor URL to open an avatar for GLB export.',
    inputSchema: {
      type: 'object' as const,
      properties: { avatarId: { type: 'string' } },
      required: ['avatarId'],
    },
  },
  {
    name: 'list_avatar_bits',
    description: 'List all bit instances placed on an avatar.',
    inputSchema: {
      type: 'object' as const,
      properties: { avatarId: { type: 'string' } },
      required: ['avatarId'],
    },
  },
  {
    name: 'add_bit',
    description: 'Place a user-uploaded bit onto an avatar. TRANSFORM SCALE: all values are Armature-local (×100 vs world metres). Example: 0.3m box → scale [30,30,30].',
    inputSchema: {
      type: 'object' as const,
      properties: {
        avatarId: { type: 'string' },
        bitId: { type: 'string', description: 'ID of the bit to place' },
        boneAttachment: { type: 'string', description: 'Bone name to attach to (use list_bones)' },
        transform: { type: 'object', description: '{ position?: [x,y,z], rotation?: [x,y,z] radians, scale?: [x,y,z] } — all values ×100 vs world metres' },
        materialSlotId: { type: 'string' },
      },
      required: ['avatarId', 'bitId'],
    },
  },
  {
    name: 'add_starter_bit',
    description: 'Place a catalog/starter bit onto an avatar. TRANSFORM SCALE: all values are Armature-local (×100 vs world metres). To place a 0.4m-wide box: scale=[40,40,40]. To offset 0.1m along Y: position=[0,10,0]. Rotation is Euler XYZ in radians.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        avatarId: { type: 'string' },
        starterBitId: { type: 'string', description: 'ID from the catalog (use list_catalog)' },
        boneAttachment: { type: 'string', description: 'Bone name to attach to (use list_bones)' },
        transform: { type: 'object', description: '{ position?: [x,y,z], rotation?: [x,y,z] radians Euler XYZ, scale?: [x,y,z] } — multiply desired world-metre values by 100' },
      },
      required: ['avatarId', 'starterBitId'],
    },
  },
  {
    name: 'add_starter_bits',
    description: 'Place multiple catalog/starter bits onto an avatar in one call. Each bit uses the same transform coordinate space as add_starter_bit (all values ×100 vs world metres). Returns array of { instanceId, starterBitId, ok, error? } results.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        avatarId: { type: 'string' },
        bits: {
          type: 'array',
          description: 'Array of bits to add',
          items: {
            type: 'object',
            properties: {
              starterBitId: { type: 'string', description: 'ID from the catalog' },
              boneAttachment: { type: 'string', description: 'Bone name (use list_bones)' },
              transform: { type: 'object', description: '{ position?, rotation?, scale? } — values ×100 vs world metres' },
            },
            required: ['starterBitId'],
          },
        },
      },
      required: ['avatarId', 'bits'],
    },
  },
  {
    name: 'remove_bit',
    description: 'Remove a placed bit instance from an avatar.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        avatarId: { type: 'string' },
        instanceId: { type: 'string' },
      },
      required: ['avatarId', 'instanceId'],
    },
  },
  {
    name: 'duplicate_bit',
    description: 'Clone a placed bit instance with a new ID. Optionally offset the copy\'s transform.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        avatarId: { type: 'string' },
        instanceId: { type: 'string' },
        transform: { type: 'object', description: 'Optional transform override for the copy' },
      },
      required: ['avatarId', 'instanceId'],
    },
  },
  {
    name: 'transform_bit',
    description: 'Move, rotate, or scale a placed bit instance. COORDINATE SPACE: values are Armature-local (×100 vs world metres). Rotation is Euler XYZ in RADIANS (90° = 1.5708). Example: move bit 0.1m up on Y → position=[0,10,0]. Scale 0.3m sphere → scale=[30,30,30].',
    inputSchema: {
      type: 'object' as const,
      properties: {
        avatarId: { type: 'string' },
        instanceId: { type: 'string' },
        position: { type: 'array', items: { type: 'number' }, description: '[x, y, z] in Armature-local units (world metres × 100)' },
        rotation: { type: 'array', items: { type: 'number' }, description: '[x, y, z] Euler XYZ in radians' },
        scale: { type: 'array', items: { type: 'number' }, description: '[x, y, z] in Armature-local units (world metres × 100)' },
      },
      required: ['avatarId', 'instanceId'],
    },
  },
  {
    name: 'attach_bit_to_bone',
    description: 'Re-parent a placed bit to a different skeleton bone.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        avatarId: { type: 'string' },
        instanceId: { type: 'string' },
        boneName: { type: 'string', description: 'Mixamo bone name (use list_bones for valid values)' },
      },
      required: ['avatarId', 'instanceId', 'boneName'],
    },
  },
  {
    name: 'change_bit_material',
    description: 'Assign a different named material slot to a placed bit.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        avatarId: { type: 'string' },
        instanceId: { type: 'string' },
        materialSlotId: { type: 'string' },
      },
      required: ['avatarId', 'instanceId', 'materialSlotId'],
    },
  },
  {
    name: 'edit_bit_material_properties',
    description: 'Fine-tune PBR material overrides on a placed bit (color, roughness, metalness, opacity, emissive).',
    inputSchema: {
      type: 'object' as const,
      properties: {
        avatarId: { type: 'string' },
        instanceId: { type: 'string' },
        color: { type: 'string', description: 'Hex color e.g. "#ff0000"' },
        roughness: { type: 'number', minimum: 0, maximum: 1 },
        metalness: { type: 'number', minimum: 0, maximum: 1 },
        opacity: { type: 'number', minimum: 0, maximum: 1 },
        emissive: { type: 'string', description: 'Hex emissive color' },
        emissiveIntensity: { type: 'number', minimum: 0 },
      },
      required: ['avatarId', 'instanceId'],
    },
  },
  {
    name: 'list_catalog',
    description: 'Browse the available primitive and starter bit catalog. Use category="primitives" to list built-in shapes (box, sphere, cylinder, capsule, cone, torus).',
    inputSchema: {
      type: 'object' as const,
      properties: {
        category: { type: 'string', description: 'Filter by category (e.g. "primitives", "head", "torso")' },
        tags: { type: 'array', items: { type: 'string' }, description: 'Filter by tags (OR match)' },
      },
    },
  },
  {
    name: 'add_primitive_bit',
    description: 'Place a built-in primitive shape (box, sphere, cylinder, capsule, cone, torus) onto a bone of an avatar. TRANSFORM SCALE: all values are Armature-local (×100 vs world metres). Example: 0.4m×0.3m×0.2m chest box → scale=[40,30,20]. Rotation is Euler XYZ radians.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        avatarId: { type: 'string', description: 'Avatar to add the primitive to' },
        primitiveType: {
          type: 'string',
          enum: ['box', 'sphere', 'cylinder', 'capsule', 'cone', 'torus'],
          description: 'Shape type',
        },
        boneAttachment: { type: 'string', description: 'Bone name (use list_bones for valid names)' },
        transform: { type: 'object', description: '{ position?: [x,y,z], rotation?: [x,y,z] radians, scale?: [x,y,z] } — multiply world metres by 100' },
        color: { type: 'string', description: 'Hex color override e.g. "#ff0000" (optional)' },
      },
      required: ['avatarId', 'primitiveType'],
    },
  },
  {
    name: 'list_bones',
    description: 'List all valid Mixamo humanoid bone names for bit attachment. Also returns armatureScale (0.01) and T-pose world positions so you can compute correct local offsets. Multiply world-metre target values by 100 to get Armature-local transform values.',
    inputSchema: { type: 'object' as const, properties: {} },
  },
  {
    name: 'reset_bit_transform',
    description: "Restore a bit's transform to its default position (0,0,0) / rotation (0,0,0) / scale (1,1,1).",
    inputSchema: {
      type: 'object' as const,
      properties: {
        avatarId: { type: 'string' },
        instanceId: { type: 'string' },
      },
      required: ['avatarId', 'instanceId'],
    },
  },
]

// ── Handler dispatch ──────────────────────────────────────────────────────────

async function handleTool(name: string, args: Record<string, unknown>): Promise<unknown> {
  switch (name) {
    case 'list_catalog':
      return client.listCatalog(args as Parameters<typeof client.listCatalog>[0])
    case 'list_user_bits':
      return client.listUserBits()
    case 'list_collections':
      return client.listCollections()
    case 'get_collection':
      return client.getCollection(args.id as string)
    case 'create_collection':
      return client.createCollection(args as object)
    case 'update_collection': {
      const { id, ...rest } = args as { id: string; [k: string]: unknown }
      return client.updateCollection(id, rest)
    }
    case 'delete_collection':
      return client.deleteCollection(args.id as string)
    case 'list_avatars':
      return client.listAvatars()
    case 'get_avatar':
      // Accept avatarId (preferred) or id (legacy alias)
      return client.getAvatar((args.avatarId ?? args.id) as string)
    case 'create_avatar':
      return client.createAvatar(args as object)
    case 'update_avatar': {
      const { avatarId, id, ...rest } = args as { avatarId?: string; id?: string; [k: string]: unknown }
      return client.updateAvatar((avatarId ?? id) as string, rest)
    }
    case 'clone_avatar':
      return client.cloneAvatar(args.avatarId as string, args.name as string | undefined)
    case 'get_export_link':
      return client.getExportLink(args.avatarId as string)
    case 'list_avatar_bits':
      return client.listAvatarBits(args.avatarId as string)
    case 'add_bit': {
      const { avatarId, ...rest } = args as { avatarId: string; [k: string]: unknown }
      return client.addBit(avatarId, rest)
    }
    case 'add_starter_bit': {
      const { avatarId, starterBitId, ...rest } = args as {
        avatarId: string
        starterBitId: string
        [k: string]: unknown
      }
      return client.addBit(avatarId, { bitId: starterBitId, ...rest })
    }
    case 'add_starter_bits': {
      const { avatarId, bits } = args as {
        avatarId: string
        bits: Array<{ starterBitId: string; boneAttachment?: string; transform?: object }>
      }
      const results = []
      for (const bit of bits) {
        try {
          const res = await client.addBit(avatarId, {
            bitId: bit.starterBitId,
            boneAttachment: bit.boneAttachment,
            transform: bit.transform,
          }) as { instanceId?: string }
          results.push({ starterBitId: bit.starterBitId, ok: true, instanceId: res?.instanceId })
        } catch (err) {
          results.push({ starterBitId: bit.starterBitId, ok: false, error: err instanceof Error ? err.message : String(err) })
        }
      }
      return { results }
    }
    case 'remove_bit':
      return client.removeBit(args.avatarId as string, args.instanceId as string)
    case 'duplicate_bit':
      return client.duplicateBit(
        args.avatarId as string,
        args.instanceId as string,
        args.transform as object | undefined
      )
    case 'transform_bit': {
      const { avatarId, instanceId, ...transform } = args as {
        avatarId: string
        instanceId: string
        position?: number[]
        rotation?: number[]
        scale?: number[]
      }
      return client.transformBit(avatarId, instanceId, transform)
    }
    case 'attach_bit_to_bone':
      return client.attachBitToBone(
        args.avatarId as string,
        args.instanceId as string,
        args.boneName as string
      )
    case 'change_bit_material':
      return client.changeBitMaterial(
        args.avatarId as string,
        args.instanceId as string,
        args.materialSlotId as string
      )
    case 'edit_bit_material_properties': {
      const { avatarId, instanceId, ...overrides } = args as {
        avatarId: string
        instanceId: string
        [k: string]: unknown
      }
      return client.editBitMaterialProperties(avatarId, instanceId, overrides)
    }
    case 'add_primitive_bit': {
      const { avatarId, primitiveType, ...rest } = args as {
        avatarId: string
        primitiveType: string
        [k: string]: unknown
      }
      return client.addBit(avatarId, { bitId: `primitive-${primitiveType}`, ...rest })
    }
    case 'list_bones':
      return client.listBones()
    case 'reset_bit_transform':
      return client.resetBitTransform(args.avatarId as string, args.instanceId as string)
    default:
      throw new Error(`Unknown tool: ${name}`)
  }
}

// ── Register handlers on server ───────────────────────────────────────────────

export function registerTools(server: Server): void {
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }))

  server.setRequestHandler(CallToolRequestSchema, async (req) => {
    const { name, arguments: args = {} } = req.params
    try {
      const result = await handleTool(name, args as Record<string, unknown>)
      const text = result === undefined || result === null
        ? JSON.stringify({ ok: true })
        : JSON.stringify(result, null, 2)
      return {
        content: [{ type: 'text', text }],
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      return {
        isError: true,
        content: [{ type: 'text', text: `Error: ${message}` }],
      }
    }
  })
}
