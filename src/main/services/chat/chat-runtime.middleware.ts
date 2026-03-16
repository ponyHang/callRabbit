import { MessageRepo } from '../../database/repositories'
import type { APIMessage, ChatMessage, ChatMessagePage } from '../../../shared/types'
import { logger } from '../../../shared/utils/logger'
import { hasChatUiRecordMarker } from '../../../shared/utils/chat-ui-record'

const TAG = 'ChatRuntimeMiddleware'

const UI_PAGE_DEFAULT_LIMIT = 80
const UI_PAGE_MAX_LIMIT = 200
const UI_PAGE_MAX_TOTAL_CHARS = 220_000
const UI_SINGLE_MESSAGE_MAX_CHARS = 80_000

const PAGE_CACHE_TTL_MS = 8_000
const PAGE_CACHE_MAX_ENTRIES = 120

// Runtime context window for model inference
const CONTEXT_FETCH_LIMIT = 400
const CONTEXT_MAX_MESSAGES = 120
const CONTEXT_MAX_CHARS = 90_000

// Runtime hot/cold data offload
const HOT_STORE_KEEP_RECENT_MESSAGES = 1200
const HOT_STORE_TRIGGER_MESSAGES = 1500
const HOT_STORE_MAX_MOVE_PER_RUN = 1200
const HOT_STORE_OFFLOAD_DEBOUNCE_MS = 2500

interface PageCacheEntry {
  value: ChatMessagePage
  expiresAt: number
  touchedAt: number
}

const pageCache = new Map<string, PageCacheEntry>()
const offloadTimers = new Map<string, ReturnType<typeof setTimeout>>()

export interface ChatMessagePageQuery {
  limit?: number
  beforeCreatedAt?: number
  beforeId?: string
}

export interface RuntimeContextResult {
  messages: APIMessage[]
  totalMessages: number
  includedMessages: number
  droppedMessages: number
}

interface RuntimeMessageChunk {
  messages: ChatMessage[]
  estimatedChars: number
}

function clonePage(page: ChatMessagePage): ChatMessagePage {
  return {
    ...page,
    items: page.items.map(item => ({ ...item })),
    nextCursor: page.nextCursor ? { ...page.nextCursor } : undefined
  }
}

function buildPageCacheKey(conversationId: string, query?: ChatMessagePageQuery): string {
  const limit = Math.max(1, Math.min(UI_PAGE_MAX_LIMIT, Math.floor(query?.limit ?? UI_PAGE_DEFAULT_LIMIT)))
  const beforeCreatedAt = query?.beforeCreatedAt ?? 'latest'
  const beforeId = query?.beforeId ?? 'latest'
  return `${conversationId}::${limit}::${beforeCreatedAt}::${beforeId}`
}

function trimPageCache(): void {
  if (pageCache.size <= PAGE_CACHE_MAX_ENTRIES) return
  const sorted = [...pageCache.entries()].sort((a, b) => a[1].touchedAt - b[1].touchedAt)
  const removeCount = pageCache.size - PAGE_CACHE_MAX_ENTRIES
  for (let i = 0; i < removeCount; i++) {
    pageCache.delete(sorted[i][0])
  }
}

function capMessageContentForUI(message: ChatMessage): ChatMessage {
  if (message.content.length <= UI_SINGLE_MESSAGE_MAX_CHARS) {
    return message
  }

  return {
    ...message,
    content:
      `${message.content.slice(0, UI_SINGLE_MESSAGE_MAX_CHARS)}\n\n` +
      '[...message content truncated by runtime middleware to keep UI responsive...]'
  }
}

function capPageItemsForUI(items: ChatMessage[]): ChatMessage[] {
  const selected: ChatMessage[] = []
  let totalChars = 0

  for (let i = items.length - 1; i >= 0; i--) {
    const normalized = capMessageContentForUI(items[i])
    const nextSize = normalized.content.length + normalized.role.length + 64

    if (selected.length > 0 && totalChars + nextSize > UI_PAGE_MAX_TOTAL_CHARS) {
      break
    }

    selected.unshift(normalized)
    totalChars += nextSize
  }

  return selected
}

