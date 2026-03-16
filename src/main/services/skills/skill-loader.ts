import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'
import { app } from 'electron'
import type { Skill } from '../../../shared/types'
import { logger } from '../../../shared/utils/logger'
import { resolveBuiltinResourceDir } from '../hub/builtin-resource-dir'
import { decodeTextBuffer } from '../utils/text-decoder'
import { parseSkillManifest } from './skill-manifest-parser'

const TAG = 'SkillLoader'
const MAX_DISCOVERY_DEPTH = 4
const SKIP_DIR_NAMES = new Set(['node_modules', '.git', 'dist', 'out', 'build', 'coverage'])

type SkillSource = 'builtin' | 'user' | 'linked'

interface SkillRoot {
  dir: string
  source: SkillSource
  isBuiltin: boolean
}

interface SkillDirMatch {
  skillDir: string
  manifestPath: string
}

function getBuiltinSkillsDir(): string {
  return resolveBuiltinResourceDir('skills')
}

function getUserSkillsDir(): string {
  return path.join(app.getPath('userData'), 'skills')
}

function getLinkedSkillRoots(): string[] {
  const roots = new Set<string>()
  const codexHome = String(process.env.CODEX_HOME || '').trim()

  if (codexHome) {
    const resolved = path.resolve(codexHome)
    roots.add(path.basename(resolved).toLowerCase() === 'skills' ? resolved : path.join(resolved, 'skills'))
  }

  roots.add(path.join(os.homedir(), '.codex', 'skills'))
  return Array.from(roots)
}

function ensureUserSkillsDir(): void {
  const userDir = getUserSkillsDir()
  if (fs.existsSync(userDir)) return

  try {
    fs.mkdirSync(userDir, { recursive: true })
  } catch (error) {
    logger.warn(TAG, `Failed to create user skills directory: ${userDir}`, error)
  }
}

function getSkillRoots(): SkillRoot[] {
  const roots: SkillRoot[] = [
    { dir: getBuiltinSkillsDir(), source: 'builtin', isBuiltin: true },
    { dir: getUserSkillsDir(), source: 'user', isBuiltin: false }
  ]

  for (const dir of getLinkedSkillRoots()) {
    roots.push({ dir, source: 'linked', isBuiltin: false })
  }

  return roots
}

function safeRealpath(targetPath: string): string {
  try {
    return fs.realpathSync(targetPath)
  } catch {
    return path.resolve(targetPath)
  }
}

function isDirectoryLike(entryPath: string, entry: fs.Dirent): boolean {
  if (entry.isDirectory()) return true
  if (!entry.isSymbolicLink()) return false

  try {
    return fs.statSync(entryPath).isDirectory()
  } catch {
    return false
  }
}

function findSkillManifestPath(dir: string): string | null {
  try {
    const files = fs.readdirSync(dir)
    const skillMdFile = files.find(fileName => fileName.toLowerCase() === 'skill.md')
    return skillMdFile ? path.join(dir, skillMdFile) : null
  } catch {
    return null
  }
}

function collectSkillDirs(rootDir: string): SkillDirMatch[] {
  const matches: SkillDirMatch[] = []
  const stack: Array<{ dir: string; depth: number }> = [{ dir: rootDir, depth: 0 }]
  const visitedDirs = new Set<string>()

  while (stack.length > 0) {
    const current = stack.pop()
    if (!current) continue

    const realDir = safeRealpath(current.dir)
    if (visitedDirs.has(realDir)) continue
    visitedDirs.add(realDir)

    const manifestPath = findSkillManifestPath(current.dir)
    if (manifestPath) {
      matches.push({
        skillDir: current.dir,
        manifestPath
      })
      continue
    }

    if (current.depth >= MAX_DISCOVERY_DEPTH) continue

    let entries: fs.Dirent[] = []
    try {
      entries = fs.readdirSync(current.dir, { withFileTypes: true })
    } catch {
      continue
    }

    for (const entry of entries) {
      if (SKIP_DIR_NAMES.has(entry.name.toLowerCase())) continue

      const entryPath = path.join(current.dir, entry.name)
      if (!isDirectoryLike(entryPath, entry)) continue

      stack.push({
        dir: entryPath,
        depth: current.depth + 1
      })
    }
  }

  return matches.sort((left, right) => left.skillDir.localeCompare(right.skillDir, 'zh-CN'))
}

function loadSkillsFromRoot(root: SkillRoot, seenManifestPaths: Set<string>): Skill[] {
  if (!fs.existsSync(root.dir)) return []

  const skills: Skill[] = []
  const skillDirs = collectSkillDirs(root.dir)

  for (const match of skillDirs) {
    const manifestRealPath = safeRealpath(match.manifestPath)
    if (seenManifestPaths.has(manifestRealPath)) continue

    try {
      const buffer = fs.readFileSync(match.manifestPath)
      const content = decodeTextBuffer(buffer).text
      const manifest = parseSkillManifest(content)
      const relativeId = path.relative(root.dir, match.skillDir).replace(/\\/g, '/') || path.basename(match.skillDir)

      skills.push({
        id: `${root.source}:${relativeId}`,
        dirName: path.basename(match.skillDir),
        manifest,
        isEnabled: true,
        isBuiltin: root.isBuiltin,
        loadedAt: Date.now(),
        basePath: match.skillDir,
        manifestPath: match.manifestPath
      })

      seenManifestPaths.add(manifestRealPath)
      logger.info(TAG, `Loaded ${root.source} skill: ${manifest.name} from ${match.skillDir}`)
    } catch (error: any) {
      logger.warn(TAG, `Failed to load skill from ${match.skillDir}: ${error.message}`)
    }
  }

  return skills
}

/**
 * Discover and load skills from built-in resources, app user data, and linked Codex skill directories.
 */
export function discoverSkills(): Skill[] {
  ensureUserSkillsDir()

  const skills: Skill[] = []
  const seenManifestPaths = new Set<string>()

  for (const root of getSkillRoots()) {
    skills.push(...loadSkillsFromRoot(root, seenManifestPaths))
  }

  return skills
}
