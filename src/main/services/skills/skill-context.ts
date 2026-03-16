import fs from 'fs'
import path from 'path'
import type { Skill } from '../../../shared/types'
import { logger } from '../../../shared/utils/logger'
import { getTool } from '../tools/tool-registry'
import { getSkillManager } from './skill-manager'

const TAG = 'SkillContext'
const MAX_CATALOG_SKILLS = 12
const MAX_FILE_INDEX_ENTRIES = 10
const MIN_MATCH_SCORE = 28

interface BuildSkillRuntimeContextOptions {
  skills?: Skill[]
  includeCatalog?: boolean
  maxMatchedSkills?: number
}

interface SkillMatch {
  skill: Skill
  score: number
  reasons: string[]
}

function normalizeText(value: string): string {
  return value.toLowerCase().replace(/\s+/g, ' ').trim()
}

function trimText(value: string, maxLength: number): string {
  const normalized = value.replace(/\s+/g, ' ').trim()
  if (normalized.length <= maxLength) return normalized
  return `${normalized.slice(0, Math.max(0, maxLength - 3))}...`
}

function tokenize(value: string): string[] {
  const rawTokens = value.match(/[\u4e00-\u9fff]{1,8}|[a-z0-9][a-z0-9._/-]*/gi) || []
  const expanded = rawTokens.flatMap(token => [token, ...token.split(/[._/-]+/g)])
  return Array.from(new Set(expanded.map(token => token.toLowerCase()).filter(token => token.length >= 2)))
}

function getSkillSourceLabel(skill: Skill): string {
  const source = skill.id.split(':', 1)[0]
  if (source === 'builtin') return '内置'
  if (source === 'linked') return '外部链接'
  return '用户'
}

function countSupportFiles(skill: Skill): number {
  if (!skill.basePath || !fs.existsSync(skill.basePath)) return 0

  let count = 0
  const stack = [skill.basePath]

  while (stack.length > 0 && count < 200) {
    const currentDir = stack.pop()
    if (!currentDir) continue

    let entries: fs.Dirent[] = []
    try {
      entries = fs.readdirSync(currentDir, { withFileTypes: true })
    } catch {
      continue
    }

    for (const entry of entries) {
      if (entry.name.toLowerCase() === 'skill.md') continue

      const entryPath = path.join(currentDir, entry.name)
      if (entry.isDirectory()) {
        stack.push(entryPath)
        continue
      }

      count += 1
      if (count >= 200) break
    }
  }

  return count
}

function buildSkillFileIndex(skill: Skill): string[] {
  if (!skill.basePath || !fs.existsSync(skill.basePath)) {
    return skill.manifestPath ? [path.basename(skill.manifestPath)] : []
  }

  const result = ['SKILL.md']
  let entries: fs.Dirent[] = []

  try {
    entries = fs.readdirSync(skill.basePath, { withFileTypes: true })
  } catch {
    return result
  }

  entries.sort((left, right) => {
    if (left.isDirectory() !== right.isDirectory()) {
      return left.isDirectory() ? -1 : 1
    }
    return left.name.localeCompare(right.name, 'zh-CN')
  })

  for (const entry of entries) {
    if (entry.name.toLowerCase() === 'skill.md') continue
    if (result.length >= MAX_FILE_INDEX_ENTRIES) break

    const label = entry.isDirectory() ? `${entry.name}/` : entry.name
    result.push(label)

    if (!entry.isDirectory() || result.length >= MAX_FILE_INDEX_ENTRIES) continue
    if (!['scripts', 'references', 'assets', 'agents'].includes(entry.name.toLowerCase())) continue

    try {
      const childEntries = fs.readdirSync(path.join(skill.basePath, entry.name), { withFileTypes: true })
      childEntries
        .sort((left, right) => left.name.localeCompare(right.name, 'zh-CN'))
        .slice(0, 3)
        .forEach(child => {
          if (result.length < MAX_FILE_INDEX_ENTRIES) {
            result.push(`${entry.name}/${child.name}${child.isDirectory() ? '/' : ''}`)
          }
        })
    } catch {
      // Ignore unreadable support folders.
    }
  }

  return result
}

function buildInstructionPreview(skill: Skill): string {
  const instructionText = skill.manifest.systemPrompt || ''
  if (!instructionText.trim()) return ''

  const previewLines = instructionText
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean)
    .slice(0, 5)

  return trimText(previewLines.join(' '), 420)
}

function buildSearchFields(skill: Skill): Array<{ text: string; weight: number }> {
  const toolNames = skill.manifest.tools.map(tool => tool.name).join(' ')
  const fileHints = buildSkillFileIndex(skill).join(' ')

  return [
    { text: normalizeText(skill.manifest.name), weight: 40 },
    { text: normalizeText(skill.dirName), weight: 34 },
    { text: normalizeText(skill.manifest.description || ''), weight: 18 },
    { text: normalizeText(toolNames), weight: 18 },
    { text: normalizeText(trimText(skill.manifest.systemPrompt || '', 900)), weight: 10 },
    { text: normalizeText(fileHints), weight: 12 }
  ]
}

