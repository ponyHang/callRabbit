/**
 * Agent Manifest Parser
 *
 * Parses AGENT.md files with YAML frontmatter + Markdown system prompt.
 */

import type { AgentManifest } from '../../../shared/types'

/**
 * Parse an AGENT.md file content into an AgentManifest.
 *
 * Format:
 * ---
 * name: Agent Name
 * version: 1.0.0
 * description: Agent description
 * icon: brain
 * category: research
 * skills:
 *   - web-browser
 *   - research-assistant
 * maxIterations: 15
 * timeout: 180
 * ---
 *
 * ## System Prompt
 * You are a research AI assistant...
 */
export function parseAgentManifest(content: string): AgentManifest {
  // Normalize CRLF to LF (Windows line endings break regex parsing)
  content = content.replace(/\r\n/g, '\n').replace(/\r/g, '\n')

  const frontmatterMatch = content.match(/^---\s*\n([\s\S]*?)\n---/)
  if (!frontmatterMatch) {
    throw new Error('No YAML frontmatter found in AGENT.md')
  }

  const yaml = frontmatterMatch[1]
  const body = content.slice(frontmatterMatch[0].length).trim()

  // Parse YAML frontmatter (simple key-value + list parser)
  const name = extractYamlString(yaml, 'name') || 'Unnamed Agent'
  const version = extractYamlString(yaml, 'version') || '1.0.0'
  const description = extractYamlString(yaml, 'description') || ''
  const icon = extractYamlString(yaml, 'icon')
  const category = extractYamlString(yaml, 'category')
  const skills = extractYamlList(yaml, 'skills')
  const maxIterations = extractYamlNumber(yaml, 'maxIterations')
  const timeout = extractYamlNumber(yaml, 'timeout')

  // Extract system prompt from body
  let systemPrompt = ''
  const promptMatch = body.match(/##\s*System\s*Prompt\s*\n([\s\S]*)/)
  if (promptMatch) {
    systemPrompt = promptMatch[1].trim()
  } else {
    // If no ## System Prompt header, use entire body
    systemPrompt = body
  }

  return {
    name,
    version,
    description,
    systemPrompt,
    icon,
    category,
    skills,
    maxIterations,
    timeout
  }
}

function extractYamlString(yaml: string, key: string): string | undefined {
  const regex = new RegExp(`^${key}:\\s*(.+)$`, 'm')
  const match = yaml.match(regex)
  return match?.[1]?.trim().replace(/^['"]|['"]$/g, '') || undefined
}

function extractYamlNumber(yaml: string, key: string): number | undefined {
  const str = extractYamlString(yaml, key)
  if (!str) return undefined
  const num = parseInt(str, 10)
  return isNaN(num) ? undefined : num
}

function extractYamlList(yaml: string, key: string): string[] {
  const items: string[] = []
  const lines = yaml.split('\n')
  const keyPattern = new RegExp(`^${key}:\\s*$`)
  let inList = false

  for (const line of lines) {
    if (!inList) {
      if (keyPattern.test(line)) {
        inList = true
      }
    } else {
      const itemMatch = line.match(/^\s+-\s+(.+)$/)
      if (itemMatch) {
        items.push(itemMatch[1].trim().replace(/^['"]|['"]$/g, ''))
      } else if (line.trim() === '' || /^\s+#/.test(line)) {
        // Empty or comment line inside list block — skip
        continue
      } else if (/^\S/.test(line)) {
        // Non-indented non-empty line means the list block ended
        break
      }
      // Indented non-list lines (unusual): skip
    }
  }

  return items
}
