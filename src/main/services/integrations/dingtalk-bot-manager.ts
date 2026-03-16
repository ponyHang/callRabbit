import { getConfig } from '../config/store'
import { logger } from '../../../shared/utils/logger'

const TAG = 'DingTalkBotManager'

type BotStatus = 'disabled' | 'unconfigured' | 'connecting' | 'running' | 'stopped' | 'error'

export interface DingTalkBotState {
  status: BotStatus
  message: string
  updatedAt: number
}

interface DingTalkBotConfig {
  enabled: boolean
  appKey: string
  appSecret: string
  robotCode?: string
  enabledForChat: boolean
  atOnly: boolean
}

interface ParsedInboundMessage {
  raw: unknown
  text: string
  conversationId: string
  senderStaffId: string
  senderName?: string
  sessionWebhook?: string
  atBot: boolean
  chatType?: string
}

interface BridgeRequest {
  integrationId?: string
  conversationId: string
  senderStaffId: string
  senderName?: string
  text: string
  raw: unknown
  onProgress?: (message: string) => Promise<void> | void
}

class DingTalkBotManager {
  private state: DingTalkBotState = {
    status: 'stopped',
    message: '未启动',
    updatedAt: Date.now()
  }

  private client: any = null
  private bridgeHandler: ((payload: BridgeRequest) => Promise<any>) | null = null
  private readonly sessionMap = new Map<string, string>()

  getState(): DingTalkBotState {
    return { ...this.state }
  }

  async start(): Promise<DingTalkBotState> {
    const cfg = await this.resolveRuntimeConfig()
    if (!cfg.enabled) return this.setState('disabled', '已关闭')
    if (!cfg.appKey || !cfg.appSecret) return this.setState('unconfigured', '缺少 AppKey / AppSecret')
    if (this.state.status === 'connecting' || this.state.status === 'running') return this.getState()

    this.setState('connecting', '正在连接 DingTalk Stream')
    try {
      this.bridgeHandler = await this.resolveBridgeHandler()
      this.client = await this.createStreamClient(cfg)

      await this.attachMessageHandler(this.client, async (payload: unknown) => {
        await this.handleInbound(payload)
      })
      this.attachLifecycleHandlers(this.client)

      await this.callClientMethod(this.client, ['start', 'connect', 'run'])
      return this.setState('running', '运行中')
    } catch (error: any) {
      logger.error(TAG, 'Failed to start bot:', error)
      this.client = null
      return this.setState('error', error?.message || '启动失败')
    }
  }

  async stop(reason = '手动停止'): Promise<DingTalkBotState> {
    try {
      if (this.client) {
        await this.callClientMethod(this.client, ['stop', 'close', 'disconnect'])
      }
    } catch (error) {
      logger.warn(TAG, 'Failed to stop bot gracefully:', error)
    } finally {
      this.client = null
    }
    return this.setState('stopped', reason)
  }

  async restart(): Promise<DingTalkBotState> {
    await this.stop('准备重启')
    return await this.start()
  }

  async ensureRunning(): Promise<DingTalkBotState> {
    const cfg = await this.resolveRuntimeConfig()
    if (!cfg.enabled) {
      if (this.client) await this.stop('已关闭')
      return this.setState('disabled', '已关闭')
    }
    if (!cfg.appKey || !cfg.appSecret) {
      if (this.client) await this.stop('缺少 AppKey / AppSecret')
      return this.setState('unconfigured', '缺少 AppKey / AppSecret')
    }

    const clientStatus = typeof this.client?.getStatus === 'function'
      ? String(this.client.getStatus())
      : ''
    const lastHeartbeat = typeof this.client?.getLastHeartbeat === 'function'
      ? Number(this.client.getLastHeartbeat())
      : 0
    const heartbeatHealthy = !lastHeartbeat || Date.now() - lastHeartbeat < 90_000

    if (clientStatus === 'running' && heartbeatHealthy) {
      if (this.state.status !== 'running') {
        return this.setState('running', '运行中')
      }
      return this.getState()
    }

    if (this.client && (clientStatus === 'error' || clientStatus === 'stopped' || !heartbeatHealthy)) {
      logger.warn(TAG, 'Detected unhealthy DingTalk runtime, restarting client', {
        stateStatus: this.state.status,
        clientStatus,
        lastHeartbeat
      })
      await this.stop('检测到连接异常，准备自愈')
    }

    if (this.state.status === 'running' || this.state.status === 'connecting') {
      return this.getState()
    }
    return await this.start()
  }

  private setState(status: BotStatus, message: string): DingTalkBotState {
    this.state = {
      status,
      message,
      updatedAt: Date.now()
    }
    logger.info(TAG, `[${status}] ${message}`)
    return this.getState()
  }

