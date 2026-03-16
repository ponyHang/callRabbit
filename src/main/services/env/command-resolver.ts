import { execFileSync } from 'child_process'
import { existsSync } from 'fs'
import { join } from 'path'

export type EnvCommand = 'node' | 'npm' | 'pnpm' | 'corepack' | 'winget'

const VERSION_PROBE_ARGS: Record<EnvCommand, string[]> = {
  node: ['--version'],
  npm: ['--version'],
  pnpm: ['--version'],
  corepack: ['--version'],
  winget: ['--version']
}

function getNodeInstallDirectories(): string[] {
  const candidates = [
    process.env.ProgramFiles ? join(process.env.ProgramFiles, 'nodejs') : '',
    process.env['ProgramFiles(x86)'] ? join(process.env['ProgramFiles(x86)'], 'nodejs') : '',
    process.env.LocalAppData ? join(process.env.LocalAppData, 'Programs', 'nodejs') : ''
  ]

  return Array.from(new Set(candidates.filter(Boolean)))
}

function getWindowsCandidates(command: EnvCommand): string[] {
  const namedCandidates: string[] = []
  const explicitCandidates: string[] = []
  const nodeInstallDirs = getNodeInstallDirectories()

  switch (command) {
    case 'node':
      namedCandidates.push('node', 'node.exe')
      explicitCandidates.push(...nodeInstallDirs.map(dir => join(dir, 'node.exe')))
      break
    case 'npm':
      namedCandidates.push('npm.cmd', 'npm')
      explicitCandidates.push(...nodeInstallDirs.map(dir => join(dir, 'npm.cmd')))
      break
    case 'pnpm':
      namedCandidates.push('pnpm.cmd', 'pnpm')
      if (process.env.APPDATA) {
        explicitCandidates.push(join(process.env.APPDATA, 'npm', 'pnpm.cmd'))
      }
      break
    case 'corepack':
      namedCandidates.push('corepack.cmd', 'corepack')
      explicitCandidates.push(...nodeInstallDirs.map(dir => join(dir, 'corepack.cmd')))
      break
    case 'winget':
      namedCandidates.push('winget', 'winget.exe')
      if (process.env.LocalAppData) {
        explicitCandidates.push(join(process.env.LocalAppData, 'Microsoft', 'WindowsApps', 'winget.exe'))
      }
      break
  }

  return Array.from(new Set([
    ...namedCandidates,
    ...explicitCandidates.filter(candidate => existsSync(candidate))
  ]))
}

function getCandidates(command: EnvCommand): string[] {
  if (process.platform !== 'win32') {
    return [command]
  }

  return getWindowsCandidates(command)
}

function probeExecutable(executable: string, probeArgs: string[]): boolean {
  try {
    execFileSync(executable, probeArgs, {
      encoding: 'utf-8',
      stdio: 'pipe',
      timeout: 10_000,
      windowsHide: true
    })
    return true
  } catch {
    return false
  }
}

export function resolveCommand(command: EnvCommand): string | null {
  const probeArgs = VERSION_PROBE_ARGS[command]
  for (const candidate of getCandidates(command)) {
    if (probeExecutable(candidate, probeArgs)) {
      return candidate
    }
  }

  return null
}

export function commandExists(command: EnvCommand): boolean {
  return resolveCommand(command) !== null
}

export function getCommandVersion(command: EnvCommand): string | null {
  const executable = resolveCommand(command)
  if (!executable) return null

  try {
    return execFileSync(executable, VERSION_PROBE_ARGS[command], {
      encoding: 'utf-8',
      stdio: 'pipe',
      timeout: 10_000,
      windowsHide: true
    }).trim()
  } catch {
    return null
  }
}
