/**
 * Agent Loader
 *
 * Discovers and loads agents from built-in and user directories.
 */

import * as fs from 'fs'
import * as path from 'path'
import { app } from 'electron'
import type { Agent } from '../../../shared/types'
import { parseAgentManifest } from './agent-manifest-parser'
import { logger } from '../../../shared/utils/logger'
import { resolveBuiltinResourceDir } from '../hub/builtin-resource-dir'

const TAG = 'AgentLoader'

function getBuiltinAgentsDir(): string {
  return resolveBuiltinResourceDir('agents')
}

/**
 * Discover and load agents from both built-in and user directories.
 */
export function discoverAgents(): Agent[] {
  const agents: Agent[] = []

  // Built-in agents from resources/agents/
  const builtinDir = getBuiltinAgentsDir()
  if (fs.existsSync(builtinDir)) {
    const builtinAgents = loadAgentsFromDir(builtinDir, true)
    agents.push(...builtinAgents)
  }

  // User agents from {userData}/agents/
  const userDir = path.join(app.getPath('userData'), 'agents')
  if (fs.existsSync(userDir)) {
    const userAgents = loadAgentsFromDir(userDir, false)
    agents.push(...userAgents)
  } else {
    try {
      fs.mkdirSync(userDir, { recursive: true })
    } catch {
      // Ignore
    }
  }

  return agents
}

function loadAgentsFromDir(dir: string, isBuiltin: boolean): Agent[] {
  const agents: Agent[] = []

  let entries: string[]
  try {
    entries = fs.readdirSync(dir)
  } catch {
    return agents
  }

  for (const entry of entries) {
    const agentDir = path.join(dir, entry)
    const stat = fs.statSync(agentDir)
    if (!stat.isDirectory()) continue

    const manifestPath = path.join(agentDir, 'AGENT.md')
    if (!fs.existsSync(manifestPath)) continue

    try {
      const content = fs.readFileSync(manifestPath, 'utf-8')
      const manifest = parseAgentManifest(content)
      const now = Date.now()

      agents.push({
        id: `${isBuiltin ? 'builtin' : 'user'}:${entry}`,
        dirName: entry,
        name: manifest.name,
        description: manifest.description,
        systemPrompt: manifest.systemPrompt,
        icon: manifest.icon,
        category: manifest.category,
        skills: manifest.skills,
        maxIterations: manifest.maxIterations ?? 10,
        timeout: manifest.timeout ?? 120,
        isBuiltin,
        isEnabled: true,
        source: isBuiltin ? 'builtin' : 'user',
        createdAt: now,
        updatedAt: now
      })

      logger.info(TAG, `Loaded agent: ${manifest.name} from ${agentDir}`)
    } catch (error: any) {
      logger.warn(TAG, `Failed to load agent from ${agentDir}: ${error.message}`)
    }
  }

  return agents
}
