import { createHmac } from 'crypto'
import { WebhookBase, type WebhookResult } from './webhook-base'
import { logger } from '../../../shared/utils/logger'
import type { IntegrationMessagePayload } from '../../../shared/types'

const TAG = 'DingTalk'

/** Supported DingTalk message types */
export type DingTalkMsgType = 'text' | 'markdown'

export function buildDingTalkWebhookPayload(
  input: string | IntegrationMessagePayload,
  defaultTitle = 'GoRabbit'
): Record<string, unknown> {
  const payload: IntegrationMessagePayload = typeof input === 'string'
    ? { type: 'text', content: input }
    : input

  if (payload.type === 'markdown') {
    return {
      msgtype: 'markdown',
      markdown: {
        title: payload.title || defaultTitle,
        text: payload.content || ''
      }
    }
  }

  if (payload.type === 'image') {
    const markdown = [
      payload.title ? `### ${payload.title}` : '',
      payload.url ? `![](${payload.url})` : `> [图片] ${payload.fileName || '未命名图片'}`,
      payload.content || ''
    ].filter(Boolean).join('\n\n')

    return {
      msgtype: 'markdown',
      markdown: {
        title: payload.title || defaultTitle,
        text: markdown
      }
    }
  }

  if (payload.type === 'file') {
    const fileLine = payload.url
      ? `[${payload.fileName || payload.title || '文档'}](${payload.url})`
      : `[文件] ${payload.fileName || payload.title || '未命名文档'}`

    return {
      msgtype: 'markdown',
      markdown: {
        title: payload.title || defaultTitle,
        text: [fileLine, payload.content || ''].filter(Boolean).join('\n\n')
      }
    }
  }

  return {
    msgtype: 'text',
    text: {
      content: payload.content || ''
    }
  }
}

/**
 * DingTalk custom robot webhook implementation.
 *
 * Supports the HMAC-SHA256 signing mode required by DingTalk's security settings.
 * See: https://open.dingtalk.com/document/orgapp/custom-robot-access
 */
export class DingTalkWebhook extends WebhookBase {
  constructor(url: string, secret: string = '') {
    super(url, secret)
  }

  /**
   * Send a message to the DingTalk group via webhook.
   *
   * @param content  The message body text.
   * @param msgType  Message format: 'text' or 'markdown' (default: 'text').
   * @param title    Title for markdown messages (defaults to 'GoRabbit').
   */
  async send(
    content: string,
    msgType: DingTalkMsgType = 'text',
    title: string = 'GoRabbit'
  ): Promise<WebhookResult> {
    return await this.sendMessage({
      type: msgType,
      content,
      title
    })
  }

  async sendMessage(payload: string | IntegrationMessagePayload): Promise<WebhookResult> {
    try {
      const url = this.buildSignedUrl()
      const body = buildDingTalkWebhookPayload(payload)

      const response = await this.postToUrl(url, body)

      // DingTalk returns { errcode: 0, errmsg: 'ok' } on success
      const result = response as { errcode?: number; errmsg?: string }

      if (result.errcode !== 0) {
        const msg = `DingTalk error ${result.errcode}: ${result.errmsg ?? 'Unknown error'}`
        logger.error(TAG, msg)
        return { success: false, message: msg }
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
   * Build the signed webhook URL.
   *
   * When a secret is configured, DingTalk requires a `timestamp` and `sign`
   * parameter appended to the webhook URL.
   */
  private buildSignedUrl(): string {
    if (!this.secret) {
      return this.url
    }

    const timestamp = Date.now()
    const stringToSign = `${timestamp}\n${this.secret}`
    const sign = createHmac('sha256', this.secret)
      .update(stringToSign)
      .digest('base64')

    const encodedSign = encodeURIComponent(sign)
    const separator = this.url.includes('?') ? '&' : '?'
    return `${this.url}${separator}timestamp=${timestamp}&sign=${encodedSign}`
  }

  /**
   * Post the payload to the given URL (which may differ from `this.url`
   * because of the appended signature parameters).
   */
  private async postToUrl(
    url: string,
    body: Record<string, unknown>
  ): Promise<unknown> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), this.timeoutMs)

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal
      })

      const text = await response.text()

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${text.slice(0, 500)}`)
      }

      return JSON.parse(text)
    } catch (error) {
      if ((error as Error).name === 'AbortError') {
        throw new Error(`DingTalk request timed out after ${this.timeoutMs}ms`)
      }
      throw error
    } finally {
      clearTimeout(timer)
    }
  }
}
