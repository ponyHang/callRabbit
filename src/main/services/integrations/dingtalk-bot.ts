/**
 * DingTalk Stream Bot Client
 *
 * Uses the DingTalk Stream SDK protocol (WebSocket long-connection) to receive
 * incoming bot messages and reply via sessionWebhook.
 *
 * Configuration fields (stored in Integration row):
 *   webhookUrl → App ClientId  (在集成配置中"Webhook URL"栏填写 AppKey)
 *   secret     → App Secret    (在集成配置中"签名密钥"栏填写 AppSecret)
 *
 * Protocol reference:
 *   https://open.dingtalk.com/document/orgapp/stream
 *   https://open.dingtalk.com/document/orgapp/receive-message
 */

import { EventEmitter } from 'events'
import WebSocket from 'ws'
import { logger } from '../../../shared/utils/logger'
import type { IntegrationMessagePayload } from '../../../shared/types'
import { buildDingTalkWebhookPayload } from '../integration/dingtalk'

const TAG = 'DingTalkBot'
const HEARTBEAT_TIMEOUT_MS = 180_000
const HEARTBEAT_CHECK_INTERVAL_MS = 15_000

export type BotStatus = 'stopped' | 'connecting' | 'running' | 'error'

export interface DingTalkBotConfig {
  /** DingTalk App ClientId (即 AppKey) */
  clientId: string
  /** DingTalk App ClientSecret (即 AppSecret) */
  clientSecret: string
}

type DingTalkClientConfigLike = DingTalkBotConfig | {
  clientId?: string
  clientSecret?: string
  appKey?: string
  appSecret?: string
}

/** Callback invoked with the user message; should return the AI reply string */
type MessageHandler = (userId: string, content: string) => Promise<string>
type RawMessageHandler = (payload: unknown) => Promise<void> | void

/** DingTalk Stream frame received over WebSocket */
interface StreamFrame {
  specVersion?: string
  type: string          // 'SYSTEM' | 'CALLBACK' | 'PING' etc.
  headers: {
    msgId: string
    connectionId?: string
    contentType?: string
    time?: string
    topic?: string
    [k: string]: string | undefined
  }
  data?: string         // JSON-encoded payload for CALLBACK frames
}

/** Payload inside a bot-message CALLBACK frame */
interface BotMessagePayload {
  msgId?: string
  msgtype?: string
  text?: { content?: string }
  content?: string
  msgContent?: string
  message?: string
  senderId?: string
  senderNick?: string
  senderStaffId?: string
  conversationId?: string
  conversationType?: string
  /** One-time webhook for replying to this message */
  sessionWebhook?: string
  robotCode?: string
  isAdmin?: boolean
  atUsers?: Array<{ staffId: string }>
}

export class DingTalkBotClient extends EventEmitter {
  private ws: WebSocket | null = null
  private status: BotStatus = 'stopped'
  private lastHeartbeat = 0
  private reconnectTimer: NodeJS.Timeout | null = null
  private heartbeatTimer: NodeJS.Timeout | null = null
  private stopped = false
  private config: DingTalkBotConfig | null = null
  private replyHandler: MessageHandler = async () => '消息已收到。'
  private rawMessageHandler: RawMessageHandler | null = null

  constructor(configOrHandler?: DingTalkClientConfigLike | MessageHandler) {
    super()
    if (typeof configOrHandler === 'function') {
      this.replyHandler = configOrHandler
      return
    }

    if (configOrHandler) {
      this.config = this.normalizeConfig(configOrHandler)
    }
  }

  getStatus(): BotStatus { return this.status }
  getLastHeartbeat(): number { return this.lastHeartbeat }

  setMessageHandler(handler: RawMessageHandler): void {
    this.rawMessageHandler = handler
  }

