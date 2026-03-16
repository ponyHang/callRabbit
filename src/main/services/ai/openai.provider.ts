import type { StreamFunctionV2 } from './provider'
import type { ToolCall, StreamResult, ToolDefinition } from '../../../shared/types'
import { logger } from '../../../shared/utils/logger'

const TAG = 'OpenAI'

function convertToolsToOpenAIFormat(tools: ToolDefinition[]): unknown[] {
  return tools.map(t => ({
    type: 'function',
    function: {
      name: t.name,
      description: t.description,
      parameters: t.parameters
    }
  }))
}

async function doStreamRequest(
  url: string,
  apiKey: string,
  body: Record<string, unknown>,
  onChunk: (chunk: string) => void,
  signal?: AbortSignal
): Promise<StreamResult> {
  logger.info(TAG, `Request to ${url}, body size: ${JSON.stringify(body).length} bytes`)

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      Accept: 'text/event-stream',
      'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
      Connection: 'keep-alive'
    },
    body: JSON.stringify(body),
    signal
  })

  logger.info(TAG, `Response status: ${response.status} ${response.statusText}, content-type: ${response.headers.get('content-type')}`)

  // Detect WAF/challenge pages that return 200 with HTML instead of SSE
  const contentType = response.headers.get('content-type') || ''
  if (contentType.includes('text/html')) {
    const htmlBody = await response.text()
    logger.error(TAG, `Got HTML instead of SSE (WAF/challenge): ${htmlBody.slice(0, 300)}`)
    throw new Error('API 返回了网页而非数据流，可能被中转站防火墙拦截。请检查中转站 URL 是否正确，或更换中转站。')
  }

  if (!response.ok) {
    const errorText = await response.text()
    logger.error(TAG, `API error response: ${errorText.slice(0, 500)}`)
    throw new Error(`API error ${response.status}: ${errorText.slice(0, 500)}`)
  }

  if (!response.body) {
    throw new Error('No response body')
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let fullText = ''
  let finishReason: 'stop' | 'tool_calls' = 'stop'

  // Accumulate tool calls across chunks
  const toolCallMap = new Map<number, { id: string; name: string; arguments: string }>()

  try {
    let chunkCount = 0
    while (true) {
      const { done, value } = await reader.read()
      if (done) {
        // Flush any remaining bytes from the TextDecoder
        const remaining = decoder.decode()
        if (remaining) {
          buffer += remaining
        }
        logger.info(TAG, `Stream ended. Total chunks: ${chunkCount}, fullText length: ${fullText.length}`)
        break
      }

      const rawChunk = decoder.decode(value, { stream: true })
      buffer += rawChunk

      // Log first few raw chunks for debugging
      if (chunkCount < 3) {
        logger.info(TAG, `Raw chunk #${chunkCount}: ${rawChunk.slice(0, 200)}`)
      }
      chunkCount++

      const lines = buffer.split('\n')
      buffer = lines.pop() || ''

      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed || !trimmed.startsWith('data: ')) continue
        const data = trimmed.slice(6)

        if (data === '[DONE]') {
          logger.info(TAG, `[DONE] received. fullText length: ${fullText.length}`)
          // Build final result
          const toolCalls: ToolCall[] = []
          for (const [, tc] of toolCallMap) {
            toolCalls.push({ id: tc.id, name: tc.name, arguments: tc.arguments })
          }
          return {
            finishReason: toolCalls.length > 0 ? 'tool_calls' : finishReason,
            toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
            fullText
          }
        }

        try {
          const parsed = JSON.parse(data) as {
            choices?: Array<{
              delta?: {
                content?: string
                tool_calls?: Array<{
                  index: number
                  id?: string
                  function?: { name?: string; arguments?: string }
                }>
              }
              finish_reason?: string
            }>
          }

          const choice = parsed.choices?.[0]
          if (!choice) continue

          // Handle text content
          const content = choice.delta?.content
          if (content) {
            fullText += content
            onChunk(content)
          }

          // Handle finish_reason
          if (choice.finish_reason) {
            logger.info(TAG, `finish_reason: ${choice.finish_reason}, fullText length: ${fullText.length}`)
            if (choice.finish_reason === 'tool_calls') {
              finishReason = 'tool_calls'
            }
          }

          // Handle tool calls delta
          const deltaToolCalls = choice.delta?.tool_calls
          if (deltaToolCalls) {
            for (const dtc of deltaToolCalls) {
              const idx = dtc.index
              if (!toolCallMap.has(idx)) {
                toolCallMap.set(idx, {
                  id: dtc.id || '',
                  name: dtc.function?.name || '',
                  arguments: ''
                })
              }
              const existing = toolCallMap.get(idx)!
              if (dtc.id) existing.id = dtc.id
              if (dtc.function?.name) existing.name = dtc.function.name
              if (dtc.function?.arguments) existing.arguments += dtc.function.arguments
            }
          }
        } catch {
          // Skip malformed JSON chunks
        }
      }
    }

    // Process any remaining buffer content after stream end
    if (buffer.trim()) {
      const trimmed = buffer.trim()
      if (trimmed.startsWith('data: ')) {
        const data = trimmed.slice(6)
        if (data !== '[DONE]') {
          try {
            const parsed = JSON.parse(data) as {
              choices?: Array<{
                delta?: { content?: string }
                finish_reason?: string
              }>
            }
            const content = parsed.choices?.[0]?.delta?.content
            if (content) {
              fullText += content
              onChunk(content)
            }
          } catch {
            // Skip malformed final chunk
          }
        }
      }
    }
  } finally {
    reader.releaseLock()
  }

  // Fallback if [DONE] never arrived
  const toolCalls: ToolCall[] = []
  for (const [, tc] of toolCallMap) {
    toolCalls.push({ id: tc.id, name: tc.name, arguments: tc.arguments })
  }
  return {
    finishReason: toolCalls.length > 0 ? 'tool_calls' : finishReason,
    toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
    fullText
  }
}

