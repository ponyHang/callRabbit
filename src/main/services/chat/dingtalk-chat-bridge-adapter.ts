import { routeExternalMessageToChat } from './external-chat-bridge'
import type { ExternalConversationReply } from '../../../shared/types'

interface BridgePayload {
  integrationId?: string
  conversationId: string
  senderStaffId: string
  senderName?: string
  text: string
  raw: unknown
  onProgress?: (message: string) => Promise<void> | void
}

export async function routeDingTalkMessageToChat(payload: BridgePayload): Promise<ExternalConversationReply> {
  return await routeExternalMessageToChat({
    platform: 'dingtalk',
    integrationId: payload.integrationId,
    remoteConversationId: payload.conversationId,
    remoteUserId: payload.senderStaffId,
    remoteUserName: payload.senderName,
    contents: payload.text.trim() ? [{ type: 'text', text: payload.text.trim() }] : [],
    raw: payload.raw
  }, {
    onProgress: payload.onProgress
  })
}
