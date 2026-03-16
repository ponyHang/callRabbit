import type { StreamFunctionV2 } from './provider'
import type { ToolCall, ToolDefinition } from '../../../shared/types'
import { logger } from '../../../shared/utils/logger'

const TAG = 'Claude'

function convertToolsToClaudeFormat(tools: ToolDefinition[]): unknown[] {
  return tools.map(t => ({
    name: t.name,
    description: t.description,
    input_schema: t.parameters
  }))
}

export function createClaudeProviderV2(baseUrl: string, apiKey: string): StreamFunctionV2 {
  return async (messages, model, onChunk, signal, tools) => {
    const url = `${baseUrl.replace(/\/$/, '')}/messages`

    logger.info(TAG, `Sending to ${url}, model: ${model}`)

    // Separate system message from conversation
    const systemMessage = messages.find(m => m.role === 'system')
    const chatMessages = messages.filter(m => m.role !== 'system')

    // Convert messages to Claude format
    const claudeMessages = chatMessages.map(m => {
      if (m.role === 'assistant' && m.tool_calls && m.tool_calls.length > 0) {
        // Assistant message with tool_use blocks
        const content: unknown[] = []
        if (m.content) {
          content.push({ type: 'text', text: m.content })
        }
        for (const tc of m.tool_calls) {
          content.push({
            type: 'tool_use',
            id: tc.id,
            name: tc.name,
            input: JSON.parse(tc.arguments || '{}')
          })
        }
        return { role: 'assistant', content }
      }
      if (m.role === 'tool') {
        return {
          role: 'user',
          content: [
            {
              type: 'tool_result',
              tool_use_id: m.tool_call_id,
              content: m.content
            }
          ]
        }
      }
      return { role: m.role, content: m.content }
    })

    const body: Record<string, unknown> = {
      model,
      max_tokens: 4096,
      stream: true,
      messages: claudeMessages
    }

    if (systemMessage) {
      body.system = systemMessage.content
    }

    if (tools && tools.length > 0) {
      body.tools = convertToolsToClaudeFormat(tools)
    }

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'text/event-stream',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
        Connection: 'keep-alive'
      },
      body: JSON.stringify(body),
      signal
    })

    // Detect WAF/challenge pages
    const contentType = response.headers.get('content-type') || ''
    if (contentType.includes('text/html')) {
      const htmlBody = await response.text()
      logger.error(TAG, `Got HTML instead of SSE (WAF/challenge): ${htmlBody.slice(0, 300)}`)
      throw new Error('API 返回了网页而非数据流，可能被中转站防火墙拦截。请检查中转站 URL 是否正确，或更换中转站。')
    }

    if (!response.ok) {
      const errorText = await response.text()
      throw new Error(`Claude API error ${response.status}: ${errorText.slice(0, 500)}`)
    }

    if (!response.body) {
      throw new Error('No response body')
    }

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let fullText = ''
    let finishReason: 'stop' | 'tool_calls' = 'stop'

    // Track current content block for tool_use
    let currentBlockType: 'text' | 'tool_use' | null = null
    let currentToolId = ''
    let currentToolName = ''
    let currentToolInput = ''
    const toolCalls: ToolCall[] = []

    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) {
          // Flush any remaining bytes from the TextDecoder
          const remaining = decoder.decode()
          if (remaining) {
            buffer += remaining
          }
          break
        }

        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() || ''

        for (const line of lines) {
          const trimmed = line.trim()
          if (!trimmed || !trimmed.startsWith('data: ')) continue
          const data = trimmed.slice(6)

          try {
            const parsed = JSON.parse(data) as {
              type?: string
              index?: number
              content_block?: {
                type?: string
                id?: string
                name?: string
                text?: string
              }
              delta?: {
                type?: string
                text?: string
                partial_json?: string
                stop_reason?: string
              }
              message?: {
                stop_reason?: string
              }
            }

            switch (parsed.type) {
              case 'content_block_start': {
                if (parsed.content_block?.type === 'tool_use') {
                  currentBlockType = 'tool_use'
                  currentToolId = parsed.content_block.id || ''
                  currentToolName = parsed.content_block.name || ''
                  currentToolInput = ''
                } else {
                  currentBlockType = 'text'
                }
                break
              }

              case 'content_block_delta': {
                if (currentBlockType === 'text' && parsed.delta?.text) {
                  fullText += parsed.delta.text
                  onChunk(parsed.delta.text)
                }
                if (currentBlockType === 'tool_use' && parsed.delta?.partial_json) {
                  currentToolInput += parsed.delta.partial_json
                }
                break
              }

              case 'content_block_stop': {
                if (currentBlockType === 'tool_use') {
                  toolCalls.push({
                    id: currentToolId,
                    name: currentToolName,
                    arguments: currentToolInput
                  })
                }
                currentBlockType = null
                break
              }

              case 'message_delta': {
                if (parsed.delta?.stop_reason === 'tool_use') {
                  finishReason = 'tool_calls'
                }
                break
              }

              case 'message_stop': {
                return {
                  finishReason: toolCalls.length > 0 ? 'tool_calls' : finishReason,
                  toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
                  fullText
                }
              }
            }
          } catch {
            // Skip malformed chunks
          }
        }
      }

      // Process any remaining buffer content after stream end
      if (buffer.trim()) {
        const trimmed = buffer.trim()
        if (trimmed.startsWith('data: ')) {
          const data = trimmed.slice(6)
          try {
            const parsed = JSON.parse(data) as {
              type?: string
              delta?: { text?: string }
            }
            if (parsed.type === 'content_block_delta' && parsed.delta?.text) {
              fullText += parsed.delta.text
              onChunk(parsed.delta.text)
            }
          } catch {
            // Skip malformed final chunk
          }
        }
      }
    } finally {
      reader.releaseLock()
    }

    return {
      finishReason: toolCalls.length > 0 ? 'tool_calls' : finishReason,
      toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
      fullText
    }
  }
}

// Legacy V1 provider (kept for backward compatibility)
export function createClaudeProvider(baseUrl: string, apiKey: string) {
  const v2 = createClaudeProviderV2(baseUrl, apiKey)
  return async (
    messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
    model: string,
    onChunk: (chunk: string) => void,
    signal?: AbortSignal
  ): Promise<void> => {
    await v2(messages, model, onChunk, signal)
  }
}
