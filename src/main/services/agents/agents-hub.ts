/**
 * Agent Hub Service
 *
 * Manages fetching, installing, and uninstalling agent packages.
 * Combines built-in, user-created, preset, and online agent listings.
 */

import { app } from 'electron'
import path from 'path'
import fs from 'fs'
import { logger } from '../../../shared/utils/logger'
import { getAgentManager } from './agent-manager'
import { parseAgentManifest } from './agent-manifest-parser'
import { PRESET_AGENT_PACKAGES } from '../../../shared/constants/agent-registry'
import type { PresetAgentPackage } from '../../../shared/constants/agent-registry'
import type { AgentPackage } from '../../../shared/types'
import { derivePackageSeedFromSource, fetchFirstAvailableManifest, sanitizePackageId } from '../hub/source-resolver'
import { resolveBuiltinResourceDir } from '../hub/builtin-resource-dir'

const TAG = 'AgentHub'

const REGISTRY_URL = 'https://raw.githubusercontent.com/nicekid1/gorabbit-agents/main/registry.json'
const CACHE_TTL = 15 * 60 * 1000

let registryCache: { data: AgentHubPackage[]; fetchedAt: number } | null = null

export interface AgentHubPackage extends AgentPackage {
  dirName?: string
  source: 'online' | 'builtin' | 'user' | 'preset'
  icon?: string
  skills?: string[]
  systemPrompt?: string
  maxIterations?: number
  timeout?: number
}

function resolveAgentPackageDirName(pkg: Pick<AgentHubPackage, 'id' | 'name' | 'dirName'>): string {
  if (pkg.dirName) return pkg.dirName
  return sanitizePackageId(pkg.id || pkg.name)
}

function annotateInstalled(packages: AgentHubPackage[]): AgentHubPackage[] {
  const agentsDir = getAgentsDir()
  const installedAgents = getAgentManager().listAgents()

  return packages.map(pkg => {
    const dirName = resolveAgentPackageDirName(pkg)
    return {
      ...pkg,
      dirName,
      installed: fs.existsSync(path.join(agentsDir, dirName)) ||
        installedAgents.some(agent => agent.dirName === dirName || agent.id === `user:${dirName}`)
    }
  })
}

function getAgentsDir(): string {
  const dir = path.join(app.getPath('userData'), 'agents')
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true })
  }
  return dir
}

function getBuiltinAgentsDir(): string {
  return resolveBuiltinResourceDir('agents')
}

/**
 * Fetch agent packages from remote registry.
 */
export async function fetchAgentRegistry(): Promise<AgentHubPackage[]> {
  if (registryCache && Date.now() - registryCache.fetchedAt < CACHE_TTL) {
    return registryCache.data
  }

  try {
    const response = await fetch(REGISTRY_URL, {
      signal: AbortSignal.timeout(10_000)
    })
    if (!response.ok) {
      throw new Error(`Registry fetch failed: ${response.status}`)
    }
    const data = await response.json() as { packages: AgentHubPackage[] }
    registryCache = {
      data: annotateInstalled(data.packages || []),
      fetchedAt: Date.now()
    }
    logger.info(TAG, `Fetched ${registryCache.data.length} agent packages from registry`)
    return registryCache.data
  } catch (e) {
    logger.warn(TAG, 'Failed to fetch agent registry:', e)
    return registryCache?.data || []
  }
}

/**
 * Read built-in agents from resources/agents/ and convert to hub package format.
 */
export function getBuiltinAgentsAsPackages(): AgentHubPackage[] {
  const builtinDir = getBuiltinAgentsDir()
  const packages: AgentHubPackage[] = []

  if (!fs.existsSync(builtinDir)) {
    return packages
  }

  const agents = getAgentManager().listAgents().filter(a => a.isBuiltin)
  for (const agent of agents) {
    packages.push({
      id: agent.id,
      dirName: agent.dirName,
      name: agent.name,
      version: '1.0.0',
      description: agent.description,
      author: 'GoRabbit',
      category: agent.category || 'general',
      tags: agent.skills.slice(0, 5),
      downloadUrl: '',
      installed: true,
      source: 'builtin',
      icon: agent.icon,
      skills: agent.skills
    })
  }

  return packages
}

/**
 * Convert preset agent packages to hub package format,
 * checking each one's installation status.
 */
