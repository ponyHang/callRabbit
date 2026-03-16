import * as fs from 'fs'
import * as path from 'path'
import { app } from 'electron'
import type { Skill } from '../../../shared/types'
import { logger } from '../../../shared/utils/logger'
import { getTool } from '../tools/tool-registry'
import { decodeTextBuffer } from '../utils/text-decoder'
import { discoverSkills } from './skill-loader'

const TAG = 'SkillManager'

class SkillManager {
  private skills: Skill[] = []

  constructor() {
    this.loadAll()
  }

  loadAll(): void {
    this.skills = discoverSkills()
    this.linkEnabledTools()
    logger.info(TAG, `Loaded ${this.skills.length} skills`)
  }

  reloadAll(): void {
    this.loadAll()
  }

  listSkills(): Skill[] {
    return this.skills
  }

  getSkill(skillId: string): Skill | undefined {
    return this.skills.find(skill => skill.id === skillId)
  }

  enableSkill(skillId: string): void {
    const skill = this.skills.find(item => item.id === skillId)
    if (!skill) return

    skill.isEnabled = true
    this.linkSkillTools(skill)
    logger.info(TAG, `Enabled skill: ${skill.manifest.name}`)
  }

  disableSkill(skillId: string): void {
    const skill = this.skills.find(item => item.id === skillId)
    if (!skill) return

    skill.isEnabled = false
    logger.info(TAG, `Disabled skill: ${skill.manifest.name}`)
  }

  /**
   * Create a new skill from scratch. Generates a SKILL.md file
   * in {userData}/skills/{dirName}/ and reloads all skills.
   */
  createSkill(
    name: string,
    description: string,
    systemPrompt: string,
    tools?: Array<{ name: string; description: string; category?: string }>
  ): Skill | null {
    const dirName = name
      .toLowerCase()
      .replace(/[^a-z0-9\u4e00-\u9fff]+/g, '-')
      .replace(/^-|-$/g, '')

    if (!dirName) {
      throw new Error('Invalid skill name: cannot generate a directory name')
    }

    const userDir = path.join(app.getPath('userData'), 'skills', dirName)
    if (fs.existsSync(userDir)) {
      throw new Error(`Skill directory already exists: ${dirName}`)
    }

    fs.mkdirSync(userDir, { recursive: true })

    const escapeQuoted = (value: string) => value.replace(/"/g, '\\"')
    const lines: string[] = [
      '---',
      `name: "${escapeQuoted(name)}"`,
      'version: "1.0.0"',
      `description: "${escapeQuoted(description)}"`,
      '---',
      ''
    ]

    if (tools && tools.length > 0) {
      lines.push('## Tools')
      lines.push('')
      for (const tool of tools) {
        lines.push(`### ${tool.name}`)
        lines.push(tool.description)
        lines.push(`**Category**: ${tool.category || 'custom'}`)
        lines.push('')
      }
    }

    if (systemPrompt) {
      lines.push('## System Prompt')
      lines.push(systemPrompt)
    }

    fs.writeFileSync(path.join(userDir, 'SKILL.md'), lines.join('\n'), 'utf-8')

    logger.info(TAG, `Created new skill: ${name} at ${userDir}`)

    this.reloadAll()
    return this.skills.find(skill => skill.dirName === dirName) || null
  }

  /**
   * Import a single SKILL.md file. Copies to {userData}/skills/{name}/.
   * The target file is always named SKILL.md regardless of source filename.
   */
  importSkillFile(filePath: string): Skill | null {
    const resolved = path.resolve(filePath)
    if (!fs.existsSync(resolved)) {
      throw new Error(`File not found: ${resolved}`)
    }

    const content = decodeTextBuffer(fs.readFileSync(resolved)).text
    const nameMatch = content.match(/^---[\s\S]*?name:\s*["']?(.+?)["']?\s*$/m)
    const skillName = nameMatch?.[1]?.trim() || path.basename(resolved, '.md')
    const dirName = skillName
      .toLowerCase()
      .replace(/[^a-z0-9\u4e00-\u9fff]+/g, '-')
      .replace(/^-|-$/g, '')

    const userDir = path.join(app.getPath('userData'), 'skills', dirName)
    fs.mkdirSync(userDir, { recursive: true })
    fs.copyFileSync(resolved, path.join(userDir, 'SKILL.md'))

    logger.info(TAG, `Imported skill file to: ${userDir}`)

    this.reloadAll()
    return this.skills.find(skill => skill.dirName === dirName) || null
  }

  /**
   * Import a skill folder (containing SKILL.md). Copies to {userData}/skills/{folderName}/.
   * Searches for SKILL.md case-insensitively (supports Skill.md, skill.md, etc.)
   */
  importSkillFolder(folderPath: string): Skill | null {
    const resolved = path.resolve(folderPath)
    if (!fs.existsSync(resolved)) {
      throw new Error(`Folder not found: ${resolved}`)
    }

    const stat = fs.statSync(resolved)
    if (!stat.isDirectory()) {
      throw new Error(`Path is not a directory: ${resolved}`)
    }

    const entries = fs.readdirSync(resolved)
    const skillMdFile = entries.find(entry => entry.toLowerCase() === 'skill.md')
    if (!skillMdFile) {
      throw new Error(`No SKILL.md found in: ${resolved}`)
    }

    const dirName = path.basename(resolved)
    const userDir = path.join(app.getPath('userData'), 'skills', dirName)
    fs.mkdirSync(userDir, { recursive: true })

    this.copyDirRecursive(resolved, userDir)

    if (skillMdFile !== 'SKILL.md') {
      const sourceFile = path.join(userDir, skillMdFile)
      const targetFile = path.join(userDir, 'SKILL.md')
      if (fs.existsSync(sourceFile)) {
        fs.renameSync(sourceFile, targetFile)
      }
    }

    logger.info(TAG, `Imported skill folder to: ${userDir}`)

    this.reloadAll()
    return this.skills.find(skill => skill.dirName === dirName) || null
  }

  private linkEnabledTools(): void {
    for (const skill of this.skills) {
      if (!skill.isEnabled) continue
      this.linkSkillTools(skill)
    }
  }

  private linkSkillTools(skill: Skill): void {
    for (const toolDef of skill.manifest.tools) {
      if (getTool(toolDef.name)) {
        logger.info(TAG, `Skill "${skill.manifest.name}" linked to runtime tool "${toolDef.name}"`)
        continue
      }

      logger.warn(
        TAG,
        `Skill "${skill.manifest.name}" declared tool "${toolDef.name}" without a runtime handler; it will remain prompt-only guidance`
      )
    }
  }

  private copyDirRecursive(src: string, dest: string): void {
    const entries = fs.readdirSync(src, { withFileTypes: true })
    for (const entry of entries) {
      const srcPath = path.join(src, entry.name)
      const destPath = path.join(dest, entry.name)
      if (entry.isDirectory()) {
        fs.mkdirSync(destPath, { recursive: true })
        this.copyDirRecursive(srcPath, destPath)
      } else {
        fs.copyFileSync(srcPath, destPath)
      }
    }
  }
}

let instance: SkillManager | null = null

export function initSkillManager(): SkillManager {
  instance = new SkillManager()
  return instance
}

export function getSkillManager(): SkillManager {
  if (!instance) {
    instance = new SkillManager()
  }
  return instance
}