export function createOpenAIProviderV2(baseUrl: string, apiKey: string): StreamFunctionV2 {
  return async (messages, model, onChunk, signal, tools) => {
    const url = `${baseUrl.replace(/\/$/, '')}/chat/completions`

    logger.info(TAG, `Sending to ${url}, model: ${model}, messages: ${messages.length}`)

    const apiMessages = messages.map(m => {
      const msg: Record<string, unknown> = { role: m.role, content: m.content }
      if (m.tool_calls) {
        msg.tool_calls = m.tool_calls.map(tc => ({
          id: tc.id,
          type: 'function',
          function: { name: tc.name, arguments: tc.arguments }
        }))
      }
      if (m.tool_call_id) {
        msg.tool_call_id = m.tool_call_id
      }
      if (m.name) {
        msg.name = m.name
      }
      return msg
    })

    const body: Record<string, unknown> = {
      model,
      messages: apiMessages,
      stream: true,
      temperature: 0.7,
      max_tokens: 4096
    }

    if (tools && tools.length > 0) {
      body.tools = convertToolsToOpenAIFormat(tools)
      body.tool_choice = 'auto'
    }

    try {
      return await doStreamRequest(url, apiKey, body, onChunk, signal)
    } catch (error: any) {
      // If the error is due to tools not being supported, retry without tools
      if (tools && tools.length > 0 && error.message && (
        error.message.includes('tool') ||
        error.message.includes('function') ||
        error.message.includes('400') ||
        error.message.includes('422')
      )) {
        logger.warn(TAG, 'Request with tools failed, retrying without tools:', error.message)
        const bodyWithoutTools = { ...body }
        delete bodyWithoutTools.tools
        delete bodyWithoutTools.tool_choice
        return await doStreamRequest(url, apiKey, bodyWithoutTools, onChunk, signal)
      }
      throw error
    }
  }
}

// Legacy V1 provider (kept for backward compatibility)
export function createOpenAIProvider(baseUrl: string, apiKey: string) {
  const v2 = createOpenAIProviderV2(baseUrl, apiKey)
  return async (
    messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
    model: string,
    onChunk: (chunk: string) => void,
    signal?: AbortSignal
  ): Promise<void> => {
    await v2(messages, model, onChunk, signal)
  }
}