export function getPresetAgentsAsPackages(): AgentHubPackage[] {
  const agentsDir = getAgentsDir()
  const installedAgents = getAgentManager().listAgents()

  return PRESET_AGENT_PACKAGES.map((preset: PresetAgentPackage) => {
    const dirName = sanitizePackageId(preset.id || preset.name)
    const isInstalled = fs.existsSync(path.join(agentsDir, dirName)) ||
      installedAgents.some(agent => agent.dirName === dirName || agent.id === `user:${dirName}`)

    return {
      id: preset.id,
      dirName,
      name: preset.name,
      version: preset.version,
      description: preset.description,
      author: preset.author,
      category: preset.category,
      tags: preset.tags,
      downloadUrl: '',
      installed: isInstalled,
      source: 'preset' as const,
      icon: preset.icon,
      skills: preset.skills,
      systemPrompt: preset.systemPrompt,
      maxIterations: preset.maxIterations,
      timeout: preset.timeout
    }
  })
}

function buildAgentManifestContent(
  name: string,
  description: string,
  systemPrompt: string,
  version = '1.0.0'
): string {
  const esc = (value: string) => value.replace(/"/g, '\\"')
  return `---
name: "${esc(name)}"
version: "${esc(version)}"
description: "${esc(description)}"
icon: "robot"
category: "general"
skills:
  # no skills
maxIterations: 10
timeout: 120
---

## System Prompt
${systemPrompt.trim() || `你是${name}。${description}`}
`
}

/**
 * Get user-created agents as hub packages (excludes builtin, online, and preset).
 */
function getUserAgentsAsPackages(onlineIds: Set<string>, presetIds: Set<string>): AgentHubPackage[] {
  const agents = getAgentManager().listAgents().filter(agent =>
    !agent.isBuiltin &&
    !onlineIds.has(agent.dirName) &&
    !presetIds.has(agent.dirName)
  )

  return agents.map(agent => ({
    id: agent.dirName,
    dirName: agent.dirName,
    name: agent.name,
    version: '1.0.0',
    description: agent.description,
    author: '用户',
    category: agent.category || 'custom',
    tags: agent.skills.slice(0, 5),
    downloadUrl: '',
    installed: true,
    source: 'user' as const,
    icon: agent.icon,
    skills: agent.skills
  }))
}

/**
 * Fetch a combined list of all agent packages from four sources:
 * 1. Built-in agents (tagged as 'builtin')
 * 2. User-created agents (tagged as 'user')
 * 3. Preset agents from constants (tagged as 'preset')
 * 4. Online registry (tagged as 'online')
 */
export async function fetchCombinedAgentList(): Promise<AgentHubPackage[]> {
  // 1) Online packages
  const onlinePackages = await fetchAgentRegistry()
  const onlineTagged: AgentHubPackage[] = onlinePackages.map(pkg => ({
    ...pkg,
    dirName: resolveAgentPackageDirName(pkg),
    source: 'online' as const
  }))
  const onlineIds = new Set(onlineTagged.map(pkg => resolveAgentPackageDirName(pkg)))

  // 2) Built-in packages
  const builtinPackages = getBuiltinAgentsAsPackages()

  // 3) Preset packages
  const presetPackages = getPresetAgentsAsPackages()
  const presetIds = new Set(presetPackages.map(pkg => resolveAgentPackageDirName(pkg)))

  // 4) User-created packages
  const userPackages = getUserAgentsAsPackages(onlineIds, presetIds)

  // Merge: builtin → user → preset → online
  const combined: AgentHubPackage[] = [
    ...builtinPackages,
    ...userPackages,
    ...presetPackages,
    ...onlineTagged
  ]

  // Deduplicate by name
  const seen = new Set<string>()
  const deduped: AgentHubPackage[] = []
  for (const pkg of combined) {
    const key = pkg.name.toLowerCase()
    if (!seen.has(key)) {
      seen.add(key)
      deduped.push(pkg)
    }
  }

  logger.info(TAG, `Combined agent list: ${builtinPackages.length} builtin, ${userPackages.length} user, ${presetPackages.length} preset, ${onlineTagged.length} online => ${deduped.length} total`)
  return deduped
}

/**
 * Install an agent package by creating AGENT.md in {userData}/agents/{id}/.
 * For preset packages, generate from preset data directly.
 */
export async function installAgentPackage(pkg: AgentHubPackage): Promise<boolean> {
  try {
    const agentsDir = getAgentsDir()
    const dirName = resolveAgentPackageDirName(pkg)
    const pkgDir = path.join(agentsDir, dirName)

    // Create directory
    if (!fs.existsSync(pkgDir)) {
      fs.mkdirSync(pkgDir, { recursive: true })
    }

    // Build AGENT.md content
    const skills = pkg.skills || []
    const skillsYaml = skills.length > 0
      ? skills.map(s => `  - ${s}`).join('\n')
      : '  # no skills'

    const systemPrompt = pkg.systemPrompt || `你是${pkg.name}。${pkg.description}`

    // Quote YAML string values to prevent parsing issues with special characters
    const esc = (s: string) => s.replace(/"/g, '\\"')
    const agentMd = `---
name: "${esc(pkg.name)}"
version: "${esc(pkg.version)}"
description: "${esc(pkg.description)}"
icon: "${esc(pkg.icon || 'robot')}"
category: "${esc(pkg.category || 'general')}"
skills:
${skillsYaml}
maxIterations: ${pkg.maxIterations || 10}
timeout: ${pkg.timeout || 120}
---

## System Prompt
${systemPrompt}
`
    fs.writeFileSync(path.join(pkgDir, 'AGENT.md'), agentMd, 'utf-8')

    logger.info(TAG, `Installed agent package: ${pkg.name} → ${pkgDir}`)

    // Reload agent manager (non-fatal: file is already saved)
    try {
      getAgentManager().reloadAll()
    } catch (reloadErr) {
      logger.warn(TAG, 'Agent reload after install had errors (non-fatal):', reloadErr)
    }

    // Invalidate registry cache
    registryCache = null

    return true
  } catch (e) {
    logger.error(TAG, `Failed to install agent package ${pkg.id}:`, e)
    return false
  }
}

export async function installAgentPackageFromSource(source: string): Promise<{ success: boolean; message: string }> {
  const trimmedSource = source.trim()
  if (!trimmedSource) {
    return { success: false, message: '请输入 GitHub 仓库地址、owner/repo 或原始 AGENT.md 链接。' }
  }

  try {
    const { content, resolvedUrl } = await fetchFirstAvailableManifest(trimmedSource, 'AGENT.md')
    const fallbackName = derivePackageSeedFromSource(trimmedSource)
    const fallbackDescription = `Installed from ${resolvedUrl}`

    let agentMdContent = content
    try {
      if (!agentMdContent.trimStart().startsWith('---')) {
        throw new Error('Missing frontmatter')
      }
      parseAgentManifest(agentMdContent)
    } catch {
      agentMdContent = buildAgentManifestContent(fallbackName, fallbackDescription, content)
    }

    const manifest = parseAgentManifest(agentMdContent)
    const pkgId = sanitizePackageId(manifest.name || fallbackName)
    const pkgDir = path.join(getAgentsDir(), pkgId)
    if (!fs.existsSync(pkgDir)) {
      fs.mkdirSync(pkgDir, { recursive: true })
    }

    fs.writeFileSync(path.join(pkgDir, 'AGENT.md'), agentMdContent, 'utf-8')

    try {
      getAgentManager().reloadAll()
    } catch (reloadErr) {
      logger.warn(TAG, 'Agent reload after source install had errors (non-fatal):', reloadErr)
    }

    registryCache = null
    logger.info(TAG, `Installed agent from source: ${resolvedUrl} -> ${pkgDir}`)

    return {
      success: true,
      message: `已从链接安装 Agent：${manifest.name || fallbackName}`
    }
  } catch (error: any) {
    logger.error(TAG, `Failed to install agent from source ${trimmedSource}:`, error)
    return {
      success: false,
      message: error?.message || '从链接安装 Agent 失败。'
    }
  }
}

/**
 * Uninstall an agent package by removing its directory.
 */
export async function uninstallAgentPackage(pkgId: string): Promise<boolean> {
  try {
    const agentsDir = getAgentsDir()
    const pkgDir = path.join(agentsDir, sanitizePackageId(pkgId))

    if (fs.existsSync(pkgDir)) {
      fs.rmSync(pkgDir, { recursive: true, force: true })
    }

    // Reload agent manager
    getAgentManager().reloadAll()
    logger.info(TAG, `Uninstalled agent package: ${pkgId}`)

    // Invalidate cache
    registryCache = null

    return true
  } catch (e) {
    logger.error(TAG, `Failed to uninstall agent package ${pkgId}:`, e)
    return false
  }
}