export function invalidateConversationRuntimeCache(conversationId?: string): void {
  if (!conversationId) {
    pageCache.clear()
    return
  }

  for (const key of pageCache.keys()) {
    if (key.startsWith(`${conversationId}::`)) {
      pageCache.delete(key)
    }
  }
}

export function scheduleConversationRuntimeOffload(conversationId: string): void {
  if (!conversationId) return

  const prevTimer = offloadTimers.get(conversationId)
  if (prevTimer) {
    clearTimeout(prevTimer)
  }

  const timer = setTimeout(() => {
    offloadTimers.delete(conversationId)
    try {
      const moved = MessageRepo.archiveOverflowByConversation(conversationId, {
        keepRecent: HOT_STORE_KEEP_RECENT_MESSAGES,
        triggerAbove: HOT_STORE_TRIGGER_MESSAGES,
        maxMove: HOT_STORE_MAX_MOVE_PER_RUN
      })
      if (moved > 0) {
        invalidateConversationRuntimeCache(conversationId)
        logger.info(TAG, `Offloaded ${moved} old messages for conversation ${conversationId}`)
      }
    } catch (error) {
      logger.warn(TAG, `Failed to offload messages for ${conversationId}`, error)
    }
  }, HOT_STORE_OFFLOAD_DEBOUNCE_MS)

  offloadTimers.set(conversationId, timer)
}

export function cancelConversationRuntimeOffload(conversationId: string): void {
  const timer = offloadTimers.get(conversationId)
  if (!timer) return
  clearTimeout(timer)
  offloadTimers.delete(conversationId)
}

function toApiMessage(message: ChatMessage): APIMessage {
  const api: APIMessage = {
    role: message.role,
    content: message.content
  }
  if (message.toolCalls) api.tool_calls = message.toolCalls
  if (message.toolCallId) api.tool_call_id = message.toolCallId
  if (message.toolName) api.name = message.toolName
  return api
}

function estimateMessageChars(message: ChatMessage): number {
  return message.content.length + message.role.length + 24
}

function estimateChunkChars(messages: ChatMessage[]): number {
  return messages.reduce((total, message) => total + estimateMessageChars(message), 0)
}

function buildRuntimeChunks(messages: ChatMessage[]): RuntimeMessageChunk[] {
  const chunks: RuntimeMessageChunk[] = []

  for (let index = 0; index < messages.length; index++) {
    const current = messages[index]

    if (hasChatUiRecordMarker(current.content)) {
      logger.info(TAG, `Skipping UI-only record message from runtime context: ${current.id}`)
      continue
    }

    if (current.role === 'tool') {
      logger.warn(TAG, `Dropping orphan tool message from runtime context: ${current.id}`)
      continue
    }

    if (current.role === 'assistant' && Array.isArray(current.toolCalls) && current.toolCalls.length > 0) {
      const toolCallIds = new Set(current.toolCalls.map(item => item.id).filter(Boolean))
      const groupedMessages: ChatMessage[] = [current]
      const matchedToolCallIds = new Set<string>()
      let nextIndex = index + 1

      while (nextIndex < messages.length && messages[nextIndex].role === 'tool') {
        const toolMessage = messages[nextIndex]
        if (toolMessage.toolCallId && toolCallIds.has(toolMessage.toolCallId)) {
          groupedMessages.push(toolMessage)
          matchedToolCallIds.add(toolMessage.toolCallId)
          nextIndex++
          continue
        }
        break
      }

      index = nextIndex - 1

      if (toolCallIds.size === 0 || matchedToolCallIds.size !== toolCallIds.size) {
        logger.warn(
          TAG,
          `Dropping incomplete tool-call batch from runtime context: assistant=${current.id}, expected=${toolCallIds.size}, matched=${matchedToolCallIds.size}`
        )
        continue
      }

      chunks.push({
        messages: groupedMessages,
        estimatedChars: estimateChunkChars(groupedMessages)
      })
      continue
    }

    chunks.push({
      messages: [current],
      estimatedChars: estimateMessageChars(current)
    })
  }

  return chunks
}

