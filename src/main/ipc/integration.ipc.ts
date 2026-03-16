import { ipcMain } from 'electron'
import { IPC_CHANNELS } from '../../shared/constants/ipc-channels'
import { IntegrationRepo } from '../database/repositories'
import { logger } from '../../shared/utils/logger'
import type {
  ExternalConversationContentItem,
  ExternalConversationReply,
  Integration,
  IntegrationMessagePayload,
  IntegrationSendResult
} from '../../shared/types'
import { DingTalkBotClient } from '../services/integrations/dingtalk-bot'
import { FeishuBotClient } from '../services/integrations/feishu-bot'
import { activeIntegrationBots } from '../services/integrations/integration-bot-registry'
import type { ActiveIntegrationBotStatus } from '../services/integrations/integration-bot-registry'
import { routeExternalMessageToChat } from '../services/chat/external-chat-bridge'
import { sendIntegrationMessage } from '../services/integration/integration-message.service'

const TAG = 'IPC:Integration'

interface NormalizedDingTalkInbound {
  text: string
  contents: ExternalConversationContentItem[]
  conversationId: string
  openConversationId?: string
  senderStaffId: string
  senderName?: string
  sessionWebhook?: string
  robotCode?: string
  atBot: boolean
  chatType: 'group' | 'single'
}

function stopActiveBot(id: string): void {
  const bot = activeIntegrationBots.get(id)
  if (bot) {
    bot.stop()
    activeIntegrationBots.delete(id)
  }
}

function getBotHeartbeatThresholdMs(type: Integration['type']): number {
  if (type === 'feishu') return 300_000
  return 300_000
}

function shouldAutoHealStaleHeartbeat(
  integration: Integration,
  status: ActiveIntegrationBotStatus,
  lastHeartbeat: number
): boolean {
  if (lastHeartbeat <= 0) return false
  if ((integration.type === 'dingtalk' || integration.type === 'feishu') && status === 'running') {
    return false
  }
  return Date.now() - lastHeartbeat > getBotHeartbeatThresholdMs(integration.type)
}

function parseDingTalkText(rawContent: unknown): string {
  if (typeof rawContent !== 'string') return ''
  const trimmed = rawContent.trim()
  if (!trimmed) return ''

  try {
    const parsed = JSON.parse(trimmed)
    if (typeof parsed?.text === 'string') return parsed.text.trim()
    if (typeof parsed?.content === 'string') return parsed.content.trim()
  } catch {
    return trimmed
  }

  return trimmed
}

