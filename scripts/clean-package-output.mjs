import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const rootDir = path.resolve(__dirname, '..')

const staticTargets = ['release', 'release-check', 'release-check2', 'dist-package-check', 'dist-package-check2']
const prefixedTargets = ['release-stage']

const dynamicTargets = fs.readdirSync(rootDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && prefixedTargets.some((prefix) => entry.name.startsWith(prefix)))
  .map((entry) => entry.name)

const targets = [...staticTargets, ...dynamicTargets]

for (const target of targets) {
  fs.rmSync(path.join(rootDir, target), { recursive: true, force: true })
}

console.log(`[clean-package-output] removed: ${targets.join(', ')}`)
