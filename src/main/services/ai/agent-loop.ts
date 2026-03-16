import type {
  ToolDefinition,
  ToolCall,
  ToolResult,
  StreamChunkV2,
  APIMessage,
  StreamResult
} from '../../../shared/types'
import type { StreamFunctionV2 } from './provider'
import { executeTool } from '../tools/tool-executor'
import { getTool } from '../tools/tool-registry'
import { checkPermission } from '../tools/permission-manager'
import { logger } from '../../../shared/utils/logger'

const TAG = 'AgentLoop'
const MAX_ITERATIONS = 20
const TOTAL_TIMEOUT_MS = 300_000

export interface AgentLoopOptions {
  messages: APIMessage[]
  model: string
  provider: StreamFunctionV2
  tools: ToolDefinition[]
  onChunk: (chunk: StreamChunkV2) => void
  permissionChecker?: (toolCall: ToolCall) => Promise<boolean>
  signal?: AbortSignal
  maxIterations?: number
  timeout?: number
}

export interface AgentLoopResult {
  messages: APIMessage[]
  totalIterations: number
}

export async function runAgentLoop(options: AgentLoopOptions): Promise<AgentLoopResult> {
  const {
    messages,
    model,
    provider,
    tools,
    onChunk,
    permissionChecker,
    signal,
    maxIterations: customMaxIterations,
    timeout: customTimeout
  } = options

  const effectiveMaxIterations = customMaxIterations ?? MAX_ITERATIONS
  const effectiveTimeout = customTimeout ? customTimeout * 1000 : TOTAL_TIMEOUT_MS

  const workingMessages = [...messages]
  let iterations = 0

  // Internal abort controller for timeout — aborts provider calls immediately on timeout
  const timeoutController = new AbortController()
  let timedOut = false
  const timeoutId = setTimeout(() => {
    timedOut = true
    logger.warn(TAG, `Agent loop timeout after ${Math.round(effectiveTimeout / 1000)}s — aborting`)
    onChunk({ type: 'error', error: `执行超时（${Math.round(effectiveTimeout / 1000)}s），已自动终止。` })
    timeoutController.abort()
  }, effectiveTimeout)

  // Forward external user-stop signal to timeout controller so a single signal handles both
  if (signal) {
    signal.addEventListener('abort', () => timeoutController.abort(), { once: true })
  }

  try {
    while (iterations < effectiveMaxIterations) {
      // Check abort (user stop or timeout)
      if (timeoutController.signal.aborted) break

      iterations++
      logger.info(TAG, `Iteration ${iterations}/${effectiveMaxIterations}`)

      // Call the AI provider — pass timeout signal so it's cancelled immediately on timeout
      let result: StreamResult
      try {
        result = await provider(
          workingMessages,
          model,
          (chunk: string) => {
            onChunk({ type: 'text', content: chunk })
          },
          timeoutController.signal,
          tools.length > 0 ? tools : undefined
        )
        logger.info(TAG, `Provider returned: finishReason=${result.finishReason}, fullText length=${result.fullText.length}, toolCalls=${result.toolCalls?.length ?? 0}`)
      } catch (error: any) {
        if (error.name === 'AbortError' || timeoutController.signal.aborted) {
          // If user stopped (not timeout), propagate so IPC treats it as user cancel
          if (!timedOut) throw error
          break
        }
        logger.error(TAG, 'Provider error:', error.message)
        onChunk({ type: 'error', error: error.message })
        break
      }

      // If the model finished with 'stop', we're done
      if (result.finishReason === 'stop') {
        // Add assistant message to history
        if (result.fullText) {
          workingMessages.push({
            role: 'assistant',
            content: result.fullText
          })
        }
        break
      }

      // If the model wants to call tools
      if (result.finishReason === 'tool_calls' && result.toolCalls && result.toolCalls.length > 0) {
        // Add assistant message with tool calls to history
        workingMessages.push({
          role: 'assistant',
          content: result.fullText || '',
          tool_calls: result.toolCalls
        })

        // Execute each tool call
        for (const toolCall of result.toolCalls) {
          // Abort check before each tool
          if (timeoutController.signal.aborted) break

          // Notify frontend about tool call
          onChunk({
            type: 'tool_call',
            toolCall,
            status: 'pending'
          })

          // Permission check
          const registered = getTool(toolCall.name)
          if (!registered) {
            const errorResult: ToolResult = {
              toolCallId: toolCall.id,
              success: false,
              output: '',
              error: `Unknown tool: ${toolCall.name}`,
              durationMs: 0
            }
            onChunk({ type: 'tool_result', result: errorResult })
            workingMessages.push({
              role: 'tool',
              content: JSON.stringify({ error: errorResult.error }),
              tool_call_id: toolCall.id,
              name: toolCall.name
            })
            continue
          }

          const permResult = checkPermission(toolCall.name, registered.definition.category)

          if (permResult === 'denied') {
            const deniedResult: ToolResult = {
              toolCallId: toolCall.id,
              success: false,
              output: '',
              error: 'Permission denied: this tool is blocked by your security settings.',
              durationMs: 0
            }
            onChunk({
              type: 'tool_call',
              toolCall,
              status: 'denied'
            })
            onChunk({ type: 'tool_result', result: deniedResult })
            workingMessages.push({
              role: 'tool',
              content: JSON.stringify({ error: deniedResult.error }),
              tool_call_id: toolCall.id,
              name: toolCall.name
            })
            continue
          }

          if (permResult === 'ask') {
            // Check with the permission checker callback (frontend approval)
            if (permissionChecker) {
              const approved = await permissionChecker(toolCall)
              if (!approved) {
                const deniedResult: ToolResult = {
                  toolCallId: toolCall.id,
                  success: false,
                  output: '',
                  error: 'User denied tool execution.',
                  durationMs: 0
                }
                onChunk({
                  type: 'tool_call',
                  toolCall,
                  status: 'denied'
                })
                onChunk({ type: 'tool_result', result: deniedResult })
                workingMessages.push({
                  role: 'tool',
                  content: JSON.stringify({ error: deniedResult.error }),
                  tool_call_id: toolCall.id,
                  name: toolCall.name
                })
                continue
              }
            }
          }

          // Execute tool
          onChunk({
            type: 'tool_call',
            toolCall,
            status: 'running'
          })

          // Calculate remaining time for tool execution timeout
          const toolResult = await executeTool(toolCall)

          onChunk({
            type: 'tool_call',
            toolCall,
            status: toolResult.success ? 'completed' : 'failed'
          })
          onChunk({ type: 'tool_result', result: toolResult })

          // Add tool result to message history
          workingMessages.push({
            role: 'tool',
            content: toolResult.success
              ? toolResult.output
              : JSON.stringify({ error: toolResult.error }),
            tool_call_id: toolCall.id,
            name: toolCall.name
          })
        }

        // Abort check after tool calls
        if (timeoutController.signal.aborted) break

        // Continue the loop — the model will see tool results and respond
        continue
      }

      // Unexpected case — break
      break
    }
  } finally {
    clearTimeout(timeoutId)
  }

  if (iterations >= effectiveMaxIterations) {
    logger.warn(TAG, 'Agent loop reached maximum iterations')
    onChunk({ type: 'error', error: `已达到最大迭代次数（${effectiveMaxIterations}），任务结束。` })
  }

  return {
    messages: workingMessages,
    totalIterations: iterations
  }
}