  private readConfig(): DingTalkBotConfig {
    const appKey = this.readFirstConfig(['dingtalkAppKey', 'dingtalkBotAppKey', 'dingTalkAppKey'])
    const appSecret = this.readFirstConfig(['dingtalkAppSecret', 'dingtalkBotAppSecret', 'dingTalkAppSecret'])
    const robotCode = this.readFirstConfig(['dingtalkRobotCode', 'dingtalkBotRobotCode', 'dingTalkRobotCode'])
    return {
      enabled: Boolean(
        getConfig('dingtalkBotEnabled' as any) ??
        getConfig('dingtalkEnabled' as any) ??
        getConfig('dingTalkBotEnabled' as any)
      ),
      appKey,
      appSecret,
      robotCode,
      enabledForChat: Boolean(getConfig('dingtalkEnabledForChat' as any) ?? true),
      atOnly: Boolean(getConfig('dingtalkAtOnly' as any) ?? true)
    }
  }

  private async resolveRuntimeConfig(): Promise<DingTalkBotConfig> {
    const local = this.readConfig()
    if (local.appKey && local.appSecret) return local

    const fromIntegration = await this.readConfigFromIntegrationRepo()
    if (!fromIntegration) return local

    return {
      ...local,
      enabled: local.enabled || Boolean(fromIntegration.enabled),
      appKey: local.appKey || fromIntegration.appKey || '',
      appSecret: local.appSecret || fromIntegration.appSecret || '',
      robotCode: local.robotCode || fromIntegration.robotCode || '',
      enabledForChat: local.enabledForChat ?? fromIntegration.enabledForChat ?? true,
      atOnly: local.atOnly ?? fromIntegration.atOnly ?? true
    }
  }

  private async readConfigFromIntegrationRepo(): Promise<Partial<DingTalkBotConfig> | null> {
    const repoModule = await this.dynamicImportLoose('../../database/repositories')
    if (!repoModule) return null

    const repoCandidates = [repoModule.IntegrationRepo, repoModule.IntegrationRepository]
    const repo = repoCandidates.find((r: any) => r && typeof r.list === 'function')
    if (!repo) return null

    try {
      const list = await Promise.resolve(repo.list())
      if (!Array.isArray(list)) return null

      const candidates = list
        .filter((entry: any) => {
          const kind = String(entry?.type || entry?.provider || '').toLowerCase()
          return kind.includes('dingtalk') || kind.includes('ding')
        })
        .sort((left: any, right: any) => {
          const score = (entry: any) => {
            const config = (entry?.config || entry?.settings || entry?.payload || {}) as Record<string, any>
            const appKey = String(config.appKey || config.clientId || entry?.appKey || '').trim()
            const appSecret = String(config.appSecret || config.clientSecret || entry?.appSecret || '').trim()
            return (entry?.isActive ? 10 : 0) + (appKey && appSecret ? 5 : 0)
          }
          return score(right) - score(left) || Number(right?.updatedAt || 0) - Number(left?.updatedAt || 0)
        })

      const item = candidates[0]
      if (!item) return null

      const config = (item.config || item.settings || item.payload || {}) as Record<string, any>
      const appKey = String(config.appKey || config.clientId || item.appKey || '')
      const appSecret = String(config.appSecret || config.clientSecret || item.appSecret || '')
      const robotCode = String(config.robotCode || config.agentId || item.robotCode || '')
      return {
        enabled: Boolean(item.isActive ?? item.enabled ?? true),
        enabledForChat: Boolean(config.enabledForChat ?? true),
        atOnly: Boolean(config.atOnly ?? true),
        appKey: appKey.trim(),
        appSecret: appSecret.trim(),
        robotCode: robotCode.trim()
      }
    } catch (error) {
      logger.warn(TAG, 'Failed to read DingTalk integration config:', error)
      return null
    }
  }

  private readFirstConfig(keys: string[]): string {
    for (const key of keys) {
      const value = getConfig(key as any)
      if (typeof value === 'string' && value.trim()) return value.trim()
    }
    return ''
  }

  private async handleInbound(payload: unknown): Promise<void> {
    const parsed = this.parseInbound(payload)
    if (!parsed) return

    const cfg = await this.resolveRuntimeConfig()
    if (cfg.atOnly && parsed.chatType === 'group' && !parsed.atBot) return

    const text = parsed.text.trim()
    if (!text) return

    const mapKey = this.buildSessionKey(parsed.conversationId, parsed.senderStaffId)
    const currentConversationId = this.sessionMap.get(mapKey)
    let replyText = ''
    let nextConversationId = currentConversationId

    if (cfg.enabledForChat && this.bridgeHandler) {
      try {
        const response = await this.bridgeHandler({
          integrationId: 'dingtalk-stream',
          conversationId: currentConversationId || parsed.conversationId,
          senderStaffId: parsed.senderStaffId,
          senderName: parsed.senderName,
          text,
          raw: parsed.raw,
          onProgress: async (message: string) => {
            await this.sendReply(parsed, message)
          }
        })
        const normalized = this.normalizeBridgeResponse(response)
        replyText = normalized.replyText
        nextConversationId = normalized.conversationId || nextConversationId
      } catch (error) {
        logger.warn(TAG, 'Bridge handler failed, using fallback reply:', error)
      }
    }

    if (!replyText) {
      replyText = this.buildFallbackReply(text)
    }

    if (nextConversationId) {
      this.sessionMap.set(mapKey, nextConversationId)
    }

    await this.sendReply(parsed, replyText)
  }

