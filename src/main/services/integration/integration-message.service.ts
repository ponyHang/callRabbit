import * as fs from 'fs'
import * as path from 'path'
import * as Lark from '@larksuiteoapi/node-sdk'
import type {
  Integration,
  IntegrationMessagePayload,
  IntegrationMessageType,
  IntegrationSendResult,
  IntegrationTargetType
} from '../../../shared/types'
import { logger } from '../../../shared/utils/logger'
import { DingTalkWebhook } from './dingtalk'
import { DiscordWebhook } from './discord'
import { FeishuWebhook } from './feishu'
import { SlackWebhook } from './slack'
import { TelegramWebhook } from './telegram'

const TAG = 'IntegrationMessageService'

export function normalizeIntegrationMessagePayload(
  input: string | IntegrationMessagePayload
): IntegrationMessagePayload {
  if (typeof input === 'string') {
    return { type: 'text', content: input }
  }

  return {
    type: input.type || 'text',
    content: input.content,
    title: input.title,
    url: input.url,
    filePath: input.filePath,
    dataBase64: input.dataBase64,
    fileName: input.fileName,
    mimeType: input.mimeType,
    targetId: input.targetId,
    targetType: input.targetType,
    robotCode: input.robotCode
  }
}

function defaultTargetTypeForIntegration(type: Integration['type']): IntegrationTargetType | undefined {
  if (type === 'dingtalk') return 'open_conversation_id'
  if (type === 'feishu') return 'chat_id'
  return undefined
}

function applyIntegrationMessageDefaults(
  integration: Integration,
  payload: IntegrationMessagePayload
): IntegrationMessagePayload {
  return {
    ...payload,
    targetId: payload.targetId || integration.defaultTargetId,
    targetType: payload.targetType || integration.defaultTargetType || defaultTargetTypeForIntegration(integration.type),
    robotCode: payload.robotCode || integration.robotCode
  }
}

export async function sendIntegrationMessage(
  integration: Integration,
  input: string | IntegrationMessagePayload
): Promise<IntegrationSendResult> {
  const payload = applyIntegrationMessageDefaults(integration, normalizeIntegrationMessagePayload(input))

  switch (integration.type) {
    case 'dingtalk':
      return await sendDingTalkIntegrationMessage(integration, payload)
    case 'feishu':
      return await sendFeishuIntegrationMessage(integration, payload)
    case 'wecom':
      return await sendWeComIntegrationMessage(integration, payload)
    case 'telegram':
      return await sendTelegramIntegrationMessage(integration, payload)
    case 'slack':
      return await sendSlackIntegrationMessage(integration, payload)
    case 'discord':
      return await sendDiscordIntegrationMessage(integration, payload)
    default:
      return {
        success: false,
        message: 'Unsupported integration type.',
        payloadType: payload.type
      }
  }
}

async function sendDingTalkIntegrationMessage(
  integration: Integration,
  payload: IntegrationMessagePayload
): Promise<IntegrationSendResult> {
  const outboundPayload: IntegrationMessagePayload = {
    ...payload,
    robotCode: payload.robotCode || integration.robotCode
  }

  if (shouldUseDingTalkAppMessage(integration, outboundPayload)) {
    return await sendDingTalkAppMessage(integration, outboundPayload)
  }

  const preparedPayload = await prepareDingTalkPayload(integration, outboundPayload)
  const targetUrl = resolveWebhookLikeTarget(integration, payload)
  if (!targetUrl) {
    return {
      success: false,
      message: '钉钉发送需要会话 sessionWebhook、目标 webhook 或配置 outboundUrl。',
      payloadType: payload.type
    }
  }

  const signingSecret =
    targetUrl === integration.outboundUrl || targetUrl === integration.webhookUrl
      ? integration.secret || ''
      : ''

  const webhook = new DingTalkWebhook(targetUrl, signingSecret)
  const result = await webhook.sendMessage(preparedPayload)
  return {
    success: result.success,
    message: result.message,
    payloadType: payload.type
  }
}

async function prepareDingTalkPayload(
  integration: Integration,
  payload: IntegrationMessagePayload
): Promise<IntegrationMessagePayload> {
  if (payload.type !== 'image') return payload
  if (payload.url && !payload.url.startsWith('http')) return payload
  if (payload.url?.startsWith('http')) return payload
  if (!hasDingTalkAppCredentials(integration)) return payload

  try {
    const source = await resolveBinarySource(payload)
    const accessToken = await getDingTalkAccessToken(integration)
    const mediaId = await uploadDingTalkMedia(accessToken, source, 'image')
    return {
      ...payload,
      url: mediaId,
      fileName: payload.fileName || source.fileName,
      mimeType: payload.mimeType || source.mimeType
    }
  } catch (error) {
    logger.warn(TAG, 'Failed to upload DingTalk image, fallback to webhook/plain payload:', error)
    return payload
  }
}

