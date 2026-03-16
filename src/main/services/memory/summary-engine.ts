import type { StreamFunction } from '../ai/provider'
import type { ChatMessage } from '../../../shared/types'
import { logger } from '../../../shared/utils/logger'

const TAG = 'SummaryEngine'

/** A key-value pair extracted from conversation content */
export interface ExtractedInfo {
  key: string
  content: string
}

/**
 * System prompt instructing the AI to extract structured key facts
 * from a conversation.
 */
const EXTRACTION_PROMPT = `You are a precise information extraction engine.
Analyze the following conversation messages and extract key facts,
user preferences, and important context as structured key-value pairs.

Rules:
1. Each key should be a short, descriptive identifier (e.g., "user_language", "project_name").
2. Each content value should be a concise but complete statement of the fact.
3. Focus on information that would be useful for future conversations.
4. Ignore greetings, filler, and transient discussion.
5. Return ONLY a JSON array of objects with "key" and "content" fields.
6. If no meaningful information can be extracted, return an empty array [].

Example output:
[
  { "key": "preferred_language", "content": "User prefers to communicate in Chinese" },
  { "key": "project_tech_stack", "content": "Project uses Electron + Vue 3 + TypeScript" }
]`

/**
 * Extract key information from a set of conversation messages using an AI provider.
 *
 * @param messages - The conversation messages to analyze.
 * @param streamFn - A stream function from any configured AI provider.
 * @param model    - The model identifier to use for extraction.
 * @returns An array of extracted key-value pairs.
 */
export async function extractKeyInfo(
  messages: ChatMessage[],
  streamFn: StreamFunction,
  model: string
): Promise<ExtractedInfo[]> {
  if (messages.length === 0) {
    return []
  }

  // Format the conversation for the extraction prompt
  const conversationText = messages
    .map((m) => `[${m.role}]: ${m.content}`)
    .join('\n')

  const requestMessages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
    { role: 'system', content: EXTRACTION_PROMPT },
    { role: 'user', content: conversationText }
  ]

  let fullResponse = ''

  try {
    await streamFn(
      requestMessages,
      model,
      (chunk: string) => {
        fullResponse += chunk
      }
    )

    return parseExtractionResponse(fullResponse)
  } catch (error) {
    logger.error(TAG, 'Failed to extract key info:', error)
    return []
  }
}

/**
 * Parse the AI's JSON response into ExtractedInfo items.
 *
 * Handles common edge cases such as markdown code fences wrapping the JSON.
 */
function parseExtractionResponse(response: string): ExtractedInfo[] {
  let cleaned = response.trim()

  // Strip markdown code fences if present
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '')
  }

  try {
    const parsed = JSON.parse(cleaned)

    if (!Array.isArray(parsed)) {
      logger.warn(TAG, 'Extraction response is not an array')
      return []
    }

    return parsed.filter(
      (item: unknown): item is ExtractedInfo =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as Record<string, unknown>).key === 'string' &&
        typeof (item as Record<string, unknown>).content === 'string'
    )
  } catch (error) {
    logger.error(TAG, 'Failed to parse extraction response:', error)
    return []
  }
}
