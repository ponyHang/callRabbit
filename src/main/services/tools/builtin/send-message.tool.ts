import type { IntegrationMessagePayload, ToolDefinition } from '../../../../shared/types'
import { registerTool } from '../tool-registry'
import { IntegrationRepo } from '../../../database/repositories'
import { sendIntegrationMessage } from '../../integration/integration-message.service'
import { logger } from '../../../../shared/utils/logger'

const TAG = 'SendMessageTool'

const sendMessageDef: ToolDefinition = {
  name: 'send_message',
  description: 'Send text, markdown, image, or file content to an external platform integration. DingTalk and Feishu bot integrations can also target an active chat/session and reuse saved default push targets from integration config.',
  category: 'messaging',
  parameters: {
    type: 'object',
    properties: {
      platform: {
        type: 'string',
        enum: ['dingtalk', 'feishu', 'telegram', 'slack', 'discord'],
        description: 'The platform to send the message to. If not specified, sends to the first active integration.'
      },
      content: {
        type: 'string',
        description: 'Text content, caption, or fallback description for the message'
      },
      type: {
        type: 'string',
        enum: ['text', 'markdown', 'image', 'file'],
        description: 'Payload type. Defaults to text.'
      },
      title: {
        type: 'string',
        description: 'Optional title for markdown, image, or file payloads'
      },
      url: {
        type: 'string',
        description: 'Remote image/file URL. Useful for webhook-style integrations.'
      },
      file_path: {
        type: 'string',
        description: 'Local file path for image/file payloads. When forwarding uploaded chat attachments, pass the attachment `filePath` here.'
      },
      file_name: {
        type: 'string',
        description: 'Optional file name override for image/file payloads'
      },
      mime_type: {
        type: 'string',
        description: 'Optional MIME type override for image/file payloads'
      },
      data_base64: {
        type: 'string',
        description: 'Optional base64-encoded file content for image/file payloads'
      },
      target_id: {
        type: 'string',
        description: 'Optional target chat/session id or session webhook URL for bot-style integrations. If omitted, uses the integration default target when configured.'
      },
      target_type: {
        type: 'string',
        enum: ['chat_id', 'thread_id', 'open_id', 'user_id', 'union_id', 'email', 'open_conversation_id', 'session_webhook'],
        description: 'Target identifier type for Feishu app-mode sends or DingTalk app/session sends. If omitted, uses the saved integration default target type.'
      },
      robot_code: {
        type: 'string',
        description: 'Optional DingTalk robotCode when sending via openConversationId in App/OpenAPI mode. If omitted, uses the robotCode saved in integration config.'
      },
      integration_id: {
        type: 'string',
        description: 'Specific integration ID to use (optional)'
      }
    },
    required: []
  }
}

function pickStringArg(args: Record<string, unknown>, ...keys: string[]): string | undefined {
  for (const key of keys) {
    const value = args[key]
    if (typeof value === 'string' && value.trim().length > 0) return value
  }
  return undefined
}

async function sendMessageHandler(args: Record<string, unknown>): Promise<string> {
  const content = pickStringArg(args, 'content')
  const type = ((args.type || args.message_type) as IntegrationMessagePayload['type']) || 'text'
  const platform = pickStringArg(args, 'platform')
  const integrationId = pickStringArg(args, 'integration_id', 'integrationId')
  const title = pickStringArg(args, 'title')
  const url = pickStringArg(args, 'url')
  const filePath = pickStringArg(args, 'file_path', 'filePath')
  const fileName = pickStringArg(args, 'file_name', 'fileName')
  const mimeType = pickStringArg(args, 'mime_type', 'mimeType')
  const dataBase64 = pickStringArg(args, 'data_base64', 'dataBase64')
  const targetId = pickStringArg(args, 'target_id', 'targetId')
  const targetType = pickStringArg(args, 'target_type', 'targetType') as IntegrationMessagePayload['targetType'] | undefined
  const robotCode = pickStringArg(args, 'robot_code', 'robotCode')

  if (!content && !url && !filePath && !dataBase64) {
    throw new Error('content, url, file_path, or data_base64 is required')
  }

  const integrations = IntegrationRepo.list()

  let target = integrationId
    ? integrations.find(i => i.id === integrationId)
    : platform
      ? integrations.find(i => i.type === platform && i.isActive)
      : integrations.find(i => i.isActive)

  if (!target) {
    const hint = platform ? `platform "${platform}"` : 'any platform'
    throw new Error(`No active integration found for ${hint}. Please configure an integration first.`)
  }

  logger.info(TAG, `Sending message to ${target.type} (${target.name})`)

  try {
    const payload: IntegrationMessagePayload = {
      type,
      content,
      title,
      url,
      filePath,
      fileName,
      mimeType,
      dataBase64,
      targetId,
      targetType,
      robotCode
    }

    const result = await sendIntegrationMessage(target, payload)
    return result.success
      ? `Message sent to ${target.type} (${target.name}) as ${result.payloadType}`
      : `Failed: ${result.message}`
  } catch (error: any) {
    throw new Error(`Failed to send message: ${error.message}`)
  }
}

export function registerSendMessageTool(): void {
  registerTool(sendMessageDef, sendMessageHandler)
}