function shouldUseDingTalkAppMessage(
  integration: Integration,
  payload: IntegrationMessagePayload
): boolean {
  if (!hasDingTalkAppCredentials(integration)) return false
  if (!payload.targetId || payload.targetId.startsWith('http')) return false
  const targetType = payload.targetType || 'open_conversation_id'
  return targetType === 'open_conversation_id' && !!payload.robotCode
}

async function sendDingTalkAppMessage(
  integration: Integration,
  payload: IntegrationMessagePayload
): Promise<IntegrationSendResult> {
  const accessToken = await getDingTalkAccessToken(integration)
  const message = await buildDingTalkAppMessage(accessToken, payload)

  const response = await fetch('https://api.dingtalk.com/v1.0/robot/groupMessages/send', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-acs-dingtalk-access-token': accessToken
    },
    body: JSON.stringify({
      robotCode: payload.robotCode,
      openConversationId: payload.targetId,
      msgKey: message.msgKey,
      msgParam: JSON.stringify(message.msgParam)
    }),
    signal: AbortSignal.timeout(15_000)
  })

  const responseText = await response.text()
  if (!response.ok) {
    throw new Error(`DingTalk app send failed: HTTP ${response.status} ${responseText.slice(0, 300)}`)
  }

  let platformMessageId = ''
  try {
    const result = JSON.parse(responseText) as { processQueryKey?: string; messageId?: string }
    platformMessageId = result.processQueryKey || result.messageId || ''
  } catch {
    platformMessageId = ''
  }

  if (payload.type === 'file' && payload.content?.trim()) {
    await sendDingTalkAppTextMessage(accessToken, payload.targetId || '', payload.robotCode || '', payload.content.trim())
  }

  return {
    success: true,
    message: payload.type === 'file' ? '钉钉文件已发送。' : '钉钉消息已发送。',
    payloadType: payload.type,
    platformMessageId: platformMessageId || undefined
  }
}

async function sendDingTalkAppTextMessage(
  accessToken: string,
  openConversationId: string,
  robotCode: string,
  content: string
): Promise<void> {
  const response = await fetch('https://api.dingtalk.com/v1.0/robot/groupMessages/send', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-acs-dingtalk-access-token': accessToken
    },
    body: JSON.stringify({
      robotCode,
      openConversationId,
      msgKey: 'sampleText',
      msgParam: JSON.stringify({ content })
    }),
    signal: AbortSignal.timeout(15_000)
  })

  if (!response.ok) {
    const responseText = await response.text()
    throw new Error(`DingTalk text follow-up failed: HTTP ${response.status} ${responseText.slice(0, 200)}`)
  }
}

async function buildDingTalkAppMessage(
  accessToken: string,
  payload: IntegrationMessagePayload
): Promise<{ msgKey: string; msgParam: Record<string, unknown> }> {
  if (payload.type === 'image') {
    const photoURL = payload.url?.startsWith('http')
      ? payload.url
      : payload.url || await uploadDingTalkPayloadMedia(accessToken, payload, 'image')

    return {
      msgKey: 'sampleImageMsg',
      msgParam: { photoURL }
    }
  }

  if (payload.type === 'file') {
    if (payload.url?.startsWith('http')) {
      return {
        msgKey: 'sampleText',
        msgParam: {
          content: buildTextFallback(payload)
        }
      }
    }

    const mediaId = payload.url || await uploadDingTalkPayloadMedia(accessToken, payload, 'file')

    if (!mediaId) {
      throw new Error('DingTalk file send requires a local file/base64 source or uploaded mediaId.')
    }

    const fileName = payload.fileName || defaultFileName('file')
    return {
      msgKey: 'sampleFile',
      msgParam: {
        mediaId,
        fileName,
        fileType: getDingTalkFileType(fileName)
      }
    }
  }

  return {
    msgKey: 'sampleText',
    msgParam: {
      content: payload.content?.trim() || buildTextFallback(payload)
    }
  }
}