function stripDingTalkMentions(text: string): string {
  return text
    .replace(/@[^\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function normalizeDingTalkInbound(payload: unknown): NormalizedDingTalkInbound | null {
  const raw = (payload || {}) as Record<string, any>
  const data = (raw.data || raw.payload || raw.message || raw) as Record<string, any>
  const contents = normalizeDingTalkContents(data)
  const text = buildContentPreview(contents)
  const openConversationId = String(data.openConversationId || '').trim()

  const conversationId = String(
    openConversationId ||
    data.conversationId ||
    data.chatId ||
    ''
  ).trim()
  const senderStaffId = String(
    data.senderStaffId ||
    data.senderId ||
    data.staffId ||
    ''
  ).trim()

  if (contents.length === 0 || !conversationId || !senderStaffId) return null

  const chatTypeRaw = String(data.chatType || data.conversationType || '').toLowerCase()
  const chatType: 'group' | 'single' = chatTypeRaw.includes('group') || chatTypeRaw === '2' ? 'group' : 'single'
  const atBot = Boolean(
    data.atBot ||
    data.isAtBot ||
    data.atMe ||
    data.isInAtList ||
    (Array.isArray(data.atUsers) && data.atUsers.length > 0)
  )

  return {
    text,
    contents,
    conversationId,
    openConversationId: openConversationId || undefined,
    senderStaffId,
    senderName: typeof data.senderNick === 'string' ? data.senderNick : data.senderName,
    sessionWebhook: typeof data.sessionWebhook === 'string' ? data.sessionWebhook : undefined,
    robotCode: typeof data.robotCode === 'string' ? data.robotCode : undefined,
    atBot,
    chatType
  }
}

function cacheDingTalkSessionHints(integrationId: string, parsed: NormalizedDingTalkInbound): void {
  if (!parsed.openConversationId && !parsed.robotCode) return

  const integration = IntegrationRepo.getById(integrationId)
  if (!integration) return

  const nextOpenConversationId = parsed.openConversationId || integration.lastOpenConversationId
  const nextRobotCode = integration.robotCode || parsed.robotCode || undefined

  if (nextOpenConversationId === integration.lastOpenConversationId && nextRobotCode === integration.robotCode) {
    return
  }

  IntegrationRepo.update({
    ...integration,
    lastOpenConversationId: nextOpenConversationId,
    robotCode: nextRobotCode
  })
}

function normalizeDingTalkContents(data: Record<string, any>): ExternalConversationContentItem[] {
  const contents: ExternalConversationContentItem[] = []
  const messageType = String(data.msgtype || data.msgType || data.messageType || '').toLowerCase()
  const text = stripDingTalkMentions(
    parseDingTalkText(
      data.text?.content ||
      data.content ||
      data.msgContent ||
      data.message ||
      data.msg ||
      ''
    )
  )

  if (text) {
    contents.push({ type: 'text', text })
  }

  const imageUrl = String(data.picUrl || data.pictureUrl || data.imageUrl || '').trim()
  const imageKey = String(data.pictureDownloadCode || data.downloadCode || '').trim()
  if (messageType.includes('image') || imageUrl || (messageType.includes('picture') && imageKey)) {
    contents.push({
      type: 'image',
      url: imageUrl || undefined,
      key: imageKey || undefined,
      fileName: typeof data.fileName === 'string' ? data.fileName : undefined
    })
  }

  const fileName = String(data.fileName || data.filename || '').trim()
  const fileType = String(data.fileType || data.mimeType || '').trim()
  const fileUrl = String(data.downloadUrl || '').trim()
  const fileKey = String(data.downloadCode || '').trim()
  if (messageType.includes('file') || messageType.includes('document') || fileName || (fileKey && !imageKey)) {
    contents.push({
      type: 'file',
      fileName: fileName || undefined,
      mimeType: fileType || undefined,
      url: fileUrl || undefined,
      key: fileKey || undefined
    })
  }

  if (contents.length === 0 && messageType) {
    contents.push({ type: 'text', text: `[钉钉消息类型: ${messageType}]` })
  }

  return contents
}

function buildContentPreview(contents: ExternalConversationContentItem[]): string {
  return contents
    .map(item => {
      if (item.type === 'text') return item.text || ''
      if (item.type === 'image') return `[图片${item.key ? `: ${item.key}` : ''}]`
      return `[文件${item.fileName ? `: ${item.fileName}` : ''}]`
    })
    .filter(Boolean)
    .join('\n')
    .trim()
}

function hasBotAppCredentials(integration: Integration): boolean {
  return Boolean(
    integration.secret
    && integration.webhookUrl
    && !integration.webhookUrl.startsWith('http')
  )
}

function getBotCredentialHint(integration: Integration): string {
  if (integration.type === 'dingtalk') {
    return '当前主接入字段填写的是 Webhook URL。钉钉双向机器人启动需要在主接入字段填写 AppKey / ClientId，在“推送 Webhook URL”里填写群机器人 webhook。'
  }

  if (integration.type === 'feishu') {
    return '当前主接入字段填写的是 Webhook URL。飞书双向机器人启动需要在主接入字段填写 App ID，在“推送 Webhook URL”里填写群机器人 webhook。'
  }

  return '当前集成缺少双向机器人所需的 App 凭证。'
}

export async function ensureActiveIntegrationBotsHealthy(): Promise<void> {
  const integrations = IntegrationRepo.list().filter(item =>
    item.isActive
    && (item.type === 'dingtalk' || item.type === 'feishu')
    && hasBotAppCredentials(item)
  )
  const activeIntegrationIds = new Set(integrations.map(item => item.id))

  for (const id of activeIntegrationBots.keys()) {
    if (!activeIntegrationIds.has(id)) {
      stopActiveBot(id)
    }
  }

  for (const integration of integrations) {
    const bot = activeIntegrationBots.get(integration.id)
    if (!bot) {
      logger.warn(TAG, `Bot missing for integration ${integration.name}, restarting`)
      await startBotForIntegration(integration.id)
      continue
    }

    const status = bot.getStatus()
    const lastHeartbeat = bot.getLastHeartbeat()
    const staleHeartbeat = shouldAutoHealStaleHeartbeat(integration, status, lastHeartbeat)

    if (status === 'error' || status === 'stopped' || staleHeartbeat) {
      logger.warn(TAG, 'Detected unhealthy integration bot, auto-healing', {
        integrationId: integration.id,
        integrationType: integration.type,
        status,
        lastHeartbeat
      })
      stopActiveBot(integration.id)
      await startBotForIntegration(integration.id)
    }
  }
}

export function stopAllActiveIntegrationBots(): void {
  for (const id of Array.from(activeIntegrationBots.keys())) {
    stopActiveBot(id)
  }
}

async function sendToIntegration(
  integration: Integration,
  content: string | IntegrationMessagePayload
): Promise<IntegrationSendResult> {
  return await sendIntegrationMessage(integration, content)
}

function resolvePreferredDingTalkTarget(
  integration: Integration,
  parsed: Pick<NormalizedDingTalkInbound, 'openConversationId' | 'sessionWebhook' | 'robotCode'>
): { targetId?: string; targetType?: 'open_conversation_id' | 'session_webhook'; robotCode?: string } {
  const latestIntegration = IntegrationRepo.getById(integration.id) || integration
  const openConversationId = parsed.openConversationId || latestIntegration.lastOpenConversationId || latestIntegration.defaultTargetId
  const robotCode = parsed.robotCode || latestIntegration.robotCode

  if (openConversationId && robotCode) {
    return {
      targetId: openConversationId,
      targetType: 'open_conversation_id',
      robotCode
    }
  }

  if (parsed.sessionWebhook) {
    return {
      targetId: parsed.sessionWebhook,
      targetType: 'session_webhook',
      robotCode
    }
  }

  return {
    targetId: openConversationId || undefined,
    targetType: openConversationId ? 'open_conversation_id' : undefined,
    robotCode
  }
}

async function sendDingTalkProgressMessage(
  integration: Integration,
  parsed: NormalizedDingTalkInbound,
  content: string
): Promise<void> {
  const normalized = content.trim()
  if (!normalized) return

  const target = resolvePreferredDingTalkTarget(integration, parsed)
  if (!target.targetId || !target.targetType) return

  const result = await sendIntegrationMessage(integration, {
    type: 'text',
    content: normalized,
    targetId: target.targetId,
    targetType: target.targetType,
    robotCode: target.robotCode
  })

  if (!result.success) {
    logger.warn(TAG, 'Failed to send DingTalk progress update:', result.message)
  }
}

async function sendFeishuProgressMessage(
  integration: Integration,
  chatId: string,
  content: string
): Promise<void> {
  const normalized = content.trim()
  if (!normalized || !chatId) return

  const result = await sendIntegrationMessage(integration, {
    type: 'text',
    content: normalized,
    targetId: chatId,
    targetType: 'chat_id'
  })

  if (!result.success) {
    logger.warn(TAG, 'Failed to send Feishu progress update:', result.message)
  }
}

function normalizeReplyMessages(result: ExternalConversationReply): IntegrationMessagePayload[] {
  if (Array.isArray(result.replyMessages) && result.replyMessages.length > 0) {
    return result.replyMessages.map(item => ({
      type: item.type || 'text',
      content: item.content,
      title: item.title,
      url: item.url,
      filePath: item.filePath,
      dataBase64: item.dataBase64,
      fileName: item.fileName,
      mimeType: item.mimeType,
      targetId: item.targetId,
      targetType: item.targetType,
      robotCode: item.robotCode
    }))
  }

  const replyText = (result.replyText || '').trim()
  return replyText ? [{ type: 'text', content: replyText }] : []
}

async function validateBotCredentials(integration: Integration): Promise<{ success: boolean; message: string }> {
  if (!hasBotAppCredentials(integration)) {
    return { success: false, message: getBotCredentialHint(integration) }
  }

  if (!integration.secret) {
    return { success: false, message: 'Missing app secret.' }
  }

  if (integration.type === 'dingtalk') {
    const res = await fetch('https://api.dingtalk.com/v1.0/oauth2/accessToken', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ appKey: integration.webhookUrl, appSecret: integration.secret }),
      signal: AbortSignal.timeout(10_000)
    })
    const data = await res.json() as { accessToken?: string; errCode?: string; errMsg?: string }
    if (data.accessToken) {
      return { success: true, message: 'DingTalk credentials are valid.' }
    }
    return { success: false, message: `Invalid credentials [${data.errCode ?? 'unknown'}]: ${data.errMsg ?? 'unknown error'}` }
  }

  if (integration.type === 'feishu') {
    const res = await fetch('https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ app_id: integration.webhookUrl, app_secret: integration.secret }),
      signal: AbortSignal.timeout(10_000)
    })
    const data = await res.json() as { code?: number; msg?: string; tenant_access_token?: string }
    if (data.code === 0 && data.tenant_access_token) {
      return { success: true, message: 'Feishu credentials are valid.' }
    }
    return { success: false, message: `Invalid credentials [${data.code ?? 'unknown'}]: ${data.msg ?? 'unknown error'}` }
  }

  return { success: false, message: 'Credential validation is only supported for DingTalk and Feishu.' }
}

