import type { ToolDefinition } from '../../../shared/types'
import { logger } from '../../../shared/utils/logger'

const TAG = 'ToolRegistry'

export interface RegisteredTool {
  definition: ToolDefinition
  handler: (args: Record<string, unknown>) => Promise<string>
}

const registry = new Map<string, RegisteredTool>()

export function registerTool(definition: ToolDefinition, handler: (args: Record<string, unknown>) => Promise<string>): void {
  if (registry.has(definition.name)) {
    logger.warn(TAG, `Tool "${definition.name}" already registered, overwriting`)
  }
  registry.set(definition.name, { definition, handler })
  logger.info(TAG, `Registered tool: ${definition.name} [${definition.category}]`)
}

export function unregisterTool(name: string): boolean {
  const removed = registry.delete(name)
  if (removed) {
    logger.info(TAG, `Unregistered tool: ${name}`)
  }
  return removed
}

export function getTool(name: string): RegisteredTool | undefined {
  return registry.get(name)
}

export function getAllTools(): RegisteredTool[] {
  return Array.from(registry.values())
}

export function getToolDefinitions(): ToolDefinition[] {
  return Array.from(registry.values()).map(t => t.definition)
}

export function clearAllTools(): void {
  registry.clear()
  logger.info(TAG, 'All tools cleared')
}