async function uploadDingTalkPayloadMedia(
  accessToken: string,
  payload: IntegrationMessagePayload,
  mediaType: 'image' | 'file'
): Promise<string> {
  const source = await resolveBinarySource(payload)
  return await uploadDingTalkMedia(accessToken, source, mediaType)
}

async function sendFeishuIntegrationMessage(
  integration: Integration,
  payload: IntegrationMessagePayload
): Promise<IntegrationSendResult> {
  if (integration.webhookUrl && !integration.webhookUrl.startsWith('http') && integration.secret && payload.targetId) {
    return await sendFeishuAppMessage(integration, payload)
  }

  const webhookUrl = resolveWebhookLikeTarget(integration, payload)
  if (!webhookUrl) {
    return {
      success: false,
      message: '飞书发送需要 targetId + App 凭证，或配置 outboundUrl / webhook URL。',
      payloadType: payload.type
    }
  }

  const webhook = new FeishuWebhook(webhookUrl, integration.secret || '')
  const result = await webhook.sendMessage(payload)
  return {
    success: result.success,
    message: result.message,
    payloadType: payload.type
  }
}

async function sendFeishuAppMessage(
  integration: Integration,
  payload: IntegrationMessagePayload,
  injectedClient?: any
): Promise<IntegrationSendResult> {
  const client = injectedClient || new Lark.Client({
    appId: integration.webhookUrl,
    appSecret: integration.secret || '',
    appType: Lark.AppType.SelfBuild
  })

  const receiveId = payload.targetId
  const receiveIdType = (payload.targetType || 'chat_id') as IntegrationTargetType
  if (!receiveId) {
    return {
      success: false,
      message: '飞书 App 模式发送富消息时缺少 targetId。',
      payloadType: payload.type
    }
  }

  try {
    if (payload.type === 'image') {
      const source = await resolveBinarySource(payload)
      const imageKey = await uploadFeishuImage(client, source.buffer)
      const response = await createFeishuMessage(client, receiveIdType, receiveId, 'image', { image_key: imageKey })
      return {
        success: true,
        message: '飞书图片已发送。',
        payloadType: payload.type,
        platformMessageId: response?.data?.message_id
      }
    }

    if (payload.type === 'file') {
      const source = await resolveBinarySource(payload)
      const fileKey = await uploadFeishuFile(client, source)
      const response = await createFeishuMessage(client, receiveIdType, receiveId, 'file', { file_key: fileKey })
      return {
        success: true,
        message: '飞书文件已发送。',
        payloadType: payload.type,
        platformMessageId: response?.data?.message_id
      }
    }

    const response = await createFeishuMessage(client, receiveIdType, receiveId, 'text', {
      text: payload.content?.trim() || buildTextFallback(payload)
    })
    return {
      success: true,
      message: '飞书消息已发送。',
      payloadType: payload.type,
      platformMessageId: response?.data?.message_id
    }
  } catch (error: any) {
    logger.error(TAG, 'Failed to send Feishu app message:', error)
    return {
      success: false,
      message: error?.message || '发送飞书消息失败。',
      payloadType: payload.type
    }
  }
}

async function sendWeComIntegrationMessage(
  integration: Integration,
  payload: IntegrationMessagePayload
): Promise<IntegrationSendResult> {
  const webhookUrl = resolveWebhookLikeTarget(integration, payload)
  if (!webhookUrl) {
    return { success: false, message: 'Please configure a WeCom webhook URL before sending messages.', payloadType: payload.type }
  }

  const text = buildTextFallback(payload)
  const response = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ msgtype: 'text', text: { content: text } }),
    signal: AbortSignal.timeout(10_000)
  })
  const result = await response.json() as { errcode?: number; errmsg?: string }
  return {
    success: result.errcode === 0,
    message: result.errcode === 0 ? 'Sent successfully.' : (result.errmsg || 'Failed to send WeCom message.'),
    payloadType: payload.type
  }
}

async function sendTelegramIntegrationMessage(
  integration: Integration,
  payload: IntegrationMessagePayload
): Promise<IntegrationSendResult> {
  const text = buildTextFallback(payload)
  const tg = new TelegramWebhook(integration.webhookUrl, integration.secret || '')
  const result = await tg.send(text)
  return { success: result.success, message: result.message, payloadType: payload.type }
}

async function sendSlackIntegrationMessage(
  integration: Integration,
  payload: IntegrationMessagePayload
): Promise<IntegrationSendResult> {
  const text = buildTextFallback(payload)
  const slack = new SlackWebhook(integration.webhookUrl, integration.secret || '')
  const result = await slack.send(text)
  return { success: result.success, message: result.message, payloadType: payload.type }
}