function buildIntegrationTestPayload(integration: Integration): IntegrationMessagePayload {
  const platformLabel = integration.type === 'dingtalk' ? '钉钉' : integration.type === 'feishu' ? '飞书' : integration.type
  const targetType = integration.defaultTargetType || (integration.type === 'dingtalk' ? 'open_conversation_id' : 'chat_id')
  const sentAt = new Date().toLocaleString('zh-CN', {
    hour12: false
  })

  return {
    type: 'text',
    content: [
      'GoRabbit 测试消息',
      `集成名称：${integration.name}`,
      `平台：${platformLabel}`,
      `发送时间：${sentAt}`,
      '如果你收到了这条消息，说明测试连接的实际发送链路已打通。'
    ].join('\n'),
    targetId: integration.defaultTargetId,
    targetType,
    robotCode: integration.robotCode
  }
}

function getBotIntegrationTestHint(integration: Integration): string {
  if (integration.type === 'dingtalk') {
    const targetType = integration.defaultTargetType || 'open_conversation_id'
    if (!integration.defaultTargetId) {
      return '请先配置默认推送目标（openConversationId 或 session webhook），测试连接才会真实发送测试消息。'
    }
    if (targetType === 'open_conversation_id' && !integration.robotCode) {
      return '请先配置 Robot Code，测试连接才会真实发送测试消息到钉钉会话。'
    }
    return ''
  }

  if (integration.type === 'feishu' && !integration.defaultTargetId) {
    return '请先配置默认推送目标（如 chat_id / open_id / user_id），测试连接才会真实发送测试消息。'
  }

  return ''
}