  private buildFallbackReply(text: string): string {
    const simple = text.toLowerCase()
    if (simple === '你好' || simple === 'hello' || simple === 'hi') {
      return '我已连接到本地 GoRabbit，可直接处理你的任务。'
    }
    return '消息已收到，本地 GoRabbit 正在处理中。'
  }

  private normalizeBridgeResponse(response: any): { replyText: string; conversationId?: string } {
    if (typeof response === 'string') {
      return { replyText: response }
    }
    if (!response || typeof response !== 'object') {
      return { replyText: '' }
    }
    const replyText = String(response.replyText || response.reply || response.text || '')
    const conversationId =
      typeof response.conversationId === 'string' && response.conversationId
        ? response.conversationId
        : undefined
    return { replyText, conversationId }
  }

  private async sendReply(parsed: ParsedInboundMessage, text: string): Promise<void> {
    if (!text.trim()) return
    if (!this.client) return

    const chunks = this.splitReplyText(text, 1500)

    // 优先通过 sessionWebhook 回复（钉钉 Stream 推荐路径）
    if (parsed.sessionWebhook && chunks.length > 0) {
      let sentAll = true
      for (const chunk of chunks) {
        const sent = await this.tryCallReplyApis(this.client, parsed.sessionWebhook, chunk)
        if (!sent) {
          sentAll = false
          break
        }
      }
      if (sentAll) return
    }

    // 退化路径：尝试 conversationId 回复
    let sentAny = false
    for (const chunk of chunks) {
      const sent = await this.tryCallReplyApis(this.client, parsed.conversationId, chunk)
      if (!sent) break
      sentAny = true
    }
    if (!sentAny) {
      logger.warn(TAG, 'Failed to send DingTalk reply via all available APIs')
    }
  }

  private async tryCallReplyApis(client: any, target: string, text: string): Promise<boolean> {
    const methodCandidates = [
      'sendMessage',
      'sendText',
      'replyText',
      'sendToSessionWebhook',
      'sendToConversation'
    ]
    for (const name of methodCandidates) {
      if (typeof client?.[name] !== 'function') continue
      try {
        await client[name](target, text)
        return true
      } catch (error) {
        logger.warn(TAG, `Reply via ${name} failed:`, error)
      }
    }
    return false
  }

  private splitReplyText(text: string, maxLen: number): string[] {
    const normalized = text.trim()
    if (!normalized) return []
    if (normalized.length <= maxLen) return [normalized]

    const chunks: string[] = []
    let cursor = 0
    while (cursor < normalized.length) {
      const rest = normalized.length - cursor
      if (rest <= maxLen) {
        chunks.push(normalized.slice(cursor))
        break
      }
      const slice = normalized.slice(cursor, cursor + maxLen)
      const breakAt = Math.max(slice.lastIndexOf('\n'), slice.lastIndexOf('。'), slice.lastIndexOf('，'))
      const end = breakAt > maxLen * 0.35 ? cursor + breakAt + 1 : cursor + maxLen
      chunks.push(normalized.slice(cursor, end))
      cursor = end
    }
    return chunks
  }

  private parseInbound(payload: unknown): ParsedInboundMessage | null {
    const p = (payload || {}) as Record<string, any>
    const data = (p.data || p.payload || p.message || p) as Record<string, any>
    const text =
      String(
        data.text?.content ||
        data.content ||
        data.message ||
        data.msg ||
        data.msgContent ||
        ''
      ).trim()
    if (!text) return null

    const conversationId = String(
      data.conversationId ||
      data.openConversationId ||
      data.chatId ||
      ''
    ).trim()
    const senderStaffId = String(
      data.senderStaffId ||
      data.senderId ||
      data.staffId ||
      ''
    ).trim()

    if (!conversationId || !senderStaffId) return null

    const atBot = Boolean(
      data.atBot ||
      data.isAtBot ||
      data.atMe ||
      (Array.isArray(data.atUsers) && data.atUsers.length > 0)
    )

    const chatTypeRaw = String(data.chatType || data.conversationType || '').toLowerCase()
    const chatType = chatTypeRaw.includes('group') || chatTypeRaw === '2' ? 'group' : 'single'

    return {
      raw: payload,
      text,
      conversationId,
      senderStaffId,
      senderName: typeof data.senderNick === 'string' ? data.senderNick : data.senderName,
      sessionWebhook: typeof data.sessionWebhook === 'string' ? data.sessionWebhook : undefined,
      atBot,
      chatType
    }
  }

