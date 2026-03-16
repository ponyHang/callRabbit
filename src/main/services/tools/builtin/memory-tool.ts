import type { ToolDefinition } from '../../../../shared/types'
import { registerTool } from '../tool-registry'
import { MemoryRepo } from '../../../database/repositories'
import { logger } from '../../../../shared/utils/logger'

const TAG = 'MemoryTool'

const memorySearchDef: ToolDefinition = {
  name: 'memory_search',
  description: 'Search your memories for relevant information. Use this to recall information from previous conversations.',
  category: 'memory',
  parameters: {
    type: 'object',
    properties: {
      query: {
        type: 'string',
        description: 'Search query to find relevant memories'
      }
    },
    required: ['query']
  }
}

const memorySaveDef: ToolDefinition = {
  name: 'memory_save',
  description: 'Save important information to long-term memory for future reference.',
  category: 'memory',
  parameters: {
    type: 'object',
    properties: {
      key: {
        type: 'string',
        description: 'A short label or key for this memory'
      },
      content: {
        type: 'string',
        description: 'The content to remember'
      },
      layer: {
        type: 'string',
        enum: ['semantic', 'user_profile', 'global'],
        description: 'Memory layer: semantic (facts), user_profile (user preferences), global (general knowledge)'
      }
    },
    required: ['key', 'content']
  }
}

const memoryDeleteDef: ToolDefinition = {
  name: 'memory_delete',
  description: 'Delete a specific memory by its ID.',
  category: 'memory',
  parameters: {
    type: 'object',
    properties: {
      id: {
        type: 'string',
        description: 'The ID of the memory to delete'
      }
    },
    required: ['id']
  }
}

async function memorySearchHandler(args: Record<string, unknown>): Promise<string> {
  const query = args.query as string
  if (!query) throw new Error('query is required')

  const results = MemoryRepo.search(query)
  if (results.length === 0) {
    return 'No memories found matching the query.'
  }

  return results
    .slice(0, 10)
    .map(m => `[${m.layer}] ${m.key}: ${m.content} (id: ${m.id})`)
    .join('\n')
}

async function memorySaveHandler(args: Record<string, unknown>): Promise<string> {
  const key = args.key as string
  const content = args.content as string
  const layer = (args.layer as string) || 'semantic'

  if (!key || !content) throw new Error('key and content are required')

  const now = Date.now()
  const memory = MemoryRepo.create({
    layer: layer as any,
    key,
    content,
    source: 'tool',
    createdAt: now,
    updatedAt: now
  })

  logger.info(TAG, `Saved memory: ${key} [${layer}]`)
  return `Memory saved successfully. ID: ${memory.id}`
}

async function memoryDeleteHandler(args: Record<string, unknown>): Promise<string> {
  const id = args.id as string
  if (!id) throw new Error('id is required')

  MemoryRepo.delete(id)
  return `Memory ${id} deleted successfully.`
}

export function registerMemoryTools(): void {
  registerTool(memorySearchDef, memorySearchHandler)
  registerTool(memorySaveDef, memorySaveHandler)
  registerTool(memoryDeleteDef, memoryDeleteHandler)
}
