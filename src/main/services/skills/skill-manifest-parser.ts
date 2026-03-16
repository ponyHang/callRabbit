import type { SkillManifest, ToolCategory, ToolDefinition } from '../../../shared/types'
import { logger } from '../../../shared/utils/logger'

const TAG = 'SkillManifestParser'

/**
 * Parse a SKILL.md file into a SkillManifest.
 *
 * Supported formats:
 * 1. GoRabbit-style skill packages with `## Tools` and `## System Prompt`
 * 2. Codex/OpenAI-style skill packages where the markdown body itself is the instruction body
 */
export function parseSkillManifest(content: string): SkillManifest {
  const normalizedContent = content.replace(/\r\n/g, '\n').replace(/\r/g, '\n')

  const fmMatch = normalizedContent.match(/^---\s*\n([\s\S]*?)\n---/)
  if (!fmMatch) {
    throw new Error('SKILL.md must start with YAML frontmatter (---)')
  }

  const frontmatter = fmMatch[1]
  const body = normalizedContent.slice(fmMatch[0].length).trim()

  const meta: Record<string, string> = {}
  for (const line of frontmatter.split('\n')) {
    const kv = line.match(/^(\w+)\s*:\s*(.+)$/)
    if (!kv) continue
    meta[kv[1]] = kv[2].trim().replace(/^["']|["']$/g, '')
  }

  if (!meta.name) {
    throw new Error('SKILL.md frontmatter must include "name"')
  }

  const manifest: SkillManifest = {
    name: meta.name,
    version: meta.version || '1.0.0',
    description: meta.description || '',
    tools: []
  }

  const toolsMatch = body.match(/##\s+Tools\s*\n([\s\S]*?)(?=##\s+System Prompt|$)/)
  if (toolsMatch) {
    const toolBlocks = toolsMatch[1].split(/###\s+/).filter(block => block.trim())

    for (const block of toolBlocks) {
      const lines = block.split('\n')
      const toolName = lines[0]?.trim()
      if (!toolName) continue

      const description = lines
        .slice(1)
        .find(line => line.trim() && !line.trim().startsWith('**'))
        ?.trim() || ''

      const categoryLine = lines.find(line => line.includes('**Category**'))
      const categoryMatch = categoryLine?.match(/\*\*Category\*\*\s*:\s*(\w+)/)
      const category = (categoryMatch?.[1] || 'custom') as ToolCategory

      const properties: Record<string, unknown> = {}
      const required: string[] = []
      let inParameters = false

      for (const line of lines) {
        if (line.includes('**Parameters**')) {
          inParameters = true
          continue
        }

        if (inParameters && line.trim().startsWith('-')) {
          const paramMatch = line.match(/-\s+(\w+)\s*\((\w+)(?:,\s*(required))?\)\s*:\s*(.+)/)
          if (!paramMatch) continue

          const [, paramName, paramType, paramRequired, paramDesc] = paramMatch
          properties[paramName] = {
            type: paramType,
            description: paramDesc.trim()
          }
          if (paramRequired) {
            required.push(paramName)
          }
          continue
        }

        if (inParameters && line.trim() && !line.trim().startsWith('-')) {
          inParameters = false
        }
      }

      const toolDef: ToolDefinition = {
        name: toolName,
        description,
        category,
        parameters: {
          type: 'object',
          properties,
          ...(required.length > 0 ? { required } : {})
        }
      }

      manifest.tools.push(toolDef)
    }
  }

  const promptMatch = body.match(/##\s+System Prompt\s*\n([\s\S]*)$/)
  const instructionBody = promptMatch?.[1]?.trim() || body
  if (instructionBody) {
    manifest.systemPrompt = instructionBody
  }

  logger.info(TAG, `Parsed skill: ${manifest.name} (${manifest.tools.length} tools)`)
  return manifest
}
