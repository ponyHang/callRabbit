/**
 * Feishu (Lark) Long Connection Bot Client
 *
 * Uses the official Feishu Node SDK `WSClient` + `EventDispatcher`
 * to receive inbound messages and the IM APIs to send text/image/file replies.
 */

import * as Lark from '@larksuiteoapi/node-sdk'
import type { ExternalConversationContentItem, Integration, IntegrationMessagePayload } from '../../../shared/types'
import { logger } from '../../../shared/utils/logger'
import { sendFeishuBotMessage } from '../integration/integration-message.service'

const TAG = 'FeishuBot'
const INBOUND_MESSAGE_DEDUP_TTL_MS = 10 * 60 * 1000

export type BotStatus = 'stopped' | 'connecting' | 'running' | 'error'

export interface FeishuBotConfig {
  appId: string
  appSecret: string
}

interface NormalizedFeishuInbound {
  messageId?: string
  eventId?: string
  chatId: string
  threadId?: string
  userId: string
  senderName?: string
  senderType?: string
  contents: ExternalConversationContentItem[]
  raw: unknown
}

interface FeishuInboundNormalizationResult {
  normalized: NormalizedFeishuInbound | null
  reason?: string
}

type MessageHandler = (userId: string, content: string) => Promise<string>
type RawMessageHandler = (payload: NormalizedFeishuInbound) => Promise<void> | void

export class FeishuBotClient {
  private status: BotStatus = 'stopped'
  private lastHeartbeat = 0
  private reconnectTimer: NodeJS.Timeout | null = null
  private heartbeatTimer: NodeJS.Timeout | null = null
  private stopped = false
  private client: any = null
  private wsClient: any = null
  private config: FeishuBotConfig | null = null
  private readonly onMessage: MessageHandler
  private rawMessageHandler: RawMessageHandler | null = null
  private readonly processedInboundMessages = new Map<string, number>()

  constructor(onMessage: MessageHandler = async () => '消息已收到。') {
    this.onMessage = onMessage
  }

  getStatus(): BotStatus { return this.status }
  getLastHeartbeat(): number { return this.lastHeartbeat }

  setMessageHandler(handler: RawMessageHandler): void {
    this.rawMessageHandler = handler
  }

  async start(config: FeishuBotConfig): Promise<void> {
    this.stopped = false
    this.config = config
    await this.connect(config)
  }

  stop(): void {
    this.stopped = true
    this.clearTimers()
    try {
      this.wsClient?.close?.({ force: true })
    } catch (error) {
      logger.warn(TAG, 'Failed to close Feishu WS client cleanly:', error)
    }
    this.wsClient = null
    this.client = null
    this.processedInboundMessages.clear()
    this.status = 'stopped'
    logger.info(TAG, 'Bot stopped')
  }

  async sendText(chatId: string, text: string): Promise<void> {
    await this.sendMessage(chatId, { type: 'text', content: text })
  }

  async sendMessage(chatId: string, payload: string | IntegrationMessagePayload): Promise<void> {
    if (!this.config) throw new Error('Feishu bot config is unavailable')

    const integration: Integration = {
      id: 'feishu-runtime',
      type: 'feishu',
      name: 'Feishu Runtime',
      webhookUrl: this.config.appId,
      secret: this.config.appSecret,
      isActive: true,
      createdAt: Date.now(),
      updatedAt: Date.now()
    }

    const normalized = typeof payload === 'string'
      ? ({ type: 'text', content: payload, targetId: chatId, targetType: 'chat_id' } as IntegrationMessagePayload)
      : { ...payload, targetId: payload.targetId || chatId, targetType: payload.targetType || 'chat_id' }

    const result = await sendFeishuBotMessage(integration, normalized, this.client)
    if (!result.success) {
      throw new Error(result.message)
    }
  }

  private cleanupProcessedInboundMessages(now = Date.now()): void {
    for (const [key, timestamp] of this.processedInboundMessages.entries()) {
      if (now - timestamp > INBOUND_MESSAGE_DEDUP_TTL_MS) {
        this.processedInboundMessages.delete(key)
      }
    }
  }

  private rememberInboundMessage(key?: string): boolean {
    if (!key) return true
    const now = Date.now()
    this.cleanupProcessedInboundMessages(now)
    const existing = this.processedInboundMessages.get(key)
    if (existing && now - existing <= INBOUND_MESSAGE_DEDUP_TTL_MS) {
      return false
    }
    this.processedInboundMessages.set(key, now)
    return true
  }

