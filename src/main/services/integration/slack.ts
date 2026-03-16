import { WebhookBase } from './webhook-base'

interface WebhookResult {
  success: boolean
  message: string
}

export class SlackWebhook extends WebhookBase {
  async send(content: string): Promise<WebhookResult> {
    try {
      const response = await fetch(this.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: content
        }),
        signal: AbortSignal.timeout(this.timeoutMs)
      })

      if (!response.ok) {
        const errorText = await response.text()
        return { success: false, message: `Slack webhook error ${response.status}: ${errorText.slice(0, 200)}` }
      }

      return { success: true, message: 'Message sent to Slack' }
    } catch (error: any) {
      return { success: false, message: error.message || 'Failed to send Slack message' }
    }
  }

  async test(): Promise<WebhookResult> {
    return this.send('🐰 GoRabbit 测试消息 - Slack 连接成功！')
  }
}
