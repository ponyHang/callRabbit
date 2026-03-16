import { RoleRepo } from '../../database/repositories'
import { listBuiltinTemplates, interpolateTemplate } from './template-loader'
import { logger } from '../../../shared/utils/logger'
import type { Role, Conversation } from '../../../shared/types'

const TAG = 'RoleManager'

/**
 * Ensures all built-in templates from the filesystem are present in the database.
 *
 * Templates are identified by name; any template file not yet in the DB will be
 * inserted as a builtin role.
 */
export function syncBuiltinRoles(): void {
  const templates = listBuiltinTemplates()
  const existing = RoleRepo.getBuiltins()
  const existingNames = new Set(existing.map((r) => r.name))

  for (const tpl of templates) {
    if (!existingNames.has(tpl.name)) {
      logger.info(TAG, `Importing builtin template: ${tpl.name}`)
      RoleRepo.create({
        name: tpl.name,
        description: `Built-in role template: ${tpl.name}`,
        systemPrompt: tpl.content,
        isBuiltin: true
      })
    }
  }
}

/**
 * Retrieve a role by ID, falling back to the database.
 *
 * Returns `null` if the role does not exist.
 */
export function getActiveRole(roleId: string): Role | null {
  const role = RoleRepo.getById(roleId)
  if (!role) {
    logger.warn(TAG, `Role not found: ${roleId}`)
    return null
  }
  return role
}

/**
 * Build the final system prompt for a conversation based on its assigned role.
 *
 * If the conversation has a `roleId`, the corresponding role's system prompt
 * template is loaded and its `{{variable}}` placeholders are replaced with the
 * role's stored variable values plus any runtime overrides.
 *
 * @param conversation The conversation to apply the role to.
 * @param roleId       The role identifier (defaults to `conversation.roleId`).
 * @param overrides    Optional extra variables to inject during interpolation.
 * @returns The fully interpolated system prompt, or an empty string if no role
 *          is assigned / found.
 */
export function applyRole(
  conversation: Conversation,
  roleId?: string,
  overrides?: Record<string, string>
): string {
  const id = roleId ?? conversation.roleId
  if (!id) {
    return ''
  }

  const role = getActiveRole(id)
  if (!role) {
    return ''
  }

  // Merge stored variables with any runtime overrides
  const variables: Record<string, string> = {
    ...(role.variables ?? {}),
    ...(overrides ?? {}),
    conversationId: conversation.id,
    conversationTitle: conversation.title
  }

  return interpolateTemplate(role.systemPrompt, variables)
}
