/**
 * Self-Learning Service
 *
 * Periodically extracts knowledge from recent conversations
 * and stores them as semantic memories for future use.
 *
 * Extraction capabilities:
 * - User preferences (language, style, explicit likes/dislikes)
 * - Topic patterns across conversations
 * - Tool usage patterns and approval rates
 * - Immediate single-conversation learning
 */

import { MemoryRepo, MessageRepo, ConversationRepo, ToolCallRepo } from '../../database/repositories'
import { getConfig } from '../config/store'
import { logger } from '../../../shared/utils/logger'
import type { ChatMessage } from '../../../shared/types'

const TAG = 'SelfLearning'

let learningTimer: ReturnType<typeof setInterval> | null = null
let lastRunTimestamp: number | null = null
let isRunning = false
const LEARNING_CONVERSATION_MESSAGE_LIMIT = 240

// ---------------------------------------------------------------------------
// Preference keywords mapping
// ---------------------------------------------------------------------------

interface PreferencePattern {
  keywords: string[]
  category: string
}

const PREFERENCE_PATTERNS: PreferencePattern[] = [
  {
    keywords: ['我喜欢', '我偏好', '我习惯', '我更喜欢', '我倾向于'],
    category: 'preference:like'
  },
  {
    keywords: ['请用', '请使用', '用中文', '用英文', '使用中文', '使用英文'],
    category: 'preference:language'
  },
  {
    keywords: ['不要', '别用', '不需要', '请不要', '避免', '不想要'],
    category: 'preference:dislike'
  },
  {
    keywords: ['总是', '每次都', '一直', '始终'],
    category: 'preference:always'
  },
  {
    keywords: ['简短', '详细', '简洁', '精简', '展开说', '详细说明'],
    category: 'preference:verbosity'
  },
  {
    keywords: ['代码', '编程', '开发', '写代码'],
    category: 'preference:coding'
  }
]

// ---------------------------------------------------------------------------
// extractPreferences
// ---------------------------------------------------------------------------

/**
 * Analyze user messages for explicit preference statements.
 * Looks for keywords such as "我喜欢", "请用", "不要", "总是", "我偏好", "我习惯".
 * Stores matches as `layer: 'user_profile'` memories.
 */
function extractPreferences(messages: ChatMessage[], conversationId: string): void {
  const userMessages = messages.filter(m => m.role === 'user')
  if (userMessages.length === 0) return

  for (const msg of userMessages) {
    const content = msg.content
    if (!content || typeof content !== 'string') continue

    for (const pattern of PREFERENCE_PATTERNS) {
      for (const keyword of pattern.keywords) {
        const idx = content.indexOf(keyword)
        if (idx === -1) continue

        // Extract a context window around the keyword (up to 100 chars)
        const start = Math.max(0, idx - 10)
        const end = Math.min(content.length, idx + keyword.length + 80)
        const snippet = content.slice(start, end).trim()

        // Check for duplicates: avoid storing the same preference twice
        const existingKey = `${pattern.category}:${snippet.slice(0, 40)}`
        const existing = MemoryRepo.search(existingKey)
        if (existing.length > 0) continue

        const now = Date.now()
        MemoryRepo.create({
          layer: 'user_profile',
          key: existingKey,
          content: `用户表达了偏好: "${snippet}"`,
          source: 'self-learning',
          conversationId,
          relevanceScore: 0.8,
          createdAt: now,
          updatedAt: now
        })

        logger.info(TAG, `Extracted preference [${pattern.category}]: ${snippet.slice(0, 50)}`)
      }
    }
  }
}

// ---------------------------------------------------------------------------
// extractTopicPatterns
// ---------------------------------------------------------------------------

/**
 * Analyze across conversations to find common keywords and topic groupings.
 * Extracts topic frequency data and stores as `layer: 'semantic'` memories.
 */
