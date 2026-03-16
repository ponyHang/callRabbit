import { exec } from 'child_process'
import type { ToolDefinition } from '../../../../shared/types'
import { registerTool } from '../tool-registry'
import { logger } from '../../../../shared/utils/logger'

const TAG = 'ShellExecTool'

const MAX_TIMEOUT = 30_000 // 30 seconds default
const MAX_OUTPUT = 50 * 1024 // 50KB output limit

const shellExecDef: ToolDefinition = {
  name: 'shell_exec',
  description: 'Execute a shell command and return the output. Use this to run scripts, install packages, compile code, etc.',
  category: 'system',
  parameters: {
    type: 'object',
    properties: {
      command: {
        type: 'string',
        description: 'The shell command to execute'
      },
      cwd: {
        type: 'string',
        description: 'Working directory for the command. Defaults to user home directory.'
      },
      timeout: {
        type: 'number',
        description: 'Timeout in milliseconds. Defaults to 30000 (30s). Maximum is 30000.'
      }
    },
    required: ['command']
  }
}

/**
 * Decode subprocess output bytes, auto-detecting encoding on Windows.
 *
 * When exec() uses a pipe (not a console window), cmd.exe writes bytes in
 * the system OEM code page (GBK/CP936 on Chinese Windows) regardless of
 * `chcp` settings. We try UTF-8 first (for programs that explicitly write
 * UTF-8), then fall back to GBK so Chinese text is never garbled.
 */
function decodeOutput(buf: Buffer): string {
  if (!buf || buf.length === 0) return ''
  if (process.platform !== 'win32') return buf.toString('utf-8')
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf)
  } catch {
    return new TextDecoder('gbk').decode(buf)
  }
}

async function shellExecHandler(args: Record<string, unknown>): Promise<string> {
  const command = args.command as string
  const cwd = args.cwd as string | undefined
  const timeout = Math.min(Number(args.timeout) || MAX_TIMEOUT, MAX_TIMEOUT)

  if (!command) throw new Error('command is required')

  logger.info(TAG, `Executing: ${command} (cwd: ${cwd || 'default'}, timeout: ${timeout}ms)`)

  return new Promise((resolve) => {
    exec(command, {
      cwd: cwd || undefined,
      timeout,
      maxBuffer: MAX_OUTPUT,
      shell: process.platform === 'win32' ? 'cmd.exe' : '/bin/bash',
      encoding: 'buffer'
    }, (error, stdoutBuf, stderrBuf) => {
      const parts: string[] = []

      const stdout = decodeOutput(stdoutBuf)
      if (stdout) {
        const trimmed = stdout.length > MAX_OUTPUT
          ? stdout.slice(0, MAX_OUTPUT) + '\n... (output truncated)'
          : stdout
        parts.push(trimmed)
      }

      const stderr = decodeOutput(stderrBuf)
      if (stderr) {
        const trimmed = stderr.length > MAX_OUTPUT
          ? stderr.slice(0, MAX_OUTPUT) + '\n... (stderr truncated)'
          : stderr
        parts.push(`[STDERR]\n${trimmed}`)
      }

      if (error) {
        if (error.killed) {
          parts.push(`[ERROR] Process killed (timeout: ${timeout}ms)`)
        } else {
          parts.push(`[EXIT CODE] ${error.code || 'unknown'}`)
        }
      } else {
        parts.push('[EXIT CODE] 0')
      }

      resolve(parts.join('\n'))
    })
  })
}

export function registerShellExecTool(): void {
  registerTool(shellExecDef, shellExecHandler)
  logger.info(TAG, 'Shell exec tool registered')
}