  async sendToSessionWebhook(sessionWebhook: string, payload: string | IntegrationMessagePayload): Promise<void> {
    const replyRes = await fetch(sessionWebhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildDingTalkWebhookPayload(payload)),
      signal: AbortSignal.timeout(10_000)
    })

    if (!replyRes.ok) {
      throw new Error(`Reply HTTP error: ${replyRes.status}`)
    }
  }

  async sendText(target: string, text: string): Promise<void> {
    if (/^https?:\/\//i.test(target)) {
      await this.sendToSessionWebhook(target, text)
      return
    }
    throw new Error('Unsupported DingTalk reply target')
  }

  async sendMessage(target: string, payload: string | IntegrationMessagePayload): Promise<void> {
    if (/^https?:\/\//i.test(target)) {
      await this.sendToSessionWebhook(target, payload)
      return
    }
    if (typeof payload === 'string') {
      await this.sendText(target, payload)
      return
    }
    throw new Error('Unsupported DingTalk reply target')
  }

  /** Start the bot, establishing a WebSocket long-connection to DingTalk gateway. */
  async start(config?: DingTalkClientConfigLike): Promise<void> {
    this.stopped = false
    if (config) {
      this.config = this.normalizeConfig(config)
    }
    if (!this.config) {
      throw new Error('Missing DingTalk bot config')
    }
    await this.connect()
  }

  /** Gracefully stop the bot and cancel reconnection timers. */
  stop(): void {
    this.stopped = true
    this._clearTimers()
    this.ws?.close()
    this.ws = null
    this.status = 'stopped'
    logger.info(TAG, 'Bot stopped')
  }

  // -------------------------------------------------------------------------
  // Private helpers
  // -------------------------------------------------------------------------

  private _clearTimers(): void {
    if (this.reconnectTimer) { clearTimeout(this.reconnectTimer); this.reconnectTimer = null }
    if (this.heartbeatTimer) { clearInterval(this.heartbeatTimer); this.heartbeatTimer = null }
  }

  private _scheduleReconnect(delayMs = 5000): void {
    if (this.stopped || !this.config) return
    const cfg = this.config
    this.reconnectTimer = setTimeout(() => this.connect(cfg), delayMs)
  }

  private normalizeConfig(config: DingTalkClientConfigLike): DingTalkBotConfig {
    const rawConfig = config as {
      clientId?: string
      clientSecret?: string
      appKey?: string
      appSecret?: string
    }
    const clientId = String(rawConfig.clientId ?? rawConfig.appKey ?? '').trim()
    const clientSecret = String(rawConfig.clientSecret ?? rawConfig.appSecret ?? '').trim()
    if (!clientId || !clientSecret) {
      throw new Error('Missing DingTalk clientId/clientSecret')
    }
    return { clientId, clientSecret }
  }

  /**
   * Step 1 — Exchange AppKey + AppSecret for a short-lived access token.
   */
  private async getAccessToken(clientId: string, clientSecret: string): Promise<string> {
    const res = await fetch('https://api.dingtalk.com/v1.0/oauth2/accessToken', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ appKey: clientId, appSecret: clientSecret }),
      signal: AbortSignal.timeout(10_000)
    })
    if (!res.ok) throw new Error(`HTTP ${res.status} from token endpoint`)

    const data = await res.json() as { accessToken?: string; errCode?: string; errMsg?: string }
    if (!data.accessToken) {
      throw new Error(`Token error [${data.errCode}]: ${data.errMsg ?? 'no accessToken returned'}`)
    }
    return data.accessToken
  }

  /**
   * Step 2 — Open a Stream gateway connection, get WebSocket endpoint + ticket.
   *
   * NOTE: clientId and clientSecret MUST be passed here (the gateway validates them
   *       even though the access token is also supplied in the header).
   */
  private async openGateway(
    accessToken: string,
    clientId: string,
    clientSecret: string
  ): Promise<{ endpoint: string; ticket: string }> {
    const res = await fetch('https://api.dingtalk.com/v1.0/gateway/connections/open', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-acs-dingtalk-access-token': accessToken
      },
      body: JSON.stringify({
        clientId,          // ← must be AppKey, NOT empty
        clientSecret,      // ← must be AppSecret, NOT empty
        subscriptions: [
          { type: 'EVENT', topic: '*' },
          { type: 'CALLBACK', topic: '/v1.0/im/bot/messages/get' }
        ],
        ua: 'GoRabbit/1.0',
        localIp: '127.0.0.1'
      }),
      signal: AbortSignal.timeout(10_000)
    })
    if (!res.ok) throw new Error(`HTTP ${res.status} from gateway/connections/open`)

    const data = await res.json() as {
      endpoint?: string
      ticket?: string
      message?: string
      errCode?: string
    }
    if (!data.endpoint || !data.ticket) {
      throw new Error(`Gateway error [${data.errCode}]: ${data.message ?? 'missing endpoint/ticket'}`)
    }
    return { endpoint: data.endpoint, ticket: data.ticket }
  }

  /**
   * Connect (or reconnect) to the DingTalk Stream gateway WebSocket.
   */
  private async connect(cfg: DingTalkBotConfig = this.config!): Promise<void> {
    if (this.stopped) return
    this.status = 'connecting'
    this._clearTimers()

    try {
      logger.info(TAG, 'Fetching access token for clientId:', cfg.clientId)
      const token = await this.getAccessToken(cfg.clientId, cfg.clientSecret)

      logger.info(TAG, 'Opening gateway connection...')
      const { endpoint, ticket } = await this.openGateway(token, cfg.clientId, cfg.clientSecret)

      const wsUrl = `${endpoint}?ticket=${encodeURIComponent(ticket)}`
      logger.info(TAG, 'Connecting to WebSocket:', endpoint)

      const ws = new WebSocket(wsUrl)
      this.ws = ws

      ws.on('open', () => {
        this.status = 'running'
        this.lastHeartbeat = Date.now()
        logger.info(TAG, 'WebSocket connected successfully')
        this.emit('open')

        // Watchdog: if no heartbeat for a long period, force reconnect
        this.heartbeatTimer = setInterval(() => {
          const idleMs = Date.now() - this.lastHeartbeat
          if (idleMs > HEARTBEAT_TIMEOUT_MS) {
            logger.warn(TAG, `Heartbeat timeout (${Math.round(idleMs / 1000)}s) — reconnecting`)
            ws.terminate()
          }
        }, HEARTBEAT_CHECK_INTERVAL_MS)
      })

      ws.on('message', async (raw: Buffer) => {
        this.lastHeartbeat = Date.now()
        try {
          await this._handleFrame(ws, raw.toString())
        } catch (e) {
          logger.warn(TAG, 'Frame handling error:', e)
        }
      })

      ws.on('error', (err) => {
        logger.error(TAG, 'WebSocket error:', err.message)
        this.status = 'error'
        this.emit('error', err)
      })

      ws.on('close', (code, reason) => {
        this._clearTimers()
        this.ws = null
        if (this.stopped) {
          this.status = 'stopped'
          return
        }
        this.status = 'error'
        logger.info(TAG, `WebSocket closed [${code}] ${reason} — reconnecting in 5s`)
        this.emit('close', code, reason)
        this._scheduleReconnect(5_000)
      })
    } catch (e: any) {
      this.status = 'error'
      logger.error(TAG, 'Connection failed:', e.message)
      this.emit('error', e)
      this._scheduleReconnect(10_000)
    }
  }

  /**
   * Handle a single decoded Stream frame.
   */
  private async _handleFrame(ws: WebSocket, raw: string): Promise<void> {
    let frame: StreamFrame
    try {
      frame = JSON.parse(raw)
    } catch {
      logger.warn(TAG, 'Non-JSON frame received:', raw.slice(0, 100))
      return
    }

    const { type, headers } = frame

    // ── SYSTEM / PING keep-alive ──────────────────────────────────────────
    if (type === 'PING' || type === 'SYSTEM') {
      ws.send(JSON.stringify({ type: 'PONG', headers }))
      return
    }

    // ── Bot message CALLBACK ──────────────────────────────────────────────
    if (type === 'CALLBACK') {
      // Always ACK first to satisfy the 3-second window
      ws.send(JSON.stringify({ code: 200, headers, message: 'OK', data: '' }))

      if (!frame.data) return

      let payload: BotMessagePayload
      try {
        payload = JSON.parse(frame.data)
      } catch {
        logger.warn(TAG, 'Cannot parse CALLBACK data:', frame.data?.slice(0, 200))
        return
      }

      const userId = payload.senderStaffId ?? payload.senderId ?? 'unknown'
      const content = String(
        payload.text?.content
        || payload.content
        || payload.msgContent
        || payload.message
        || ''
      ).trim()
      const sessionWebhook = payload.sessionWebhook ?? ''

      logger.info(TAG, `Received message from ${userId}: "${content.slice(0, 80)}"`)

      if (!content) {
        logger.info(TAG, 'Skipping: no content')
        return
      }

      if (this.rawMessageHandler) {
        await this.rawMessageHandler(payload)
        this.emit('message', payload)
        return
      }

      if (!sessionWebhook) {
        logger.info(TAG, 'Skipping direct reply: no sessionWebhook available')
        return
      }

      let reply: string
      try {
        reply = await this.replyHandler(userId, content)
      } catch (e: any) {
        reply = `（处理消息时出错: ${e.message}）`
        logger.error(TAG, 'onMessage handler error:', e)
      }

      // Reply via the per-message sessionWebhook
      try {
        await this.sendToSessionWebhook(sessionWebhook, reply)
      } catch (e: any) {
        logger.error(TAG, 'Reply request failed:', e.message)
      }
      return
    }

    logger.info(TAG, `Unhandled frame type: ${type}`)
  }
}