  private clearTimers(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer)
      this.heartbeatTimer = null
    }
  }

  private scheduleReconnect(config: FeishuBotConfig, delayMs = 8_000): void {
    if (this.stopped) return
    this.clearTimers()
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      void this.connect(config)
    }, delayMs)
  }

  private async connect(config: FeishuBotConfig): Promise<void> {
    if (this.stopped) return

    this.status = 'connecting'
    this.clearTimers()

    try {
      logger.info(TAG, 'Starting Feishu WSClient via official SDK')

      const baseConfig = {
        appId: config.appId,
        appSecret: config.appSecret,
        appType: Lark.AppType.SelfBuild
      }

      this.client = new Lark.Client(baseConfig)
      this.wsClient = new Lark.WSClient({
        ...baseConfig,
        loggerLevel: Lark.LoggerLevel.info,
        autoReconnect: true
      })

      const dispatcher = new Lark.EventDispatcher({
        loggerLevel: Lark.LoggerLevel.info
      }).register({
        'im.message.receive_v1': (payload: any) => {
          this.lastHeartbeat = Date.now()
          void this.handleIncomingMessage(payload).catch(error => {
            logger.error(TAG, 'Unhandled Feishu inbound processing error:', error)
          })
        }
      })

      await this.wsClient.start({ eventDispatcher: dispatcher })

      this.status = 'running'
      this.lastHeartbeat = Date.now()
      this.heartbeatTimer = setInterval(() => {
        if (this.status === 'running') {
          this.lastHeartbeat = Date.now()
        }
      }, 20_000)

      logger.info(TAG, 'Feishu WSClient started successfully')
    } catch (error: any) {
      this.status = 'error'
      logger.error(TAG, 'Failed to start Feishu WSClient:', error?.message || error)
      this.scheduleReconnect(config)
    }
  }

  private async handleIncomingMessage(payload: any): Promise<void> {
    const { normalized, reason } = normalizeFeishuInbound(payload)
    if (!normalized) {
      logger.debug(TAG, 'Ignoring inbound Feishu event:', reason || 'unrecognized payload')
      return
    }

    const dedupKey = normalized.messageId || normalized.eventId
    if (!this.rememberInboundMessage(dedupKey)) {
      logger.info(TAG, 'Ignoring duplicate Feishu inbound message', {
        messageId: normalized.messageId,
        eventId: normalized.eventId,
        chatId: normalized.chatId
      })
      return
    }

    const content = buildInboundText(normalized.contents)
    logger.info(TAG, 'Inbound Feishu message received', {
      messageId: normalized.messageId,
      eventId: normalized.eventId,
      chatId: normalized.chatId,
      threadId: normalized.threadId,
      userId: normalized.userId,
      senderType: normalized.senderType,
      senderName: normalized.senderName,
      preview: content.slice(0, 160)
    })

    try {
      if (this.rawMessageHandler) {
        await this.rawMessageHandler(normalized)
        return
      }

      if (!content) return

      const reply = (await this.onMessage(normalized.userId, content)).trim() || '我收到了消息，但这次没有生成有效回复。'
      await this.sendText(normalized.chatId, reply)
    } catch (error) {
      logger.error(TAG, 'Failed to process inbound Feishu message:', error)
      try {
        await this.sendText(normalized.chatId, '消息已收到，但本次处理失败，请稍后重试。')
      } catch (sendError) {
        logger.error(TAG, 'Failed to send Feishu fallback reply:', sendError)
      }
    }
  }
}