function extractTopicPatterns(conversations: Array<{ id: string; title: string }>): void {
  if (conversations.length < 2) return

  // Build a keyword frequency map across all conversations
  const keywordFreq = new Map<string, { count: number; convIds: string[] }>()

  // Common stop words to ignore
  const stopWords = new Set([
    '的', '了', '是', '在', '我', '有', '和', '就', '不', '人', '都', '一', '一个',
    '上', '也', '而', '对', '说', '与', '到', '这', '为', '中', '那', '你', '他',
    '她', '它', '们', '会', '着', '能', '好', '很', '要', '把', '被', '让', '吗',
    '吧', '呢', '啊', '哦', '嗯', '呀', '啦', '哈', '么', '什么', '怎么', '这个',
    '那个', '可以', '没有', '如何', '还是', '或者', '但是', '因为', '所以', '如果',
    'the', 'a', 'an', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
    'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could',
    'should', 'may', 'might', 'can', 'shall', 'to', 'of', 'in', 'for',
    'on', 'with', 'at', 'by', 'from', 'as', 'into', 'through', 'during',
    'and', 'but', 'or', 'not', 'no', 'nor', 'so', 'yet', 'both', 'either',
    'i', 'you', 'he', 'she', 'it', 'we', 'they', 'me', 'him', 'her',
    'us', 'them', 'my', 'your', 'his', 'its', 'our', 'their', 'this', 'that',
    'what', 'how', 'please', 'help', 'want', 'need', 'like', 'just', 'about'
  ])

  for (const conv of conversations) {
    const messages = MessageRepo.getRecentByConversation(conv.id, LEARNING_CONVERSATION_MESSAGE_LIMIT)
    const userMessages = messages.filter(m => m.role === 'user')

    for (const msg of userMessages) {
      if (!msg.content || typeof msg.content !== 'string') continue

      // Tokenize: split by whitespace and common punctuation, filter short tokens
      const tokens = msg.content
        .toLowerCase()
        .replace(/[，。！？、；：""''（）【】{}《》…\-—·,.!?;:'"()\[\]<>\/\\@#$%^&*+=~`|]/g, ' ')
        .split(/\s+/)
        .filter(t => t.length >= 2 && !stopWords.has(t))

      // Deduplicate tokens per conversation to avoid over-counting
      const uniqueTokens = new Set(tokens)
      for (const token of uniqueTokens) {
        const entry = keywordFreq.get(token)
        if (entry) {
          if (!entry.convIds.includes(conv.id)) {
            entry.count++
            entry.convIds.push(conv.id)
          }
        } else {
          keywordFreq.set(token, { count: 1, convIds: [conv.id] })
        }
      }
    }
  }

  // Find keywords that appear in at least 2 different conversations
  const frequentTopics = Array.from(keywordFreq.entries())
    .filter(([_, data]) => data.count >= 2)
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 20) // Top 20 topics

  if (frequentTopics.length === 0) return

  // Check if we already have a topic pattern memory
  const existingPatterns = MemoryRepo.search('topic-patterns:summary')
  if (existingPatterns.length > 0) {
    // Delete old topic pattern to replace with updated one
    for (const mem of existingPatterns) {
      MemoryRepo.delete(mem.id)
    }
  }

  const topicSummary = frequentTopics
    .map(([keyword, data]) => `"${keyword}" (出现在 ${data.count} 个对话中)`)
    .join(', ')

  const now = Date.now()
  MemoryRepo.create({
    layer: 'semantic',
    key: 'topic-patterns:summary',
    content: `用户经常讨论的话题关键词: ${topicSummary}`,
    source: 'self-learning',
    relevanceScore: 0.7,
    createdAt: now,
    updatedAt: now
  })

  // Also store individual high-frequency topics as separate memories
  for (const [keyword, data] of frequentTopics.slice(0, 5)) {
    const topicKey = `topic-patterns:freq:${keyword}`
    const existingTopic = MemoryRepo.search(topicKey)
    if (existingTopic.length > 0) {
      // Already tracked
      continue
    }

    MemoryRepo.create({
      layer: 'semantic',
      key: topicKey,
      content: `用户频繁讨论"${keyword}"相关话题，涉及 ${data.count} 个不同对话`,
      source: 'self-learning',
      relevanceScore: 0.6 + Math.min(data.count * 0.05, 0.3),
      createdAt: now,
      updatedAt: now
    })
  }

  logger.info(TAG, `Extracted ${frequentTopics.length} topic patterns`)
}

// ---------------------------------------------------------------------------
// extractToolPatterns
// ---------------------------------------------------------------------------

/**
 * Analyze tool_calls table to discover which tools are used most
 * and what the approval/denial rate looks like.
 * Stores as `layer: 'global'` memories.
 */
function extractToolPatterns(): void {
  const recentCalls = ToolCallRepo.getRecent(200)
  if (recentCalls.length < 3) return

  // Aggregate by tool name
  const toolStats = new Map<string, { total: number; completed: number; failed: number; denied: number }>()

  for (const call of recentCalls) {
    const name = call.toolName
    const stats = toolStats.get(name) || { total: 0, completed: 0, failed: 0, denied: 0 }
    stats.total++

    if (call.status === 'completed') {
      stats.completed++
    } else if (call.status === 'failed') {
      stats.failed++
    } else if (call.status === 'denied') {
      stats.denied++
    }

    toolStats.set(name, stats)
  }

  // Remove old tool pattern memories
  const oldPatterns = MemoryRepo.search('tool-patterns:')
  for (const mem of oldPatterns) {
    if (mem.key.startsWith('tool-patterns:')) {
      MemoryRepo.delete(mem.id)
    }
  }

  const now = Date.now()

  // Store overall tool usage summary
  const sortedTools = Array.from(toolStats.entries())
    .sort((a, b) => b[1].total - a[1].total)

  if (sortedTools.length > 0) {
    const usageSummary = sortedTools
      .slice(0, 10)
      .map(([name, stats]) => `${name}: ${stats.total}次 (成功${stats.completed}, 失败${stats.failed}, 拒绝${stats.denied})`)
      .join('; ')

    MemoryRepo.create({
      layer: 'global',
      key: 'tool-patterns:usage-summary',
      content: `工具使用统计: ${usageSummary}`,
      source: 'self-learning',
      relevanceScore: 0.6,
      createdAt: now,
      updatedAt: now
    })
  }

  // Store patterns for tools with high denial rates
  for (const [name, stats] of sortedTools) {
    if (stats.total < 2) continue

    const denialRate = stats.denied / stats.total
    if (denialRate > 0.3) {
      MemoryRepo.create({
        layer: 'global',
        key: `tool-patterns:high-denial:${name}`,
        content: `工具"${name}"的拒绝率较高 (${Math.round(denialRate * 100)}%)，用户可能对该工具持谨慎态度`,
        source: 'self-learning',
        relevanceScore: 0.75,
        createdAt: now,
        updatedAt: now
      })
    }

    // Store most-used tools
    if (stats.total >= 5) {
      MemoryRepo.create({
        layer: 'global',
        key: `tool-patterns:frequent:${name}`,
        content: `工具"${name}"被频繁使用 (共${stats.total}次)，是用户常用的工具`,
        source: 'self-learning',
        relevanceScore: 0.65,
        createdAt: now,
        updatedAt: now
      })
    }
  }

  logger.info(TAG, `Extracted tool patterns from ${recentCalls.length} recent calls across ${toolStats.size} tools`)
}

// ---------------------------------------------------------------------------
// extractInsights (enhanced - replaces old simple version)
// ---------------------------------------------------------------------------

/**
 * Full extraction pipeline: preferences + topic patterns + tool patterns + conversation summaries.
 */
async function extractInsights(): Promise<void> {
  if (isRunning) {
    logger.info(TAG, 'Learning already in progress, skipping')
    return
  }

  isRunning = true
  try {
    logger.info(TAG, 'Starting self-learning extraction...')

    const conversations = ConversationRepo.list()
    const recent = conversations.slice(0, 20) // Analyze last 20 conversations

    // 1. Extract preferences from each conversation
    for (const conv of recent) {
      const messages = MessageRepo.getRecentByConversation(conv.id, LEARNING_CONVERSATION_MESSAGE_LIMIT)
      if (messages.length < 4) continue

      // Extract preferences from user messages
      extractPreferences(messages, conv.id)

      // Create conversation summary if not already present
      const existingMemories = MemoryRepo.search(`conv:${conv.id}`)
      if (existingMemories.length > 0) continue

      const userMessages = messages.filter(m => m.role === 'user')
      const assistantMessages = messages.filter(m => m.role === 'assistant')
      if (userMessages.length === 0 || assistantMessages.length === 0) continue

      const topic = conv.title || userMessages[0].content.slice(0, 50)
      const now = Date.now()

      MemoryRepo.create({
        layer: 'semantic',
        key: `conv:${conv.id}`,
        content: `用户讨论了关于"${topic}"的话题，共 ${messages.length} 条消息。`,
        source: 'self-learning',
        conversationId: conv.id,
        relevanceScore: 0.5,
        createdAt: now,
        updatedAt: now
      })
    }

    // 2. Extract cross-conversation topic patterns
    const conversationsForTopics = recent
      .filter(c => c.title)
      .map(c => ({ id: c.id, title: c.title }))
    extractTopicPatterns(conversationsForTopics)

    // 3. Extract tool usage patterns
    extractToolPatterns()

    lastRunTimestamp = Date.now()
    logger.info(TAG, 'Self-learning extraction completed')
  } catch (e) {
    logger.error(TAG, 'Self-learning extraction failed:', e)
  } finally {
    isRunning = false
  }
}

// ---------------------------------------------------------------------------
// runImmediateLearning
// ---------------------------------------------------------------------------

/**
 * Single-conversation immediate learning.
 * Called after a conversation with 5+ messages ends.
 * Extracts preferences and topic from that single conversation and stores insights immediately.
 */
export async function runImmediateLearning(conversationId: string): Promise<void> {
  try {
    const messages = MessageRepo.getRecentByConversation(conversationId, LEARNING_CONVERSATION_MESSAGE_LIMIT)
    if (messages.length < 5) {
      logger.info(TAG, `Skipping immediate learning for ${conversationId}: only ${messages.length} messages`)
      return
    }

    logger.info(TAG, `Running immediate learning for conversation ${conversationId}`)

    // Extract preferences from this conversation
    extractPreferences(messages, conversationId)

    // Create/update conversation summary
    const existingSummaries = MemoryRepo.search(`conv:${conversationId}`)
    if (existingSummaries.length > 0) {
      // Remove old summary to replace
      for (const mem of existingSummaries) {
        if (mem.key === `conv:${conversationId}`) {
          MemoryRepo.delete(mem.id)
        }
      }
    }

    const conv = ConversationRepo.getById(conversationId)
    const userMessages = messages.filter(m => m.role === 'user')

    if (userMessages.length === 0) return

    const topic = conv?.title || userMessages[0].content.slice(0, 50)
    const now = Date.now()

    // Build a richer summary by extracting key phrases from user messages
    const allUserContent = userMessages
      .map(m => m.content)
      .filter((c): c is string => typeof c === 'string')
      .join(' ')
    const keyPhrases = extractKeyPhrases(allUserContent)

    const summaryParts = [`用户讨论了关于"${topic}"的话题，共 ${messages.length} 条消息。`]
    if (keyPhrases.length > 0) {
      summaryParts.push(`涉及关键词: ${keyPhrases.join('、')}`)
    }

    MemoryRepo.create({
      layer: 'semantic',
      key: `conv:${conversationId}`,
      content: summaryParts.join(' '),
      source: 'self-learning',
      conversationId,
      relevanceScore: 0.6,
      createdAt: now,
      updatedAt: now
    })

    logger.info(TAG, `Immediate learning completed for conversation ${conversationId}`)
  } catch (e) {
    logger.error(TAG, `Immediate learning failed for ${conversationId}:`, e)
  }
}

// ---------------------------------------------------------------------------
// extractKeyPhrases (helper)
// ---------------------------------------------------------------------------

/**
 * Simple keyword extraction from a block of text.
 * Returns the top N most frequent meaningful tokens.
 */
function extractKeyPhrases(text: string, maxPhrases: number = 5): string[] {
  const stopWords = new Set([
    '的', '了', '是', '在', '我', '有', '和', '就', '不', '人', '都', '一', '一个',
    '上', '也', '而', '对', '说', '与', '到', '这', '为', '中', '那', '你', '他',
    '她', '它', '们', '会', '着', '能', '好', '很', '要', '把', '被', '让', '吗',
    '吧', '呢', '啊', '哦', '嗯', '呀', '啦', '哈', '么', '什么', '怎么', '这个',
    '那个', '可以', '没有', '如何', '还是', '或者', '但是', '因为', '所以', '如果',
    'the', 'a', 'an', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
    'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could',
    'should', 'may', 'might', 'can', 'shall', 'to', 'of', 'in', 'for',
    'on', 'with', 'at', 'by', 'from', 'as', 'and', 'but', 'or', 'not',
    'i', 'you', 'he', 'she', 'it', 'we', 'they', 'me', 'my', 'your',
    'what', 'how', 'please', 'help', 'want', 'need', 'like', 'just', 'about'
  ])

  const tokens = text
    .toLowerCase()
    .replace(/[，。！？、；：""''（）【】{}《》…\-—·,.!?;:'"()\[\]<>\/\\@#$%^&*+=~`|]/g, ' ')
    .split(/\s+/)
    .filter(t => t.length >= 2 && !stopWords.has(t))

  const freq = new Map<string, number>()
  for (const token of tokens) {
    freq.set(token, (freq.get(token) || 0) + 1)
  }

  return Array.from(freq.entries())
    .filter(([_, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxPhrases)
    .map(([word]) => word)
}

// ---------------------------------------------------------------------------
// Interval helpers
// ---------------------------------------------------------------------------

/**
 * Get the configured learning interval in milliseconds.
 * Reads from config key `selfLearningInterval` which stores hours (4/12/24/48).
 * Defaults to 24 hours.
 */
function getLearningIntervalMs(): number {
  const hours = getConfig('selfLearningInterval') ?? 24
  return hours * 60 * 60 * 1000
}

// ---------------------------------------------------------------------------
// Service lifecycle
// ---------------------------------------------------------------------------

/**
 * Start the self-learning periodic task.
 */
export function startSelfLearning(): void {
  if (learningTimer) return

  const enabled = getConfig('selfLearning')
  if (!enabled) {
    logger.info(TAG, 'Self-learning is disabled')
    return
  }

  const intervalMs = getLearningIntervalMs()
  const intervalHours = intervalMs / (60 * 60 * 1000)
  logger.info(TAG, `Starting self-learning service (interval: ${intervalHours}h)`)

  // Run immediately on start, then periodically
  setTimeout(() => extractInsights(), 10_000) // Wait 10s after startup

  learningTimer = setInterval(() => {
    const stillEnabled = getConfig('selfLearning')
    if (stillEnabled) {
      extractInsights()
    } else {
      stopSelfLearning()
    }
  }, intervalMs)
}

/**
 * Stop the self-learning periodic task.
 */
export function stopSelfLearning(): void {
  if (learningTimer) {
    clearInterval(learningTimer)
    learningTimer = null
    logger.info(TAG, 'Self-learning service stopped')
  }
}

/**
 * Restart the self-learning service (e.g., after interval change).
 */
export function restartSelfLearning(): void {
  stopSelfLearning()
  startSelfLearning()
}

/**
 * Manually trigger a learning run now.
 */
export async function triggerLearningNow(): Promise<void> {
  logger.info(TAG, 'Manual learning trigger requested')
  await extractInsights()
}

/**
 * Get the current learning status.
 */
export function getLearningStatus(): { lastRun: number | null; isRunning: boolean } {
  return {
    lastRun: lastRunTimestamp,
    isRunning
  }
}