  private buildSessionKey(conversationId: string, senderStaffId: string): string {
    return `${conversationId}::${senderStaffId}`
  }

  private async createStreamClient(cfg: DingTalkBotConfig): Promise<any> {
    const module = await this.loadDingTalkModule()

    // 工厂函数优先
    const factoryNames = ['createDingTalkStreamBot', 'createDingTalkBot', 'createBotClient']
    for (const name of factoryNames) {
      if (typeof module?.[name] === 'function') {
        return await module[name]({
          appKey: cfg.appKey,
          appSecret: cfg.appSecret,
          robotCode: cfg.robotCode
        })
      }
    }

    // 类构造兜底
    const ctorNames = ['DingTalkStreamBot', 'DingTalkBot', 'DingTalkBotClient']
    for (const name of ctorNames) {
      if (typeof module?.[name] === 'function') {
        return new module[name]({
          appKey: cfg.appKey,
          appSecret: cfg.appSecret,
          robotCode: cfg.robotCode
        })
      }
    }

    // 默认导出兜底
    if (typeof module?.default === 'function') {
      return new module.default({
        appKey: cfg.appKey,
        appSecret: cfg.appSecret,
        robotCode: cfg.robotCode
      })
    }

    throw new Error('未找到可用的 DingTalk Stream 客户端导出')
  }

  private async attachMessageHandler(
    client: any,
    handler: (payload: unknown) => Promise<void>
  ): Promise<void> {
    if (!client) throw new Error('DingTalk client 未初始化')

    if (typeof client.onMessage === 'function') {
      client.onMessage(handler)
      return
    }

    if (typeof client.setMessageHandler === 'function') {
      client.setMessageHandler(handler)
      return
    }

    if (typeof client.on === 'function') {
      client.on('message', handler)
      return
    }

    // 最后兜底：有些实现直接暴露字段
    client.messageHandler = handler
  }

  private attachLifecycleHandlers(client: any): void {
    if (typeof client?.on !== 'function') return
    try {
      client.on('error', (error: any) => {
        this.setState('error', error?.message || '连接异常')
      })
      client.on('close', () => {
        this.setState('stopped', '连接已关闭')
      })
      client.on('open', () => {
        this.setState('running', '运行中')
      })
    } catch (error) {
      logger.warn(TAG, 'Failed to attach lifecycle handlers:', error)
    }
  }

  private async resolveBridgeHandler(): Promise<((payload: BridgeRequest) => Promise<any>) | null> {
    const bridgeModule = await this.loadBridgeModule()
    if (!bridgeModule) return null

    const candidateNames = [
      'handleDingTalkIncomingMessage',
      'processDingTalkIncomingMessage',
      'routeDingTalkMessageToChat',
      'bridgeDingTalkMessageToChat'
    ]
    for (const name of candidateNames) {
      if (typeof bridgeModule[name] === 'function') {
        return bridgeModule[name] as (payload: BridgeRequest) => Promise<any>
      }
    }
    return null
  }

  private async loadDingTalkModule(): Promise<any> {
    const candidates = [
      './dingtalk-bot',
      '../integration/dingtalk-bot',
      '../integrations/dingtalk-bot'
    ]
    for (const path of candidates) {
      const mod = await this.dynamicImportLoose(path)
      if (mod) return mod
    }
    throw new Error('未找到 dingtalk-bot 模块')
  }

  private async loadBridgeModule(): Promise<any | null> {
    const candidates = [
      '../chat/dingtalk-chat-bridge-adapter',
      '../chat/dingtalk-chat-bridge',
      '../../services/chat/dingtalk-chat-bridge'
    ]
    for (const path of candidates) {
      const mod = await this.dynamicImportLoose(path)
      if (mod) return mod
    }
    return null
  }

  private async dynamicImportLoose(path: string): Promise<any | null> {
    try {
      const importer = Function('p', 'return import(p)') as (p: string) => Promise<any>
      return await importer(path)
    } catch {
      return null
    }
  }

  private async callClientMethod(client: any, names: string[]): Promise<void> {
    for (const name of names) {
      if (typeof client?.[name] !== 'function') continue
      await client[name]()
      return
    }
    throw new Error(`客户端不支持方法: ${names.join(', ')}`)
  }
}

let manager: DingTalkBotManager | null = null

export function getDingTalkBotManager(): DingTalkBotManager {
  if (!manager) manager = new DingTalkBotManager()
  return manager
}
