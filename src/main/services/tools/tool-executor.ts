import type { ToolCall, ToolResult } from '../../../shared/types'
import { getTool } from './tool-registry'
import { logger } from '../../../shared/utils/logger'

const TAG = 'ToolExecutor'
const DEFAULT_TIMEOUT_MS = 30_000
const MAX_OUTPUT_BYTES = 50 * 1024 // 50KB
const TOOL_TIMEOUT_OVERRIDES: Record<string, number> = {
  image_generate: 180_000
}

export async function executeTool(toolCall: ToolCall, timeoutMs?: number): Promise<ToolResult> {
  const startTime = Date.now()
  const effectiveTimeoutMs = timeoutMs ?? TOOL_TIMEOUT_OVERRIDES[toolCall.name] ?? DEFAULT_TIMEOUT_MS

  const registered = getTool(toolCall.name)
  if (!registered) {
    return {
      toolCallId: toolCall.id,
      success: false,
      output: '',
      error: `Unknown tool: ${toolCall.name}`,
      durationMs: Date.now() - startTime
    }
  }

  let args: Record<string, unknown>
  try {
    args = JSON.parse(toolCall.arguments || '{}')
  } catch {
    return {
      toolCallId: toolCall.id,
      success: false,
      output: '',
      error: `Invalid JSON arguments: ${toolCall.arguments}`,
      durationMs: Date.now() - startTime
    }
  }

  try {
    const result = await Promise.race([
      registered.handler(args),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error(`Tool execution timed out after ${effectiveTimeoutMs}ms`)), effectiveTimeoutMs)
      )
    ])

    // Truncate output if too large
    let output = result
    if (output.length > MAX_OUTPUT_BYTES) {
      output = output.slice(0, MAX_OUTPUT_BYTES) + '\n\n[Output truncated at 50KB]'
    }

    return {
      toolCallId: toolCall.id,
      success: true,
      output,
      durationMs: Date.now() - startTime
    }
  } catch (error: any) {
    logger.error(TAG, `Tool "${toolCall.name}" execution failed:`, error.message)
    return {
      toolCallId: toolCall.id,
      success: false,
      output: '',
      error: error.message || 'Tool execution failed',
      durationMs: Date.now() - startTime
    }
  }
}