function normalizeFeishuInbound(payload: any): FeishuInboundNormalizationResult {
  const event = payload?.event ?? payload?.data?.event ?? payload?.body?.event ?? payload
  const message = payload?.message ?? event?.message ?? event?.body?.message
  if (!message) return { normalized: null, reason: 'missing message body' }

  const sender = payload?.sender ?? event?.sender ?? event?.body?.sender ?? message?.sender
  const senderType = String(sender?.sender_type ?? message?.sender?.sender_type ?? '').trim().toLowerCase()
  if (senderType === 'app' || senderType === 'bot') {
    return { normalized: null, reason: `ignore self message (${senderType})` }
  }

  const chatId = firstNonEmptyString(
    message?.chat_id,
    message?.chatId,
    message?.open_chat_id,
    event?.chat_id,
    payload?.chat_id
  )
  if (!chatId) return { normalized: null, reason: 'missing chat_id' }

  const userId = firstNonEmptyString(
    sender?.sender_id?.open_id,
    sender?.sender_id?.user_id,
    sender?.sender_id?.union_id,
    message?.sender?.sender_id?.open_id,
    message?.sender?.sender_id?.user_id,
    message?.sender?.sender_id?.union_id,
    event?.operator_id?.open_id,
    event?.operator_id?.user_id
  )
  if (!userId) return { normalized: null, reason: 'missing sender id' }

  const messageType = String(message?.message_type || message?.msg_type || message?.type || '').trim().toLowerCase()
  const parsedContent = parseMessageContent(message?.content ?? message?.body?.content ?? message?.text)
  const contents = normalizeContentsByType(messageType, parsedContent)
  if (contents.length === 0) {
    return { normalized: null, reason: `unsupported or empty content (${messageType || 'unknown'})` }
  }

  return {
    normalized: {
      messageId: firstNonEmptyString(message?.message_id, message?.messageId),
      eventId: firstNonEmptyString(event?.event_id, payload?.event_id, payload?.header?.event_id),
      chatId,
      threadId: firstNonEmptyString(message?.thread_id, message?.threadId, message?.root_id, message?.parent_id),
      userId,
      senderName: firstNonEmptyString(sender?.name, sender?.sender_name, message?.sender?.name, message?.sender?.sender_name),
      senderType: senderType || undefined,
      contents,
      raw: payload
    }
  }
}

function parseMessageContent(content: unknown): Record<string, any> {
  if (content && typeof content === 'object') return content as Record<string, any>
  if (typeof content !== 'string') return {}
  try {
    const parsed = JSON.parse(content)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return { text: content }
  }
}

function normalizeContentsByType(messageType: string, content: Record<string, any>): ExternalConversationContentItem[] {
  if (messageType === 'text') {
    const text = sanitizeInboundText(String(content.text || content.content || ''))
    return text ? [{ type: 'text', text }] : []
  }

  if (messageType === 'image') {
    return [{
      type: 'image',
      fileName: content.file_name,
      key: content.image_key
    }]
  }

  if (messageType === 'file') {
    return [{
      type: 'file',
      fileName: content.file_name,
      key: content.file_key,
      mimeType: content.file_type
    }]
  }

  if (messageType === 'post' || messageType === 'interactive' || messageType === 'share_chat') {
    const text = sanitizeInboundText(extractStructuredText(content))
    return text ? [{ type: 'text', text }] : [{ type: 'text', text: `[飞书消息类型: ${messageType}]` }]
  }

  const text = sanitizeInboundText(extractStructuredText(content))
  if (text) {
    return [{ type: 'text', text }]
  }

  const fallback = messageType ? `[飞书消息类型: ${messageType}]` : ''
  return fallback ? [{ type: 'text', text: fallback }] : []
}

function buildInboundText(contents: ExternalConversationContentItem[]): string {
  return contents
    .map(item => {
      if (item.type === 'text') return item.text || ''
      if (item.type === 'image') return `[用户发送了图片${item.key ? `：${item.key}` : ''}]`
      return `[用户发送了文件${item.fileName ? `：${item.fileName}` : ''}]`
    })
    .filter(Boolean)
    .join('\n')
    .trim()
}

function sanitizeInboundText(text: string): string {
  return text
    .replace(/<at[^>]*>.*?<\/at>/gi, ' ')
    .replace(/@[^\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}
function firstNonEmptyString(...values: unknown[]): string {
  for (const value of values) {
    const normalized = String(value || '').trim()
    if (normalized) return normalized
  }
  return ''
}

function extractStructuredText(content: Record<string, any>): string {
  const segments: string[] = []

  const visit = (value: unknown): void => {
    if (typeof value === 'string') {
      const trimmed = value.trim()
      if (trimmed) segments.push(trimmed)
      return
    }
    if (Array.isArray(value)) {
      for (const item of value) visit(item)
      return
    }
    if (!value || typeof value !== 'object') return

    const record = value as Record<string, any>
    if (typeof record.text === 'string' && record.text.trim()) {
      segments.push(record.text.trim())
    }
    if (typeof record.tag === 'string' && record.tag === 'at' && typeof record.user_name === 'string') {
      segments.push(`@${record.user_name}`)
    }

    for (const nested of Object.values(record)) {
      if (nested !== record.text && nested !== record.tag && nested !== record.user_name) {
        visit(nested)
      }
    }
  }

  visit(content)
  return segments.join(' ').trim()
}