async function sendDiscordIntegrationMessage(
  integration: Integration,
  payload: IntegrationMessagePayload
): Promise<IntegrationSendResult> {
  const text = buildTextFallback(payload)
  const discord = new DiscordWebhook(integration.webhookUrl, integration.secret || '')
  const result = await discord.send(text)
  return { success: result.success, message: result.message, payloadType: payload.type }
}

async function createFeishuMessage(
  client: any,
  receiveIdType: IntegrationTargetType,
  receiveId: string,
  msgType: string,
  content: Record<string, unknown>
): Promise<any> {
  const payload = {
    params: {
      receive_id_type: receiveIdType
    },
    data: {
      receive_id: receiveId,
      msg_type: msgType,
      content: JSON.stringify(content)
    }
  }

  if (typeof client?.im?.message?.create === 'function') {
    return await client.im.message.create(payload)
  }

  if (typeof client?.im?.v1?.message?.create === 'function') {
    return await client.im.v1.message.create(payload)
  }

  throw new Error('Feishu SDK message API is unavailable')
}

async function uploadFeishuImage(client: any, buffer: Buffer): Promise<string> {
  const payload = {
    data: {
      image_type: 'message',
      image: buffer
    }
  }

  if (typeof client?.im?.image?.create === 'function') {
    const response = await client.im.image.create(payload)
    if (response?.image_key) return response.image_key
  }

  if (typeof client?.im?.v1?.image?.create === 'function') {
    const response = await client.im.v1.image.create(payload)
    if (response?.image_key) return response.image_key
  }

  throw new Error('Feishu SDK image upload API is unavailable')
}

async function uploadFeishuFile(
  client: any,
  source: { buffer: Buffer; fileName: string }
): Promise<string> {
  const payload = {
    data: {
      file_type: mapFeishuFileType(source.fileName),
      file_name: source.fileName,
      file: source.buffer
    }
  }

  if (typeof client?.im?.file?.create === 'function') {
    const response = await client.im.file.create(payload)
    if (response?.file_key) return response.file_key
  }

  if (typeof client?.im?.v1?.file?.create === 'function') {
    const response = await client.im.v1.file.create(payload)
    if (response?.file_key) return response.file_key
  }

  throw new Error('Feishu SDK file upload API is unavailable')
}

function hasDingTalkAppCredentials(integration: Integration): boolean {
  return Boolean(
    integration.webhookUrl
    && !integration.webhookUrl.startsWith('http')
    && integration.secret
  )
}