async function startBotForIntegration(id: string): Promise<{ success: boolean; message: string }> {
  const integration = IntegrationRepo.getById(id)
  if (!integration) return { success: false, message: 'Integration does not exist.' }
  if (integration.type !== 'dingtalk' && integration.type !== 'feishu') {
    return { success: false, message: 'Bot mode is only supported for DingTalk and Feishu.' }
  }
  if (!hasBotAppCredentials(integration)) {
    return { success: false, message: getBotCredentialHint(integration) }
  }
  if (!integration.webhookUrl) return { success: false, message: 'Missing App ID/App Key.' }
  if (!integration.secret) return { success: false, message: 'Missing App Secret.' }

  stopActiveBot(id)

  if (integration.type === 'dingtalk') {
    const client = new DingTalkBotClient()
    client.setMessageHandler(async (payload: unknown) => {
      const parsed = normalizeDingTalkInbound(payload)
      if (!parsed) return
      if (parsed.chatType === 'group' && !parsed.atBot) return

      cacheDingTalkSessionHints(id, parsed)

      const result = await routeExternalMessageToChat({
        platform: 'dingtalk',
        integrationId: id,
        remoteConversationId: parsed.conversationId,
        remoteUserId: parsed.senderStaffId,
        remoteUserName: parsed.senderName,
        contents: parsed.contents,
        raw: payload
      }, {
        onProgress: (message) => sendDingTalkProgressMessage(integration, parsed, message)
      })

      const replyMessages = normalizeReplyMessages(result)
      if (replyMessages.length === 0) {
        replyMessages.push({ type: 'text', content: '我收到了消息，但这次没有生成有效回复。' })
      }

      for (const replyMessage of replyMessages) {
        try {
          const preferredTarget = resolvePreferredDingTalkTarget(integration, parsed)

          const sendResult = await sendIntegrationMessage(integration, {
            ...replyMessage,
            targetId: replyMessage.targetId || preferredTarget.targetId,
            targetType: replyMessage.targetType || preferredTarget.targetType,
            robotCode: replyMessage.robotCode || preferredTarget.robotCode
          })
          if (!sendResult.success) {
            logger.error(TAG, 'Failed to send DingTalk bridge reply:', sendResult.message)
          }
        } catch (error) {
          logger.error(TAG, 'Failed to send DingTalk bridge reply:', error)
        }
      }
    })
    activeIntegrationBots.set(id, client)
    client.start({ clientId: integration.webhookUrl, clientSecret: integration.secret })
      .catch(error => logger.error(TAG, 'DingTalk bot start error:', error))
    return { success: true, message: 'DingTalk bot is starting.' }
  }

  const client = new FeishuBotClient()
  client.setMessageHandler(async (payload) => {
    logger.info(TAG, 'Feishu inbound routed to chat', {
      integrationId: id,
      chatId: payload.chatId,
      threadId: payload.threadId,
      userId: payload.userId,
      preview: buildContentPreview(payload.contents)
    })

    try {
      const result = await routeExternalMessageToChat({
        platform: 'feishu',
        integrationId: id,
        remoteConversationId: payload.threadId || payload.chatId,
        remoteUserId: payload.userId,
        remoteUserName: payload.senderName,
        contents: payload.contents,
        raw: payload.raw
      }, {
        onProgress: (message) => sendFeishuProgressMessage(integration, payload.chatId, message)
      })

      const replyMessages = normalizeReplyMessages(result)
      if (replyMessages.length === 0) {
        replyMessages.push({ type: 'text', content: '我收到了消息，但这次没有生成有效回复。' })
      }

      for (const replyMessage of replyMessages) {
        try {
          await client.sendMessage(payload.chatId, {
            ...replyMessage,
            targetType: 'chat_id'
          })
        } catch (error) {
          logger.error(TAG, 'Failed to send Feishu bridge reply:', error)
        }
      }
    } catch (error) {
      logger.error(TAG, 'Failed to handle Feishu bridge message:', error)
      try {
        await client.sendText(payload.chatId, '消息已收到，但当前处理失败，请稍后重试。')
      } catch (sendError) {
        logger.error(TAG, 'Failed to send Feishu bridge fallback reply:', sendError)
      }
    }
  })
  activeIntegrationBots.set(id, client)
  client.start({ appId: integration.webhookUrl, appSecret: integration.secret })
    .catch(error => logger.error(TAG, 'Feishu bot start error:', error))
  return { success: true, message: 'Feishu bot is starting.' }
}

