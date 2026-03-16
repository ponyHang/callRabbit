import os from 'os'
import { getCommandVersion } from './command-resolver'

/**
 * Collect system information for the environment diagnostics panel.
 *
 * All values are returned as strings so that they can be displayed
 * uniformly in the UI.
 */
export function getSystemInfo(): Record<string, string> {
  const cpus = os.cpus()
  const runtimeNodeVersion = process.versions.node
  const systemNodeVersion = getCommandVersion('node')

  return {
    platform: os.platform(),
    arch: os.arch(),
    nodeVersion: systemNodeVersion || runtimeNodeVersion,
    runtimeNodeVersion,
    systemNodeVersion: systemNodeVersion || '未检测到',
    nodeSource: systemNodeVersion ? 'system' : 'runtime',
    electronVersion: process.versions.electron ?? 'N/A',
    totalMemory: formatBytes(os.totalmem()),
    freeMemory: formatBytes(os.freemem()),
    cpus: cpus.length > 0 ? `${cpus.length}x ${cpus[0].model}` : 'Unknown',
    hostname: os.hostname(),
    osRelease: os.release(),
    uptime: formatUptime(os.uptime())
  }
}

/** Format a byte count into a human-readable string */
function formatBytes(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let value = bytes
  let unitIndex = 0

  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024
    unitIndex++
  }

  return `${value.toFixed(1)} ${units[unitIndex]}`
}

/** Format seconds into a human-readable uptime string */
function formatUptime(seconds: number): string {
  const days = Math.floor(seconds / 86400)
  const hours = Math.floor((seconds % 86400) / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)

  const parts: string[] = []
  if (days > 0) parts.push(`${days}d`)
  if (hours > 0) parts.push(`${hours}h`)
  parts.push(`${minutes}m`)

  return parts.join(' ')
}