async function getDingTalkAccessToken(integration: Integration): Promise<string> {
  if (!hasDingTalkAppCredentials(integration)) {
    throw new Error('Missing DingTalk AppKey/AppSecret.')
  }

  const response = await fetch('https://api.dingtalk.com/v1.0/oauth2/accessToken', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      appKey: integration.webhookUrl,
      appSecret: integration.secret || ''
    }),
    signal: AbortSignal.timeout(10_000)
  })

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} from DingTalk token endpoint`)
  }

  const result = await response.json() as {
    accessToken?: string
    errCode?: string
    errMsg?: string
    code?: string
    message?: string
  }

  if (!result.accessToken) {
    throw new Error(result.errMsg || result.message || result.errCode || result.code || 'Failed to get DingTalk access token.')
  }

  return result.accessToken
}

async function uploadDingTalkMedia(
  accessToken: string,
  source: { buffer: Buffer; fileName: string; mimeType?: string },
  mediaType: 'image' | 'file'
): Promise<string> {
  const binary = Uint8Array.from(source.buffer)
  const form = new FormData()
  form.append(
    'media',
    new Blob([binary], { type: source.mimeType || guessMimeType(source.fileName) || 'application/octet-stream' }),
    source.fileName
  )

  const response = await fetch(
    `https://oapi.dingtalk.com/media/upload?access_token=${encodeURIComponent(accessToken)}&type=${mediaType}`,
    {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(20_000)
    }
  )

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} from DingTalk media upload`)
  }

  const result = await response.json() as {
    errcode?: number
    errmsg?: string
    media_id?: string
  }

  if (result.errcode !== 0 || !result.media_id) {
    throw new Error(result.errmsg || 'Failed to upload DingTalk media.')
  }

  return result.media_id
}

async function resolveBinarySource(payload: IntegrationMessagePayload): Promise<{
  buffer: Buffer
  fileName: string
  mimeType?: string
}> {
  if (payload.filePath) {
    return {
      buffer: fs.readFileSync(payload.filePath),
      fileName: payload.fileName || path.basename(payload.filePath),
      mimeType: payload.mimeType || guessMimeType(payload.filePath)
    }
  }

  if (payload.dataBase64) {
    return {
      buffer: Buffer.from(payload.dataBase64, 'base64'),
      fileName: payload.fileName || defaultFileName(payload.type),
      mimeType: payload.mimeType || guessMimeType(payload.fileName)
    }
  }

  if (payload.url) {
    const response = await fetch(payload.url, { signal: AbortSignal.timeout(15_000) })
    if (!response.ok) {
      throw new Error(`Failed to fetch remote file: HTTP ${response.status}`)
    }
    const buffer = Buffer.from(await response.arrayBuffer())
    return {
      buffer,
      fileName: payload.fileName || inferFileNameFromUrl(payload.url) || defaultFileName(payload.type),
      mimeType: payload.mimeType || response.headers.get('content-type') || undefined
    }
  }

  throw new Error('Missing file source. Provide filePath, dataBase64, or url.')
}

function resolveWebhookLikeTarget(integration: Integration, payload: IntegrationMessagePayload): string {
  if (payload.targetId?.startsWith('http')) return payload.targetId
  if (integration.outboundUrl?.startsWith('http')) return integration.outboundUrl
  if (integration.webhookUrl?.startsWith('http')) return integration.webhookUrl
  return ''
}

function buildTextFallback(payload: IntegrationMessagePayload): string {
  if (payload.type === 'text' || payload.type === 'markdown') {
    return payload.content?.trim() || ''
  }

  if (payload.type === 'image') {
    if (payload.url) {
      return `${payload.title || '图片'}\n${payload.url}${payload.content ? `\n\n${payload.content}` : ''}`
    }
    return payload.content?.trim() || `[图片] ${payload.fileName || '未命名图片'}`
  }

  if (payload.url) {
    return `${payload.title || payload.fileName || '文档'}\n${payload.url}${payload.content ? `\n\n${payload.content}` : ''}`
  }

  return payload.content?.trim() || `[文件] ${payload.fileName || '未命名文件'}`
}

function mapFeishuFileType(fileName: string): 'opus' | 'mp4' | 'pdf' | 'doc' | 'xls' | 'ppt' | 'stream' {
  const ext = path.extname(fileName).toLowerCase()
  if (ext === '.pdf') return 'pdf'
  if (['.doc', '.docx', '.txt', '.md', '.rtf'].includes(ext)) return 'doc'
  if (['.xls', '.xlsx', '.csv'].includes(ext)) return 'xls'
  if (['.ppt', '.pptx', '.key'].includes(ext)) return 'ppt'
  if (['.mp4', '.mov', '.avi', '.m4v'].includes(ext)) return 'mp4'
  if (['.mp3', '.wav', '.m4a', '.ogg', '.opus'].includes(ext)) return 'opus'
  return 'stream'
}

function inferFileNameFromUrl(url: string): string {
  try {
    const parsed = new URL(url)
    return path.basename(parsed.pathname)
  } catch {
    return ''
  }
}

function defaultFileName(type: IntegrationMessageType): string {
  return type === 'image' ? 'image.png' : 'attachment.bin'
}

function getDingTalkFileType(fileName: string): string {
  const ext = path.extname(fileName).replace('.', '').toLowerCase()
  return ext || 'file'
}

function guessMimeType(fileName?: string): string | undefined {
  if (!fileName) return undefined
  const ext = path.extname(fileName).toLowerCase()
  switch (ext) {
    case '.png': return 'image/png'
    case '.jpg':
    case '.jpeg': return 'image/jpeg'
    case '.gif': return 'image/gif'
    case '.webp': return 'image/webp'
    case '.pdf': return 'application/pdf'
    case '.doc': return 'application/msword'
    case '.docx': return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    case '.xls': return 'application/vnd.ms-excel'
    case '.xlsx': return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    case '.ppt': return 'application/vnd.ms-powerpoint'
    case '.pptx': return 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    case '.txt': return 'text/plain'
    case '.md': return 'text/markdown'
    default: return undefined
  }
}

export async function sendFeishuBotMessage(
  integration: Integration,
  payload: IntegrationMessagePayload,
  client?: any
): Promise<IntegrationSendResult> {
  return await sendFeishuAppMessage(integration, payload, client)
}
