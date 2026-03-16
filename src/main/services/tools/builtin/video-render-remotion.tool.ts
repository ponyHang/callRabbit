import fs from 'fs'
import path from 'path'
import { spawn } from 'child_process'
import type { ToolDefinition } from '../../../../shared/types'
import { registerTool } from '../tool-registry'
import { logger } from '../../../../shared/utils/logger'

const TAG = 'VideoRenderRemotionTool'
const MAX_OUTPUT = 80 * 1024
const DEFAULT_TIMEOUT = 10 * 60 * 1000

const def: ToolDefinition = {
  name: 'video_render_remotion',
  description: 'Use Remotion CLI to render a video from a composition. Requires a local Remotion project.',
  category: 'system',
  parameters: {
    type: 'object',
    properties: {
      entry: { type: 'string', description: 'Remotion entry file path, e.g. ./src/index.ts' },
      compositionId: { type: 'string', description: 'Remotion composition id, e.g. Main' },
      outputFile: { type: 'string', description: 'Output video file path, e.g. ./output/video.mp4' },
      projectRoot: { type: 'string', description: 'Working directory of Remotion project. Defaults to current process cwd.' },
      propsJson: { type: 'string', description: 'JSON string for --props, e.g. {"title":"Demo"}' },
      codec: { type: 'string', description: 'Optional codec, e.g. h264, h265, vp8, vp9, prores' },
      crf: { type: 'number', description: 'Optional CRF quality value' },
      timeoutMs: { type: 'number', description: 'Optional timeout in ms (max 10 minutes)' }
    },
    required: ['entry', 'compositionId', 'outputFile']
  }
}

function truncate(s: string): string {
  return s.length > MAX_OUTPUT ? `${s.slice(0, MAX_OUTPUT)}\n... (truncated)` : s
}

function resolveCli(projectRoot: string): { cmd: string; argsPrefix: string[] } {
  const binName = process.platform === 'win32' ? 'remotion.cmd' : 'remotion'
  const localCli = path.join(projectRoot, 'node_modules', '.bin', binName)
  if (fs.existsSync(localCli)) {
    return { cmd: localCli, argsPrefix: [] }
  }
  if (process.platform === 'win32') {
    return { cmd: 'npx.cmd', argsPrefix: ['--yes', 'remotion'] }
  }
  return { cmd: 'npx', argsPrefix: ['--yes', 'remotion'] }
}

async function handler(args: Record<string, unknown>): Promise<string> {
  const entry = String(args.entry || '').trim()
  const compositionId = String(args.compositionId || '').trim()
  const outputFile = String(args.outputFile || '').trim()
  const projectRoot = String(args.projectRoot || process.cwd()).trim()
  const propsJson = args.propsJson == null ? '' : String(args.propsJson)
  const codec = args.codec == null ? '' : String(args.codec).trim()
  const crf = args.crf == null ? undefined : Number(args.crf)
  const timeoutMs = Math.min(Number(args.timeoutMs) || DEFAULT_TIMEOUT, DEFAULT_TIMEOUT)

  if (!entry || !compositionId || !outputFile) {
    throw new Error('entry/compositionId/outputFile are required')
  }
  if (!fs.existsSync(projectRoot) || !fs.statSync(projectRoot).isDirectory()) {
    throw new Error(`projectRoot does not exist: ${projectRoot}`)
  }

  const { cmd, argsPrefix } = resolveCli(projectRoot)
  const cliArgs = [
    ...argsPrefix,
    'render',
    entry,
    compositionId,
    outputFile
  ]

  if (propsJson) {
    try {
      JSON.parse(propsJson)
    } catch {
      throw new Error('propsJson is not valid JSON')
    }
    cliArgs.push('--props', propsJson)
  }
  if (codec) cliArgs.push('--codec', codec)
  if (Number.isFinite(crf)) cliArgs.push('--crf', String(crf))

  logger.info(TAG, `Rendering via Remotion: ${cmd} ${cliArgs.join(' ')}`)

  return await new Promise((resolve) => {
    const child = spawn(cmd, cliArgs, { cwd: projectRoot, shell: false })
    let stdout = ''
    let stderr = ''
    let done = false

    const timer = setTimeout(() => {
      if (done) return
      done = true
      child.kill()
      resolve(`渲染超时（>${timeoutMs}ms）\n[STDOUT]\n${truncate(stdout)}\n[STDERR]\n${truncate(stderr)}`)
    }, timeoutMs)

    child.stdout.on('data', (buf) => {
      stdout += buf.toString('utf-8')
    })
    child.stderr.on('data', (buf) => {
      stderr += buf.toString('utf-8')
    })

    child.on('error', (e) => {
      if (done) return
      done = true
      clearTimeout(timer)
      resolve(`Remotion 启动失败: ${e.message}`)
    })

    child.on('close', (code) => {
      if (done) return
      done = true
      clearTimeout(timer)
      if (code === 0) {
        resolve(`Remotion 渲染成功\n输出文件: ${outputFile}\n\n[STDOUT]\n${truncate(stdout)}`)
      } else {
        resolve(`Remotion 渲染失败（exit code=${code}）\n\n[STDOUT]\n${truncate(stdout)}\n\n[STDERR]\n${truncate(stderr)}`)
      }
    })
  })
}

export function registerVideoRenderRemotionTool(): void {
  registerTool(def, handler)
  logger.info(TAG, 'video_render_remotion tool registered')
}
