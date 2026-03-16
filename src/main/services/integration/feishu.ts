import { createHmac } from 'crypto'
import { WebhookBase, type WebhookResult } from './webhook-base'
import { logger } from '../../../shared/utils/logger'
import type { IntegrationMessagePayload } from '../../../shared/types'

const TAG = 'Feishu'

/**
 * Feishu (Lark) custom bot webhook implementation.
 *
 * Supports signature verification as documented at:
 * https://open.feishu.cn/document/client-docs/bot-v3/add-custom-bot
 */
export class FeishuWebhook extends WebhookBase {
  constructor(url: string, secret: string = '') {
    super(url, secret)
  }

  /**
   * Send a text message to the Feishu group via webhook.
   *
   * @param content The message text to send.
   */
  async send(content: string): Promise<WebhookResult> {
    return await this.sendMessage({ type: 'text', content })
  }

  async sendMessage(payload: string | IntegrationMessagePayload): Promise<WebhookResult> {
    try {
      const timestamp = Math.floor(Date.now() / 1000).toString()
      const body = this.buildPayload(payload, timestamp)

      const response = (await this.post(body)) as {
        code?: number
        msg?: string
        StatusCode?: number
        StatusMessage?: string
      }

      // Feishu returns { code: 0, msg: 'success' } on success
      const code = response.code ?? response.StatusCode
      const msg = response.msg ?? response.StatusMessage

      if (code !== 0) {
        const errorMsg = `Feishu error ${code}: ${msg ?? 'Unknown error'}`
        logger.error(TAG, errorMsg)
        return { success: false, message: errorMsg }
      }

      logger.info(TAG, 'Message sent successfully')
      return { success: true, message: 'Message sent' }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      logger.error(TAG, 'Failed to send message:', msg)
      return { success: false, message: msg }
    }
  }

  /**
   * Build the Feishu message payload with optional signature.
   *
   * When a secret is configured, Feishu requires a `timestamp` and `sign`
   * field in the top-level payload body.
   */
  private buildPayload(
    input: string | IntegrationMessagePayload,
    timestamp: string
  ): Record<string, unknown> {
    const message: IntegrationMessagePayload = typeof input === 'string' ? { type: 'text', content: input } : input
    const text = buildWebhookFallbackText(message)
    const payload: Record<string, unknown> = {
      msg_type: 'text',
      content: {
        text
      }
    }

    if (this.secret) {
      const sign = this.computeSign(timestamp)
      payload.timestamp = timestamp
      payload.sign = sign
    }

    return payload
  }

  /**
   * Compute the Feishu signature.
   *
   * Formula: Base64(HMAC-SHA256(secret, timestamp + "\n" + secret))
   */
  private computeSign(timestamp: string): string {
    const stringToSign = `${timestamp}\n${this.secret}`
    return createHmac('sha256', this.secret)
      .update(stringToSign)
      .digest('base64')
  }
}

function buildWebhookFallbackText(payload: IntegrationMessagePayload): string {
  if (payload.type === 'text' || payload.type === 'markdown') {
    return payload.content || ''
  }

  if (payload.type === 'image') {
    return [payload.title || '图片', payload.url || payload.fileName || '[二进制图片]', payload.content || '']
      .filter(Boolean)
      .join('\n')
  }

  return [payload.title || payload.fileName || '文件', payload.url || '[二进制文件]', payload.content || '']
    .filter(Boolean)
    .join('\n')
}
