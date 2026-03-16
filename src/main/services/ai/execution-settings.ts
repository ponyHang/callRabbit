import { getConfig } from '../config/store'

const DEFAULT_AGENT_TIMEOUT_SECONDS = 300
const DEFAULT_AGENT_MAX_ITERATIONS = 20

export interface ExecutionSettingsOptions {
  timeout?: number | null
  maxIterations?: number | null
  maxTimeout?: number | null
  maxMaxIterations?: number | null
}

function normalizePositiveInteger(value: unknown, fallback: number): number {
  const numericValue = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(numericValue) || numericValue <= 0) return fallback
  return Math.round(numericValue)
}

export function getConfiguredExecutionDefaults(): { timeout: number; maxIterations: number } {
  return {
    timeout: normalizePositiveInteger(getConfig('agentTimeout'), DEFAULT_AGENT_TIMEOUT_SECONDS),
    maxIterations: normalizePositiveInteger(getConfig('agentMaxIterations'), DEFAULT_AGENT_MAX_ITERATIONS)
  }
}

export function resolveExecutionSettings(
  options: ExecutionSettingsOptions = {}
): { timeout: number; maxIterations: number } {
  const defaults = getConfiguredExecutionDefaults()

  let timeout = Math.max(defaults.timeout, normalizePositiveInteger(options.timeout, 0))
  let maxIterations = Math.max(defaults.maxIterations, normalizePositiveInteger(options.maxIterations, 0))

  const maxTimeout = normalizePositiveInteger(options.maxTimeout, 0)
  const maxMaxIterations = normalizePositiveInteger(options.maxMaxIterations, 0)

  if (maxTimeout > 0) {
    timeout = Math.min(timeout, maxTimeout)
  }
  if (maxMaxIterations > 0) {
    maxIterations = Math.min(maxIterations, maxMaxIterations)
  }

  return { timeout, maxIterations }
}
