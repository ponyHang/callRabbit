/**
 * Agent Manager
 *
 * Singleton manager for loading, enabling, disabling, and CRUD operations on agents.
 */

import * as fs from 'fs'
import * as path from 'path'
import { app } from 'electron'
import type { Agent } from '../../../shared/types'
import { discoverAgents } from './agent-loader'
import { logger } from '../../../shared/utils/logger'

const TAG = 'AgentManager'

/** Build a consistently-formatted AGENT.md with quoted YAML string values. */
function buildAgentMd(data: Pick<Agent, 'name' | 'description' | 'icon' | 'category' | 'skills' | 'maxIterations' | 'timeout' | 'systemPrompt'>): string {
  const esc = (s: string) => (s ?? '').replace(/"/g, '\\"')
  const skillsYaml = data.skills.length > 0
    ? data.skills.map(s => `  - ${s}`).join('\n')
    : '  # no skills'

  return `---
name: "${esc(data.name)}"
version: "1.0.0"
description: "${esc(data.description)}"
icon: "${esc(data.icon || 'robot')}"
category: "${esc(data.category || 'general')}"
skills:
${skillsYaml}
maxIterations: ${data.maxIterations ?? 10}
timeout: ${data.timeout ?? 120}
---

## System Prompt
${data.systemPrompt}
`
}

class AgentManager {
  private agents: Agent[] = []
  /** Tracks explicitly-disabled agent IDs so the state survives reloadAll(). */
  private disabledIds = new Set<string>()

  constructor() {
    this.loadAll()
  }

  loadAll(): void {
    const discovered = discoverAgents()
    this.agents = discovered.map(a => ({
      ...a,
      isEnabled: !this.disabledIds.has(a.id)
    }))
    logger.info(TAG, `Loaded ${this.agents.length} agents`)
  }

  reloadAll(): void {
    this.loadAll()
  }

  listAgents(): Agent[] {
    return this.agents
  }

  getAgent(agentId: string): Agent | undefined {
    return this.agents.find(a => a.id === agentId)
  }

  enableAgent(agentId: string): void {
    this.disabledIds.delete(agentId)
    const agent = this.agents.find(a => a.id === agentId)
    if (agent) {
      agent.isEnabled = true
      logger.info(TAG, `Enabled agent: ${agent.name}`)
    }
  }

  disableAgent(agentId: string): void {
    this.disabledIds.add(agentId)
    const agent = this.agents.find(a => a.id === agentId)
    if (agent) {
      agent.isEnabled = false
      logger.info(TAG, `Disabled agent: ${agent.name}`)
    }
  }

  /**
   * Create a new user agent.
   */
  createAgent(data: Omit<Agent, 'id' | 'createdAt' | 'updatedAt'>): Agent {
    const dirName = data.dirName || data.name.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, '-').replace(/^-|-$/g, '')
    const userDir = path.join(app.getPath('userData'), 'agents', dirName)

    fs.mkdirSync(userDir, { recursive: true })

    fs.writeFileSync(path.join(userDir, 'AGENT.md'), buildAgentMd(data), 'utf-8')

    const now = Date.now()
    const agent: Agent = {
      id: `user:${dirName}`,
      dirName,
      name: data.name,
      description: data.description,
      systemPrompt: data.systemPrompt,
      icon: data.icon,
      category: data.category,
      skills: data.skills,
      maxIterations: data.maxIterations,
      timeout: data.timeout,
      isBuiltin: false,
      isEnabled: true,
      source: 'user',
      createdAt: now,
      updatedAt: now
    }

    this.agents.push(agent)
    logger.info(TAG, `Created agent: ${agent.name}`)
    return agent
  }

  /**
   * Update an existing user agent.
   */
  updateAgent(agent: Agent): void {
    const idx = this.agents.findIndex(a => a.id === agent.id)
    if (idx === -1) return
    if (this.agents[idx].isBuiltin) {
      logger.warn(TAG, 'Cannot update built-in agent')
      return
    }

    // Update AGENT.md on disk
    const userDir = path.join(app.getPath('userData'), 'agents', agent.dirName)
    if (fs.existsSync(userDir)) {
      fs.writeFileSync(path.join(userDir, 'AGENT.md'), buildAgentMd(agent), 'utf-8')
    }

    this.agents[idx] = { ...agent, updatedAt: Date.now() }
    logger.info(TAG, `Updated agent: ${agent.name}`)
  }

  /**
   * Delete a user agent.
   */
  deleteAgent(agentId: string): void {
    const agent = this.agents.find(a => a.id === agentId)
    if (!agent) return
    if (agent.isBuiltin) {
      logger.warn(TAG, 'Cannot delete built-in agent')
      return
    }

    // Remove directory
    const userDir = path.join(app.getPath('userData'), 'agents', agent.dirName)
    if (fs.existsSync(userDir)) {
      fs.rmSync(userDir, { recursive: true, force: true })
    }

    this.agents = this.agents.filter(a => a.id !== agentId)
    logger.info(TAG, `Deleted agent: ${agent.name}`)
  }
}

let instance: AgentManager | null = null

export function initAgentManager(): AgentManager {
  instance = new AgentManager()
  return instance
}

export function getAgentManager(): AgentManager {
  if (!instance) {
    instance = new AgentManager()
  }
  return instance
}