function flattenRuntimeChunks(chunks: RuntimeMessageChunk[]): ChatMessage[] {
  return chunks.flatMap(chunk => chunk.messages)
}

/**
 * Runtime middleware: paginate message history for renderer to avoid
 * mounting huge DOM trees for long conversations.
 */
export function getPagedConversationMessages(
  conversationId: string,
  query?: ChatMessagePageQuery
): ChatMessagePage {
  const key = buildPageCacheKey(conversationId, query)
  const now = Date.now()
  const cached = pageCache.get(key)
  if (cached && cached.expiresAt > now) {
    cached.touchedAt = now
    return clonePage(cached.value)
  }

  const limit = Math.max(1, Math.min(UI_PAGE_MAX_LIMIT, Math.floor(query?.limit ?? UI_PAGE_DEFAULT_LIMIT)))
  const page = MessageRepo.getPageByConversation(conversationId, {
    limit,
    beforeCreatedAt: query?.beforeCreatedAt,
    beforeId: query?.beforeId
  })

  const cappedItems = capPageItemsForUI(page.items ?? [])
  const oldest = cappedItems[cappedItems.length - 1]
  const value: ChatMessagePage = {
    ...page,
    items: cappedItems,
    loaded: cappedItems.length,
    hasMore: page.hasMore || cappedItems.length < (page.items?.length ?? 0),
    nextCursor: oldest ? { createdAt: oldest.createdAt, id: oldest.id } : page.nextCursor
  }

  pageCache.set(key, {
    value,
    expiresAt: now + PAGE_CACHE_TTL_MS,
    touchedAt: now
  })
  trimPageCache()

  return clonePage(value)
}

/**
 * Runtime middleware: keep a bounded context window when building model input.
 * This prevents each request from carrying full historical payload.
 */
export function buildRuntimeContext(conversationId: string): RuntimeContextResult {
  const totalMessages = MessageRepo.countByConversation(conversationId)
  const recentMessages = MessageRepo.getRecentByConversation(conversationId, CONTEXT_FETCH_LIMIT)

  const runtimeChunks = buildRuntimeChunks(recentMessages)
  const selectedChunks: RuntimeMessageChunk[] = []
  let selectedMessageCount = 0
  let totalChars = 0

  for (let i = runtimeChunks.length - 1; i >= 0; i--) {
    const chunk = runtimeChunks[i]
    const nextMessageCount = selectedMessageCount + chunk.messages.length

    if (nextMessageCount > CONTEXT_MAX_MESSAGES && selectedChunks.length > 0) break
    if (totalChars + chunk.estimatedChars > CONTEXT_MAX_CHARS && selectedChunks.length > 0) break

    selectedChunks.unshift(chunk)
    selectedMessageCount = nextMessageCount
    totalChars += chunk.estimatedChars
  }

  const selected = flattenRuntimeChunks(selectedChunks)

  // Ensure at least one most-recent system message is present when available.
  if (!selected.some(m => m.role === 'system')) {
    const latestSystem = [...recentMessages].reverse().find(m => m.role === 'system')
    if (latestSystem) {
      selected.unshift(latestSystem)
    }
  }

  const droppedMessages = Math.max(0, totalMessages - selected.length)
  if (droppedMessages > 0) {
    logger.info(
      TAG,
      `Conversation ${conversationId}: total=${totalMessages}, included=${selected.length}, dropped=${droppedMessages}`
    )
  }

  return {
    messages: selected.map(toApiMessage),
    totalMessages,
    includedMessages: selected.length,
    droppedMessages
  }
}
