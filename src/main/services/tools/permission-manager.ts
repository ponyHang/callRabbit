import type { ToolCategory, PermissionMode } from '../../../shared/types'
import { logger } from '../../../shared/utils/logger'

const TAG = 'PermissionManager'

let globalMode: PermissionMode = 'ask'

const categoryDefaults: Record<ToolCategory, PermissionMode> = {
  memory: 'allow_all',
  system: 'ask',
  browser: 'ask',
  messaging: 'ask',
  file: 'ask',
  custom: 'ask'
}

const toolOverrides = new Map<string, PermissionMode>()

export function setGlobalMode(mode: PermissionMode): void {
  globalMode = mode
  logger.info(TAG, `Global permission mode set to: ${mode}`)
}

export function getGlobalMode(): PermissionMode {
  return globalMode
}

export function setCategoryDefault(category: ToolCategory, mode: PermissionMode): void {
  categoryDefaults[category] = mode
  logger.info(TAG, `Category "${category}" default set to: ${mode}`)
}

export function getCategoryDefault(category: ToolCategory): PermissionMode {
  return categoryDefaults[category] ?? globalMode
}

export function setToolOverride(toolName: string, mode: PermissionMode): void {
  toolOverrides.set(toolName, mode)
  logger.info(TAG, `Tool "${toolName}" override set to: ${mode}`)
}

export function removeToolOverride(toolName: string): void {
  toolOverrides.delete(toolName)
}

export function getToolPermission(toolName: string, category: ToolCategory): PermissionMode {
  // Priority: tool override > category default > global default
  const toolMode = toolOverrides.get(toolName)
  if (toolMode) return toolMode

  const catMode = categoryDefaults[category]
  if (catMode) return catMode

  return globalMode
}

export type PermissionCheckResult = 'allowed' | 'denied' | 'ask'

export function checkPermission(toolName: string, category: ToolCategory): PermissionCheckResult {
  const mode = getToolPermission(toolName, category)
  switch (mode) {
    case 'allow_all': return 'allowed'
    case 'deny_all': return 'denied'
    case 'ask': return 'ask'
  }
}

export function getPermissionConfig(): {
  globalMode: PermissionMode
  categoryDefaults: Record<string, PermissionMode>
  toolOverrides: Record<string, PermissionMode>
} {
  return {
    globalMode,
    categoryDefaults: { ...categoryDefaults },
    toolOverrides: Object.fromEntries(toolOverrides)
  }
}