function autoStartActiveBots(): void {
  const integrations = IntegrationRepo.list().filter(item =>
    item.isActive
    && (item.type === 'dingtalk' || item.type === 'feishu')
    && hasBotAppCredentials(item)
  )

  if (integrations.length === 0) return
  logger.info(TAG, `Auto-starting ${integrations.length} active bot integration(s).`)
  for (const integration of integrations) {
    void startBotForIntegration(integration.id)
  }
}

export function registerIntegrationIpc(): void {
  ipcMain.handle(IPC_CHANNELS.INTEGRATION_LIST, () => IntegrationRepo.list())

  ipcMain.handle(IPC_CHANNELS.INTEGRATION_ADD, (_event, integration: Omit<Integration, 'id' | 'createdAt' | 'updatedAt'>) => {
    logger.info(TAG, 'add', integration.name)
    return IntegrationRepo.create(integration as any)
  })

  ipcMain.handle(IPC_CHANNELS.INTEGRATION_UPDATE, (_event, integration: Integration) => {
    logger.info(TAG, 'update', integration.id)
    IntegrationRepo.update(integration as any)
  })

  ipcMain.handle(IPC_CHANNELS.INTEGRATION_DELETE, (_event, id: string) => {
    logger.info(TAG, 'delete', id)
    stopActiveBot(id)
    IntegrationRepo.delete(id)
  })

  ipcMain.handle(IPC_CHANNELS.INTEGRATION_TEST, async (_event, id: string) => {
    const integration = IntegrationRepo.getById(id)
    if (!integration) return { success: false, message: 'Integration does not exist.' }

    const isBotMode = (integration.type === 'dingtalk' || integration.type === 'feishu') && !integration.webhookUrl.startsWith('http')

    let result: { success: boolean; message: string }
    try {
      if (isBotMode) {
        const validation = await validateBotCredentials(integration)
        if (!validation.success) {
          result = validation
        } else {
          const hint = getBotIntegrationTestHint(integration)
          result = hint
            ? { success: false, message: hint }
            : await sendToIntegration(integration, buildIntegrationTestPayload(integration))
        }
      } else {
        result = await sendToIntegration(integration, 'GoRabbit integration test message.')
      }

      IntegrationRepo.update({
        ...integration,
        lastTestedAt: Date.now(),
        lastStatus: result.success ? 'ok' : 'error'
      } as any)

      return result
    } catch (error: any) {
      IntegrationRepo.update({ ...integration, lastTestedAt: Date.now(), lastStatus: 'error' } as any)
      return { success: false, message: error?.message || 'Integration test failed.' }
    }
  })

  ipcMain.handle(IPC_CHANNELS.INTEGRATION_SEND, async (_event, id: string, content: string | IntegrationMessagePayload) => {
    const integration = IntegrationRepo.getById(id)
    if (!integration) return { success: false, message: 'Integration does not exist.' }
    if (!integration.isActive) return { success: false, message: 'Integration is disabled.' }

    try {
      return await sendToIntegration(integration, content)
    } catch (error: any) {
      return { success: false, message: error?.message || 'Failed to send message.' }
    }
  })

  ipcMain.handle(IPC_CHANNELS.INTEGRATION_BOT_START, async (_event, id: string) => {
    return await startBotForIntegration(id)
  })

  ipcMain.handle(IPC_CHANNELS.INTEGRATION_BOT_STOP, (_event, id: string) => {
    stopActiveBot(id)
    return { success: true }
  })

  ipcMain.handle(IPC_CHANNELS.INTEGRATION_BOT_STATUS, (_event, id: string) => {
    const bot = activeIntegrationBots.get(id)
    if (!bot) return { status: 'stopped', lastHeartbeat: 0 }
    return { status: bot.getStatus(), lastHeartbeat: bot.getLastHeartbeat() }
  })

  autoStartActiveBots()
}
