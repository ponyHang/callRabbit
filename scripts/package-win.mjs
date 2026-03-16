import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const rootDir = path.resolve(__dirname, '..')
const stageName = `release-stage-${Date.now()}`
const stageDir = path.join(rootDir, stageName)
const finalDir = path.join(rootDir, 'release')

const buildResult = spawnSync(
  'cmd.exe',
  [
    '/c',
    `pnpm exec electron-builder --win --config -c.directories.output=${stageName} -c.win.signAndEditExecutable=false -c.win.verifyUpdateCodeSignature=false`
  ],
  {
    cwd: rootDir,
    stdio: 'inherit'
  }
)

if (buildResult.status !== 0) {
  process.exit(buildResult.status ?? 1)
}

let targetDir = stageDir

try {
  fs.rmSync(finalDir, { recursive: true, force: true })
  fs.renameSync(stageDir, finalDir)
  targetDir = finalDir
} catch {
  console.warn(`[package-win] release 目录或新产物存在临时占用，已保留在 ${stageName}`)
}

const artifactNames = fs.readdirSync(targetDir)
console.log(`[package-win] completed: ${artifactNames.join(', ')}`)