function scoreSkill(skill: Skill, query: string): SkillMatch {
  const normalizedQuery = normalizeText(query)
  const queryTokens = tokenize(query)
  const reasons = new Set<string>()
  let score = 0

  const exactNeedles = [
    skill.manifest.name,
    skill.dirName,
    ...skill.manifest.tools.map(tool => tool.name)
  ]
    .map(normalizeText)
    .filter(Boolean)

  for (const needle of exactNeedles) {
    if (!needle) continue
    if (normalizedQuery.includes(needle) || normalizedQuery.includes(`$${needle}`)) {
      score += needle === normalizeText(skill.manifest.name) ? 180 : 140
      reasons.add(needle)
    }
  }

  const searchFields = buildSearchFields(skill)
  for (const token of queryTokens) {
    let bestWeight = 0
    for (const field of searchFields) {
      if (!field.text || !field.text.includes(token)) continue
      bestWeight = Math.max(bestWeight, field.weight)
    }

    if (bestWeight > 0) {
      score += bestWeight
      reasons.add(token)
    }
  }

  if (queryTokens.some(token => ['skill', 'skills', '技能'].includes(token)) && score > 0) {
    score += 8
  }

  return {
    skill,
    score,
    reasons: Array.from(reasons).slice(0, 6)
  }
}

function getRelevantSkills(skills: Skill[], query: string, maxMatchedSkills: number): SkillMatch[] {
  return skills
    .map(skill => scoreSkill(skill, query))
    .filter(match => match.score >= MIN_MATCH_SCORE)
    .sort((left, right) => right.score - left.score || left.skill.manifest.name.localeCompare(right.skill.manifest.name, 'zh-CN'))
    .slice(0, maxMatchedSkills)
}

function buildGuidanceSection(): string {
  return [
    '[Skill Runtime Guidance]',
    '- 当用户请求明显命中某个已安装 skill 的名称、目录名、描述、工具名或职责时，优先使用该 skill。',
    '- 如果匹配到的 skill 声明了可直接调用的运行时工具，优先在本轮直接调用这些工具完成任务。',
    '- 如果 skill 只有 SKILL.md 和参考文件，没有同名运行时 handler，就先阅读对应说明，再结合现有内置工具执行。',
    '- 使用 skill 前先阅读对应的 SKILL.md；只有在 SKILL.md 明确引用时，再继续打开 scripts/、references/、assets/、agents/ 下的相关文件。',
    '- 不要编造不存在的 skill 工具；只有出现在“可直接调用的工具”里的工具才能直接执行。'
  ].join('\n')
}

function buildCatalogSection(skills: Skill[]): string {
  if (skills.length === 0) return ''

  const catalogLines = skills.slice(0, MAX_CATALOG_SKILLS).map(skill => {
    const description = trimText(skill.manifest.description || skill.manifest.systemPrompt || '', 96)
    return `- ${skill.manifest.name} [${getSkillSourceLabel(skill)}]: ${description || '已安装本地 skill 包'}`
  })

  return [
    '[Installed Skill Catalog]',
    ...catalogLines
  ].join('\n')
}

function buildMatchedSkillSection(match: SkillMatch): string {
  const { skill, reasons } = match
  const fileIndex = buildSkillFileIndex(skill)
  const supportFileCount = countSupportFiles(skill)
  const executableTools = skill.manifest.tools
    .map(tool => tool.name)
    .filter(toolName => Boolean(getTool(toolName)))
  const declaredOnlyTools = skill.manifest.tools
    .map(tool => tool.name)
    .filter(toolName => !getTool(toolName))
  const instructionPreview = buildInstructionPreview(skill)

  const lines = [
    `[Skill Package: ${skill.manifest.name}]`,
    `来源: ${getSkillSourceLabel(skill)}`,
    `描述: ${skill.manifest.description || '未填写描述'}`,
    `匹配原因: ${reasons.length > 0 ? reasons.join(', ') : '与当前请求高度相关'}`,
    `目录: ${skill.basePath || '未记录'}`,
    `SKILL.md: ${skill.manifestPath || '未记录'}`,
    `可直接调用的工具: ${executableTools.length > 0 ? executableTools.join(', ') : '无'}`,
    `仅声明未实现的工具: ${declaredOnlyTools.length > 0 ? declaredOnlyTools.join(', ') : '无'}`,
    `优先查看文件: ${fileIndex.length > 0 ? fileIndex.join(', ') : '仅检测到 SKILL.md'}`,
    `支持文件数量: ${supportFileCount > 0 ? String(supportFileCount) : '仅检测到 SKILL.md'}`
  ]

  if (instructionPreview) {
    lines.push(`SKILL.md 摘要: ${instructionPreview}`)
  }

  return lines.join('\n')
}

export function buildSkillRuntimeContext(
  userMessage: string,
  options: BuildSkillRuntimeContextOptions = {}
): string {
  try {
    const sourceSkills = options.skills ?? getSkillManager().listSkills().filter(skill => skill.isEnabled)
    const skills = sourceSkills.filter(skill => skill.isEnabled)
    if (skills.length === 0) return ''

    const includeCatalog = options.includeCatalog ?? true
    const maxMatchedSkills = Math.max(1, options.maxMatchedSkills ?? 3)
    const matchedSkills = getRelevantSkills(skills, userMessage, maxMatchedSkills)
    const sections: string[] = [buildGuidanceSection()]

    if (includeCatalog) {
      sections.push(buildCatalogSection(skills))
    }

    if (matchedSkills.length > 0) {
      sections.push(['[Matched Skill Packages]', ...matchedSkills.map(buildMatchedSkillSection)].join('\n\n'))
    }

    return `\n\n${sections.filter(Boolean).join('\n\n')}`
  } catch (error) {
    logger.warn(TAG, 'Failed to build skill runtime context', error)
    return ''
  }
}
