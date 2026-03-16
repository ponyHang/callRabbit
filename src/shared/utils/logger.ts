import fs from 'fs'
import path from 'path'
import { app } from 'electron'
import { getManagedStorageDir } from '../../main/services/storage/resource-storage.service'

type LogLevel = 'debug' | 'info' | 'warn' | 'error'

const LOG_COLORS: Record<LogLevel, string> = {
  debug: '\x1b[36m',
  info: '\x1b[32m',
  warn: '\x1b[33m',
  error: '\x1b[31m'
}

const RESET = '\x1b[0m'

function formatTime(): string {
  return new Date().toISOString().slice(11, 23)
}

function serializeLogArg(value: unknown): string {
  if (value instanceof Error) {
    return value.stack || value.message
  }
  if (typeof value === 'string') return value
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

function appendToLogFile(level: LogLevel, tag: string, args: unknown[]): void {
  try {
    if (!app?.isReady?.()) return
    const dir = getManagedStorageDir({ type: 'logs', source: 'main' })
    const filePath = path.join(dir, 'gorabbit.log')
    const line = `[${new Date().toISOString()}] [${level.toUpperCase()}] [${tag}] ${args.map(serializeLogArg).join(' ')}`
    fs.appendFileSync(filePath, `${line}
`, 'utf-8')
  } catch {
    // Ignore file logging failures to avoid impacting runtime logging.
  }
}

function log(level: LogLevel, tag: string, ...args: unknown[]): void {
  const color = LOG_COLORS[level]
  console.log(`${color}[${formatTime()}] [${level.toUpperCase()}] [${tag}]${RESET}`, ...args)
  appendToLogFile(level, tag, args)
}

export const logger = {
  debug: (tag: string, ...args: unknown[]) => log('debug', tag, ...args),
  info: (tag: string, ...args: unknown[]) => log('info', tag, ...args),
  warn: (tag: string, ...args: unknown[]) => log('warn', tag, ...args),
  error: (tag: string, ...args: unknown[]) => log('error', tag, ...args)
}
