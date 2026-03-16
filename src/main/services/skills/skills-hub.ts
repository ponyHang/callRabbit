import fs from 'fs'
import path from 'path'
import { app } from 'electron'
import { PRESET_SKILL_PACKAGES } from '../../../shared/constants/skill-registry'
import type { PresetSkillPackage } from '../../../shared/constants/skill-registry'
import { logger } from '../../../shared/utils/logger'
import { resolveBuiltinResourceDir } from '../hub/builtin-resource-dir'
import {
  derivePackageSeedFromSource,
  downloadGitHubDirectory,
  findGitHubManifestLocations,
  fetchFirstAvailableManifest,
  type GitHubManifestLocation,
  resolveLocalSourcePath,
  resolveGitHubManifestLocation,
  sanitizePackageId
} from '../hub/source-resolver'
import { parseSkillManifest } from './skill-manifest-parser'
import { getSkillManager } from '../skills/skill-manager'

const TAG = 'SkillsHub'
const REGISTRY_URL = 'https://raw.githubusercontent.com/nicekid1/gorabbit-skills/main/registry.json'
const CACHE_TTL = 15 * 60 * 1000
const SYNC_INTERVAL = 30 * 60 * 1000

export interface SkillPackage {
  id: string
  dirName?: string
  name: string
  version: string
  description: string
  author: string
  category: string
  tags: string[]
  downloadUrl: string
  installed?: boolean
  source?: 'online' | 'builtin' | 'user' | 'preset'
  systemPrompt?: string
}

interface RegistryData {
  version: string
  packages: SkillPackage[]
}

interface ParsedSkillInstallInput {
  rawInput: string
  source: string
  fromCommand: boolean
  commandText?: string
  skillSelectors: string[]
}

let registryCache: { data: RegistryData; fetchedAt: number } | null = null
let syncTimer: ReturnType<typeof setInterval> | null = null
const LOCAL_SKILL_SEARCH_LIMIT = 80
const LOCAL_SKILL_IGNORED_DIRS = new Set([
  '.git',
  'node_modules',
  '.pnpm',
  '.turbo',
  '.idea',
  '.vscode',
  'dist',
  'out',
  'build',
  'release',
  'coverage'
])

function resolveSkillPackageDirName(pkg: Pick<SkillPackage, 'id' | 'name' | 'dirName'>): string {
  if (pkg.dirName) return pkg.dirName
  return sanitizePackageId(pkg.id || pkg.name)
}

function getSkillsDir(): string {
  const dir = path.join(app.getPath('userData'), 'skills')
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true })
  }
  return dir
}

function getBuiltinSkillsDir(): string {
  return resolveBuiltinResourceDir('skills')
}

function annotateInstalled(packages: SkillPackage[]): SkillPackage[] {
  const skillsDir = getSkillsDir()
  return packages.map(pkg => ({
    ...pkg,
    dirName: resolveSkillPackageDirName(pkg),
    installed: fs.existsSync(path.join(skillsDir, resolveSkillPackageDirName(pkg)))
  }))
}

