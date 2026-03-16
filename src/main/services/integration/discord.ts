import { WebhookBase } from './webhook-base'

interface WebhookResult {
  success: boolean
  message: string
}

export class DiscordWebhook extends WebhookBase {
  async send(content: string): Promise<WebhookResult> {
    try {
      const response = await fetch(this.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content
        }),
        signal: AbortSignal.timeout(this.timeoutMs)
      })

      // Discord returns 204 No Content on success
      if (response.status === 204 || response.ok) {
        return { success: true, message: 'Message sent to Discord' }
      }

      const errorText = await response.text()
      return { success: false, message: `Discord webhook error ${response.status}: ${errorText.slice(0, 200)}` }
    } catch (error: any) {
      return { success: false, message: error.message || 'Failed to send Discord message' }
    }
  }

  async test(): Promise<WebhookResult> {
    return this.send('🐰 GoRabbit 测试消息 - Discord 连接成功！')
  }
}
