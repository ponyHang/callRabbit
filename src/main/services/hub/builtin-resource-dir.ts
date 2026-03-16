import fs from 'fs'
import path from 'path'
import { app } from 'electron'

export type BuiltinResourceKind = 'skills' | 'agents' | 'templates'

export function resolveBuiltinResourceDir(kind: BuiltinResourceKind): string {
  const candidates: string[] = []

  try {
    candidates.push(path.join(app.getAppPath(), 'resources', kind))
  } catch {
    // Ignore: app path may be unavailable during early startup
  }

  candidates.push(
    path.join(process.resourcesPath, 'resources', kind),
    path.join(process.cwd(), 'resources', kind),
    path.join(__dirname, '../../resources', kind),
    path.join(__dirname, '../../../../resources', kind)
  )

  return [...new Set(candidates)].find(candidate => fs.existsSync(candidate)) || candidates[0]
}
