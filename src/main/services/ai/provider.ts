import type { ToolDefinition, ToolCall, StreamResult } from '../../../shared/types'

export interface AIProviderInterface {
  name: string
  type: 'openai' | 'claude' | 'custom'
}

export type StreamCallback = (chunk: string) => void

export type StreamFunction = (
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
  model: string,
  onChunk: StreamCallback,
  signal?: AbortSignal
) => Promise<void>

// V2 types for tool-calling support

export type StreamCallbackV2 = (chunk: string) => void

export type StreamFunctionV2 = (
  messages: Array<{
    role: 'system' | 'user' | 'assistant' | 'tool'
    content: string
    tool_calls?: ToolCall[]
    tool_call_id?: string
    name?: string
  }>,
  model: string,
  onChunk: StreamCallbackV2,
  signal?: AbortSignal,
  tools?: ToolDefinition[]
) => Promise<StreamResult>