function buildSkillManifestContent(
  name: string,
  description: string,
  systemPrompt: string,
  version = '1.0.0'
): string {
  const esc = (value: string) => value.replace(/"/g, '\\"')
  return [
    '---',
    `name: "${esc(name)}"`,
    `version: "${esc(version)}"`,
    `description: "${esc(description)}"`,
    '---',
    '',
    '## System Prompt',
    systemPrompt.trim() || `你是 ${name}。${description}`
  ].join('\n')
}

function tokenizeInstallInput(input: string): string[] {
  const tokens = input.match(/"[^"]*"|'[^']*'|`[^`]*`|[^\s]+/g) || []
  return tokens
    .map(token => token.trim().replace(/^["'`]|["'`]$/g, ''))
    .filter(Boolean)
}

function collectOptionValues(tokens: string[], optionNames: string[]): string[] {
  const matches: string[] = []

  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index]
    const lowerToken = token.toLowerCase()

    for (const optionName of optionNames) {
      const lowerOption = optionName.toLowerCase()
      if (lowerToken === lowerOption) {
        const value = tokens[index + 1]
        if (value && !value.startsWith('-')) {
          matches.push(value)
        }
        break
      }

      if (lowerToken.startsWith(`${lowerOption}=`)) {
        const value = token.slice(optionName.length + 1).trim().replace(/^["'`]|["'`]$/g, '')
        if (value) {
          matches.push(value)
        }
        break
      }
    }
  }

  return matches
}

function findFirstOptionValue(tokens: string[], optionNames: string[]): string | null {
  return collectOptionValues(tokens, optionNames)[0] || null
}

function parseSkillInstallInput(input: string): ParsedSkillInstallInput {
  const trimmedInput = input.trim()
  if (!trimmedInput) {
    throw new Error('请输入技能安装命令、GitHub 地址、owner/repo 或 raw SKILL.md 链接。')
  }

  const tokens = tokenizeInstallInput(trimmedInput)
  const lowerTokens = tokens.map(token => token.toLowerCase())
  const addIndex = lowerTokens.findIndex(token => token === 'add' || token === 'install')
  const looksLikeCommand = addIndex >= 0
    && (
      lowerTokens.includes('skills')
      || lowerTokens.includes('skillstore')
      || lowerTokens.includes('@skillstore/cli')
      || lowerTokens.includes('@toolshell/skillstore')
      || lowerTokens[0] === 'npx'
      || lowerTokens[0] === 'pnpm'
      || lowerTokens[0] === 'npm'
      || lowerTokens[0] === 'yarn'
      || lowerTokens[0] === 'bun'
      || lowerTokens[0] === 'bunx'
    )

  if (!looksLikeCommand) {
    return {
      rawInput: trimmedInput,
      source: trimmedInput,
      fromCommand: false,
      skillSelectors: []
    }
  }

  const directSource = findFirstOptionValue(tokens, ['--url', '--source', '--github'])
  const selectorValues = collectOptionValues(tokens, ['--path', '--dir', '--directory', '--skill'])
    .map(value => value.trim())
    .filter(Boolean)
  if (directSource) {
    return {
      rawInput: trimmedInput,
      source: directSource,
      fromCommand: true,
      commandText: trimmedInput,
      skillSelectors: selectorValues
    }
  }

  const repo = findFirstOptionValue(tokens, ['--repo'])
  if (repo) {
    return {
      rawInput: trimmedInput,
      source: repo,
      fromCommand: true,
      commandText: trimmedInput,
      skillSelectors: selectorValues
    }
  }

  for (let index = addIndex + 1; index < tokens.length; index += 1) {
    const token = tokens[index]
    if (!token || token.startsWith('-')) continue
    return {
      rawInput: trimmedInput,
      source: token,
      fromCommand: true,
      commandText: trimmedInput,
      skillSelectors: selectorValues
    }
  }

  throw new Error('未能从安装命令中解析出技能来源。示例：npx skills add owner/repo')
}

function normalizeSelectorValue(value: string): string {
  return value
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\/+|\/+$/g, '')
    .replace(/\/SKILL\.md$/i, '')
    .replace(/\.md$/i, '')
}

function summarizeInstalledNames(names: string[]): string {
  if (names.length === 0) return ''
  if (names.length === 1) return names[0]

  const preview = names.slice(0, 3).join('、')
  return names.length <= 3 ? preview : `${preview} 等 ${names.length} 个技能`
}

function buildInstallSuccessMessage(parsedInput: ParsedSkillInstallInput, names: string[]): string {
  const prefix = parsedInput.fromCommand ? '已解析安装命令并安装' : '已安装'
  if (names.length <= 1) {
    return `${prefix}技能：${names[0] || '未命名技能'}`
  }
  return `${prefix} ${names.length} 个技能：${summarizeInstalledNames(names)}`
}

function looksLikeGitHubSource(source: string): boolean {
  const trimmed = source.trim()
  return /^[\w.-]+\/[\w.-]+(?:\/.+)?$/i.test(trimmed)
    || /(^|:\/\/)(github\.com|raw\.githubusercontent\.com)\//i.test(trimmed)
    || /^git@github\.com:/i.test(trimmed)
}

function hasSkillManifestInDirectory(directoryPath: string): boolean {
  try {
    return fs.readdirSync(directoryPath).some(entry => entry.toLowerCase() === 'skill.md')
  } catch {
    return false
  }
}

function findLocalManifestFiles(baseDir: string, limit = LOCAL_SKILL_SEARCH_LIMIT): string[] {
  const results: string[] = []

  const walk = (currentDir: string) => {
    if (results.length >= limit) return

    const entries = fs.readdirSync(currentDir, { withFileTypes: true })
    for (const entry of entries) {
      if (results.length >= limit) return

      const fullPath = path.join(currentDir, entry.name)
      if (entry.isDirectory()) {
        if (!LOCAL_SKILL_IGNORED_DIRS.has(entry.name.toLowerCase())) {
          walk(fullPath)
        }
        continue
      }

      if (entry.isFile() && entry.name.toLowerCase() === 'skill.md') {
        results.push(fullPath)
      }
    }
  }

  walk(baseDir)
  return results
}

function localManifestMatchScore(baseDir: string, manifestFile: string, selector: string): number {
  const normalizedSelector = normalizeSelectorValue(selector).toLowerCase()
  if (!normalizedSelector) return -1

  const relativeDir = normalizeSelectorValue(
    path.relative(baseDir, path.dirname(manifestFile))
  ).toLowerCase()

  if (relativeDir === normalizedSelector) return 100
  if (relativeDir.endsWith(`/${normalizedSelector}`)) return 90

  const selectorSegments = normalizedSelector.split('/').filter(Boolean)
  const dirSegments = relativeDir.split('/').filter(Boolean)
  if (selectorSegments.length === 1 && dirSegments[dirSegments.length - 1] === selectorSegments[0]) {
    return 84
  }
  if (selectorSegments.every(segment => dirSegments.includes(segment))) {
    return 72
  }
  if (relativeDir.includes(normalizedSelector)) {
    return 60
  }
  return -1
}

function describeLocalManifest(baseDir: string, manifestFile: string): string {
  const relativeDir = path.relative(baseDir, path.dirname(manifestFile)).replace(/\\/g, '/')
  return relativeDir || '.'
}

function resolveDirectLocalTarget(baseDir: string, selector: string): string | null {
  const candidatePath = path.resolve(baseDir, selector)
  const relativePath = path.relative(baseDir, candidatePath)
  if (relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
    return null
  }
  return fs.existsSync(candidatePath) ? candidatePath : null
}

function resolveLocalInstallTargets(sourcePath: string, selectors: string[]): string[] {
  const stat = fs.statSync(sourcePath)
  if (stat.isFile()) return [sourcePath]
  if (!stat.isDirectory()) {
    throw new Error(`不支持的本地技能来源：${sourcePath}`)
  }

  if (selectors.length === 0) {
    if (hasSkillManifestInDirectory(sourcePath)) {
      return [sourcePath]
    }

    const manifestFiles = findLocalManifestFiles(sourcePath)
    if (manifestFiles.length === 1) {
      return [path.dirname(manifestFiles[0])]
    }
    if (manifestFiles.length === 0) {
      throw new Error('本地目录中未找到 SKILL.md。请直接选择技能目录，或提供更具体的子目录路径。')
    }

    throw new Error(
      `本地目录中发现多个技能，请指定更具体的子目录：${manifestFiles.slice(0, 6).map(file => describeLocalManifest(sourcePath, file)).join('、')}`
    )
  }

  const manifestFiles = findLocalManifestFiles(sourcePath)
  const resolvedTargets: string[] = []

  for (const selector of selectors) {
    const directTarget = resolveDirectLocalTarget(sourcePath, selector)
    if (directTarget) {
      const directStat = fs.statSync(directTarget)
      if (directStat.isFile()) {
        resolvedTargets.push(directTarget)
        continue
      }

      if (directStat.isDirectory()) {
        if (hasSkillManifestInDirectory(directTarget)) {
          resolvedTargets.push(directTarget)
          continue
        }

        const nestedManifests = findLocalManifestFiles(directTarget)
        if (nestedManifests.length === 1) {
          resolvedTargets.push(path.dirname(nestedManifests[0]))
          continue
        }
      }
    }

    const matches = manifestFiles
      .map(file => ({ file, score: localManifestMatchScore(sourcePath, file, selector) }))
      .filter(item => item.score >= 0)
      .sort((left, right) => right.score - left.score || left.file.localeCompare(right.file))

    if (matches.length === 0) {
      throw new Error(`未在本地目录中找到技能：${selector}`)
    }

    if (matches.length > 1 && matches[0].score === matches[1].score) {
      throw new Error(
        `本地技能选择不够精确：${selector}。可选路径：${matches.slice(0, 5).map(item => describeLocalManifest(sourcePath, item.file)).join('、')}`
      )
    }

    resolvedTargets.push(path.dirname(matches[0].file))
  }

  return Array.from(new Set(resolvedTargets))
}

function installLocalTarget(targetPath: string): string {
  const stat = fs.statSync(targetPath)
  const skill = stat.isDirectory()
    ? getSkillManager().importSkillFolder(targetPath)
    : getSkillManager().importSkillFile(targetPath)

  if (!skill) {
    throw new Error(`安装本地技能失败：${targetPath}`)
  }

  return skill.manifest.name
}

async function installSkillsFromLocalSource(parsedInput: ParsedSkillInstallInput): Promise<{ success: boolean; message: string } | null> {
  const localSourcePath = resolveLocalSourcePath(parsedInput.source)
  if (!localSourcePath) return null

  if (!fs.existsSync(localSourcePath)) {
    throw new Error(`本地路径不存在：${localSourcePath}`)
  }

  const targets = resolveLocalInstallTargets(localSourcePath, parsedInput.skillSelectors)
  const installedNames = targets.map(installLocalTarget)
  registryCache = null

  logger.info(TAG, `Installed local skill source: ${localSourcePath} -> ${installedNames.join(', ')}`)
  return {
    success: true,
    message: buildInstallSuccessMessage(parsedInput, installedNames)
  }
}

function describeGitHubLocation(location: GitHubManifestLocation): string {
  return location.directoryPath || location.manifestPath
}

function gitHubManifestMatchScore(location: GitHubManifestLocation, selector: string): number {
  const normalizedSelector = normalizeSelectorValue(selector).toLowerCase()
  if (!normalizedSelector) return -1

  const targetPath = normalizeSelectorValue(location.directoryPath || location.manifestPath).toLowerCase()
  if (targetPath === normalizedSelector) return 100
  if (targetPath.endsWith(`/${normalizedSelector}`)) return 90

  const selectorSegments = normalizedSelector.split('/').filter(Boolean)
  const pathSegments = targetPath.split('/').filter(Boolean)
  if (selectorSegments.length === 1 && pathSegments[pathSegments.length - 1] === selectorSegments[0]) {
    return 84
  }
  if (selectorSegments.every(segment => pathSegments.includes(segment))) {
    return 72
  }
  if (targetPath.includes(normalizedSelector)) {
    return 60
  }
  return -1
}

function selectGitHubManifestLocations(
  locations: GitHubManifestLocation[],
  selectors: string[]
): GitHubManifestLocation[] {
  if (locations.length === 0) {
    return []
  }

  if (selectors.length === 0) {
    if (locations.length === 1) {
      return locations
    }

    const rootManifest = locations.find(location => !location.directoryPath)
    if (rootManifest) {
      return [rootManifest]
    }

    throw new Error(
      `该仓库包含多个技能，请补充 --skill / --path 或直接填写子目录链接：${locations.slice(0, 6).map(describeGitHubLocation).join('、')}`
    )
  }

  const selectedLocations: GitHubManifestLocation[] = []
  for (const selector of selectors) {
    const matches = locations
      .map(location => ({ location, score: gitHubManifestMatchScore(location, selector) }))
      .filter(item => item.score >= 0)
      .sort((left, right) => right.score - left.score || describeGitHubLocation(left.location).localeCompare(describeGitHubLocation(right.location)))

    if (matches.length === 0) {
      throw new Error(`未在仓库中找到技能：${selector}`)
    }

    if (matches.length > 1 && matches[0].score === matches[1].score) {
      throw new Error(
        `仓库中存在多个匹配的技能：${selector}。请改用更完整的路径，例如：${matches.slice(0, 5).map(item => describeGitHubLocation(item.location)).join('、')}`
      )
    }

    selectedLocations.push(matches[0].location)
  }

  return Array.from(new Map(selectedLocations.map(location => [location.manifestPath, location])).values())
}

async function installManifestContent(
  skillMdContent: string,
  sourceSeed: string,
  resolvedUrl: string,
  githubLocation?: GitHubManifestLocation | null
): Promise<string> {
  const fallbackName = derivePackageSeedFromSource(sourceSeed)
  const fallbackDescription = `Installed from ${resolvedUrl}`

  let normalizedManifestContent = skillMdContent
  try {
    if (!normalizedManifestContent.trimStart().startsWith('---')) {
      throw new Error('Missing frontmatter')
    }
    parseSkillManifest(normalizedManifestContent)
  } catch {
    normalizedManifestContent = buildSkillManifestContent(fallbackName, fallbackDescription, skillMdContent)
  }

  const manifest = parseSkillManifest(normalizedManifestContent)
  const pkgId = sanitizePackageId(manifest.name || fallbackName)
  const pkgDir = path.join(getSkillsDir(), pkgId)
  if (!fs.existsSync(pkgDir)) {
    fs.mkdirSync(pkgDir, { recursive: true })
  }

  const manifestLocation = githubLocation ?? resolveGitHubManifestLocation(sourceSeed, resolvedUrl, 'SKILL.md')
  if (manifestLocation) {
    try {
      await downloadGitHubDirectory(manifestLocation, pkgDir)
    } catch (syncError) {
      logger.warn(TAG, `Failed to sync GitHub skill directory for ${resolvedUrl}, falling back to manifest-only install:`, syncError)
    }
  }

  fs.writeFileSync(path.join(pkgDir, 'SKILL.md'), normalizedManifestContent, 'utf-8')

  try {
    getSkillManager().reloadAll()
  } catch (reloadError) {
    logger.warn(TAG, 'Skill reload after source install had errors (non-fatal):', reloadError)
  }

  registryCache = null
  logger.info(TAG, `Installed skill from source: ${resolvedUrl} -> ${pkgDir}`)
  return manifest.name || fallbackName
}

async function installSkillsFromGitHubRepository(
  parsedInput: ParsedSkillInstallInput
): Promise<{ success: boolean; message: string } | null> {
  if (!looksLikeGitHubSource(parsedInput.source)) {
    return null
  }

  const locations = await findGitHubManifestLocations(parsedInput.source, 'SKILL.md')
  if (locations.length === 0) {
    return null
  }

  const selectedLocations = selectGitHubManifestLocations(locations, parsedInput.skillSelectors)
  const installedNames: string[] = []

  for (const location of selectedLocations) {
    const resolvedUrl = `https://raw.githubusercontent.com/${location.owner}/${location.repo}/${location.ref}/${location.manifestPath}`
    const response = await fetch(resolvedUrl, {
      signal: AbortSignal.timeout(20_000)
    })
    if (!response.ok) {
      throw new Error(`下载技能失败：${resolvedUrl} -> HTTP ${response.status}`)
    }

    const content = await response.text()
    const installedName = await installManifestContent(content, parsedInput.source, resolvedUrl, location)
    installedNames.push(installedName)
  }

  return {
    success: true,
    message: buildInstallSuccessMessage(parsedInput, installedNames)
  }
}

export async function fetchRegistry(): Promise<SkillPackage[]> {
  if (registryCache && Date.now() - registryCache.fetchedAt < CACHE_TTL) {
    return annotateInstalled(registryCache.data.packages)
  }

  try {
    const response = await fetch(REGISTRY_URL, {
      signal: AbortSignal.timeout(10_000)
    })
    if (!response.ok) {
      throw new Error(`Registry fetch failed: ${response.status}`)
    }

    const data = (await response.json()) as RegistryData
    registryCache = { data, fetchedAt: Date.now() }
    logger.info(TAG, `Fetched ${data.packages.length} packages from registry`)
    return annotateInstalled(data.packages)
  } catch (error) {
    logger.error(TAG, 'Failed to fetch registry:', error)
    if (registryCache) {
      return annotateInstalled(registryCache.data.packages)
    }
    return []
  }
}

export async function installSkillPackage(pkg: SkillPackage): Promise<{ success: boolean; message: string }> {
  try {
    const skillsDir = getSkillsDir()
    const dirName = resolveSkillPackageDirName(pkg)
    const pkgDir = path.join(skillsDir, dirName)

    if (!fs.existsSync(pkgDir)) {
      fs.mkdirSync(pkgDir, { recursive: true })
    }

    let skillMdContent: string
    const esc = (value: string) => value.replace(/"/g, '\\"')
    let usedFallback = false

    if (pkg.systemPrompt && (!pkg.downloadUrl || pkg.source === 'preset')) {
      skillMdContent = [
        '---',
        `name: "${esc(pkg.name)}"`,
        `version: "${esc(pkg.version)}"`,
        `description: "${esc(pkg.description)}"`,
        '---',
        '',
        '## System Prompt',
        pkg.systemPrompt
      ].join('\n')
    } else if (pkg.downloadUrl) {
      try {
        const response = await fetch(pkg.downloadUrl, {
          signal: AbortSignal.timeout(30_000)
        })
        if (!response.ok) {
          throw new Error(`Download failed: ${response.status}`)
        }

        const content = await response.text()
        skillMdContent = content.trimStart().startsWith('---')
          ? content
          : [
              '---',
              `name: "${esc(pkg.name)}"`,
              `version: "${esc(pkg.version)}"`,
              `description: "${esc(pkg.description)}"`,
              '---',
              '',
              '## System Prompt',
              content
            ].join('\n')
      } catch (downloadError) {
        logger.warn(TAG, `Download failed for ${pkg.id}, using fallback content:`, downloadError)
        usedFallback = true
        skillMdContent = [
          '---',
          `name: "${esc(pkg.name)}"`,
          `version: "${esc(pkg.version)}"`,
          `description: "${esc(pkg.description)}"`,
          '---',
          '',
          '## System Prompt',
          `你是 ${pkg.name}。${pkg.description}`
        ].join('\n')
      }
    } else {
      skillMdContent = [
        '---',
        `name: "${esc(pkg.name)}"`,
        `version: "${esc(pkg.version)}"`,
        `description: "${esc(pkg.description)}"`,
        '---',
        '',
        '## System Prompt',
        `你是 ${pkg.name}。${pkg.description}`
      ].join('\n')
    }

    fs.writeFileSync(path.join(pkgDir, 'SKILL.md'), skillMdContent, 'utf-8')

    try {
      getSkillManager().reloadAll()
    } catch (reloadError) {
      logger.warn(TAG, 'Skill reload after install had errors (non-fatal):', reloadError)
    }

    registryCache = null
    logger.info(TAG, `Installed skill package: ${pkg.name} -> ${pkgDir}`)

    if (usedFallback) {
      return {
        success: true,
        message: `已安装技能「${pkg.name}」，但远程内容下载失败，已回退到基础模板。`
      }
    }

    return {
      success: true,
      message: `已安装技能「${pkg.name}」。`
    }
  } catch (error) {
    logger.error(TAG, `Failed to install package ${pkg.id}:`, error)
    return {
      success: false,
      message: error instanceof Error ? error.message : '技能安装失败，请查看日志。'
    }
  }
}

export async function installSkillPackageFromSource(input: string): Promise<{ success: boolean; message: string }> {
  let parsedInput: ParsedSkillInstallInput
  try {
    parsedInput = parseSkillInstallInput(input)
  } catch (error) {
    return {
      success: false,
      message: error instanceof Error ? error.message : '无法解析技能安装输入。'
    }
  }

  const trimmedSource = parsedInput.source.trim()

  try {
    logger.info(
      TAG,
      parsedInput.fromCommand
        ? `Resolved skill install command "${parsedInput.commandText}" -> ${trimmedSource}`
        : `Installing skill from source input: ${trimmedSource}`
    )

    const localInstallResult = await installSkillsFromLocalSource(parsedInput)
    if (localInstallResult) {
      return localInstallResult
    }

    if (parsedInput.skillSelectors.length > 0) {
      const repositoryInstallResult = await installSkillsFromGitHubRepository(parsedInput)
      if (repositoryInstallResult) {
        return repositoryInstallResult
      }
    }

    try {
      const { content, resolvedUrl } = await fetchFirstAvailableManifest(trimmedSource, 'SKILL.md')
      const installedName = await installManifestContent(content, trimmedSource, resolvedUrl)
      return {
        success: true,
        message: buildInstallSuccessMessage(parsedInput, [installedName])
      }
    } catch (directInstallError) {
      const repositoryInstallResult = await installSkillsFromGitHubRepository(parsedInput)
      if (repositoryInstallResult) {
        return repositoryInstallResult
      }
      throw directInstallError
    }
  } catch (error) {
    logger.error(TAG, `Failed to install skill from source ${trimmedSource}:`, error)
    return {
      success: false,
      message: error instanceof Error ? error.message : '从来源安装技能失败。'
    }
  }
}

export async function uninstallSkillPackage(pkgId: string): Promise<{ success: boolean; message: string }> {
  try {
    const skillsDir = getSkillsDir()
    const pkgDir = path.join(skillsDir, sanitizePackageId(pkgId))

    if (fs.existsSync(pkgDir)) {
      fs.rmSync(pkgDir, { recursive: true, force: true })
    }

    getSkillManager().reloadAll()
    registryCache = null
    logger.info(TAG, `Uninstalled skill package: ${pkgId}`)

    return {
      success: true,
      message: `已卸载技能「${pkgId}」。`
    }
  } catch (error) {
    logger.error(TAG, `Failed to uninstall package ${pkgId}:`, error)
    return {
      success: false,
      message: error instanceof Error ? error.message : '卸载技能失败，请查看日志。'
    }
  }
}

export function getBuiltinSkillsAsPackages(): SkillPackage[] {
  const builtinDir = getBuiltinSkillsDir()
  const packages: SkillPackage[] = []
  if (!fs.existsSync(builtinDir)) return packages

  let entries: string[]
  try {
    entries = fs.readdirSync(builtinDir)
  } catch {
    return packages
  }

  for (const entry of entries) {
    const skillDir = path.join(builtinDir, entry)
    try {
      const stat = fs.statSync(skillDir)
      if (!stat.isDirectory()) continue

      const dirFiles = fs.readdirSync(skillDir)
      const skillMdFile = dirFiles.find(fileName => fileName.toLowerCase() === 'skill.md')
      if (!skillMdFile) continue

      const content = fs.readFileSync(path.join(skillDir, skillMdFile), 'utf-8')
      const manifest = parseSkillManifest(content)

      packages.push({
        id: `builtin-${entry}`,
        dirName: entry,
        name: manifest.name,
        version: manifest.version,
        description: manifest.description,
        author: 'GoRabbit',
        category: manifest.tools.length > 0 ? manifest.tools[0].category : 'system',
        tags: manifest.tools.map(tool => tool.name),
        downloadUrl: '',
        installed: true,
        source: 'builtin'
      })
    } catch (error) {
      logger.warn(TAG, `Failed to read builtin skill from ${skillDir}:`, error)
    }
  }

  return packages
}

export function getPresetSkillsAsPackages(): SkillPackage[] {
  const skillsDir = getSkillsDir()
  return PRESET_SKILL_PACKAGES.map((preset: PresetSkillPackage) => ({
    id: preset.id,
    dirName: sanitizePackageId(preset.id || preset.name),
    name: preset.name,
    version: preset.version,
    description: preset.description,
    author: preset.author,
    category: preset.category,
    tags: preset.tags,
    downloadUrl: '',
    installed: fs.existsSync(path.join(skillsDir, sanitizePackageId(preset.id || preset.name))),
    source: 'preset' as const,
    systemPrompt: preset.systemPrompt
  }))
}

function getUserSkillsAsPackages(onlineIds: Set<string>, presetIds: Set<string>): SkillPackage[] {
  const skillsDir = getSkillsDir()
  const packages: SkillPackage[] = []
  if (!fs.existsSync(skillsDir)) return packages

  let entries: string[]
  try {
    entries = fs.readdirSync(skillsDir)
  } catch {
    return packages
  }

  for (const entry of entries) {
    if (onlineIds.has(entry) || presetIds.has(entry)) continue

    const skillDir = path.join(skillsDir, entry)
    try {
      const stat = fs.statSync(skillDir)
      if (!stat.isDirectory()) continue

      const dirFiles = fs.readdirSync(skillDir)
      const skillMdFile = dirFiles.find(fileName => fileName.toLowerCase() === 'skill.md')
      if (!skillMdFile) continue

      const content = fs.readFileSync(path.join(skillDir, skillMdFile), 'utf-8')
      const manifest = parseSkillManifest(content)

      packages.push({
        id: entry,
        dirName: entry,
        name: manifest.name,
        version: manifest.version,
        description: manifest.description,
        author: '用户',
        category: manifest.tools.length > 0 ? manifest.tools[0].category : 'custom',
        tags: manifest.tools.map(tool => tool.name),
        downloadUrl: '',
        installed: true,
        source: 'user'
      })
    } catch (error) {
      logger.warn(TAG, `Failed to read user skill from ${skillDir}:`, error)
    }
  }

  return packages
}

export async function fetchCombinedList(): Promise<SkillPackage[]> {
  const onlinePackages = await fetchRegistry()
  const onlineTagged: SkillPackage[] = onlinePackages.map(pkg => ({
    ...pkg,
    source: 'online' as const
  }))

  const onlineIds = new Set(onlinePackages.map(pkg => resolveSkillPackageDirName(pkg)))
  const builtinPackages = getBuiltinSkillsAsPackages()
  const presetPackages = getPresetSkillsAsPackages()
  const presetIds = new Set(presetPackages.map(pkg => resolveSkillPackageDirName(pkg)))
  const userPackages = getUserSkillsAsPackages(onlineIds, presetIds)

  const combined: SkillPackage[] = [
    ...builtinPackages,
    ...userPackages,
    ...presetPackages,
    ...onlineTagged
  ]

  const seen = new Set<string>()
  const deduped: SkillPackage[] = []
  for (const pkg of combined) {
    const key = pkg.name.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    deduped.push(pkg)
  }

  logger.info(
    TAG,
    `Combined list: ${builtinPackages.length} builtin, ${userPackages.length} user, ${presetPackages.length} preset, ${onlineTagged.length} online => ${deduped.length} total`
  )
  return deduped
}

export function startRegistrySync(): void {
  if (syncTimer) return

  fetchRegistry().catch(() => {
    // fetchRegistry already logs failures
  })

  syncTimer = setInterval(() => {
    registryCache = null
    fetchRegistry().catch(() => {
      // fetchRegistry already logs failures
    })
  }, SYNC_INTERVAL)

  logger.info(TAG, `Registry sync started (every ${SYNC_INTERVAL / 60000} minutes)`)
}

export function stopRegistrySync(): void {
  if (!syncTimer) return
  clearInterval(syncTimer)
  syncTimer = null
  logger.info(TAG, 'Registry sync stopped')
}
