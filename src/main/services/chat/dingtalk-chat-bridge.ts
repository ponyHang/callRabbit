import { routeExternalMessageToChat } from './external-chat-bridge'
import type { ExternalConversationReply } from '../../../shared/types'

interface LegacyBridgePayload {
  integrationId?: string
  conversationId?: string
  senderStaffId?: string
  senderName?: string
  text?: string
  raw?: unknown
  onProgress?: (message: string) => Promise<void> | void
}

export async function handleDingTalkIncomingMessage(
  integrationIdOrPayload: string | LegacyBridgePayload,
  userId?: string,
  content?: string
): Promise<string | ExternalConversationReply> {
  if (typeof integrationIdOrPayload === 'string') {
    return await routeExternalMessageToChat({
      platform: 'dingtalk',
      integrationId: integrationIdOrPayload,
      remoteConversationId: userId || 'dingtalk',
      remoteUserId: userId || 'dingtalk-user',
      contents: content ? [{ type: 'text', text: content }] : [],
      raw: { userId, content }
    })
  }

  const payload = integrationIdOrPayload || {}
  return await routeExternalMessageToChat({
    platform: 'dingtalk',
    integrationId: payload.integrationId,
    remoteConversationId: payload.conversationId || 'dingtalk',
    remoteUserId: payload.senderStaffId || 'dingtalk-user',
    remoteUserName: payload.senderName,
    contents: payload.text ? [{ type: 'text', text: payload.text }] : [],
    raw: payload.raw
  }, {
    onProgress: payload.onProgress
  })
}

export async function routeDingTalkMessageToChat(payload: LegacyBridgePayload): Promise<ExternalConversationReply> {
  return await handleDingTalkIncomingMessage(payload) as ExternalConversationReply
}
