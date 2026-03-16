import { WebhookBase } from './webhook-base'

interface WebhookResult {
  success: boolean
  message: string
}

export class TelegramWebhook extends WebhookBase {
  // For Telegram: url = chat_id, secret = bot_token
  async send(content: string): Promise<WebhookResult> {
    const chatId = this.url
    const botToken = this.secret
    const apiUrl = `https://api.telegram.org/bot${botToken}/sendMessage`

    try {
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: content,
          parse_mode: 'Markdown'
        }),
        signal: AbortSignal.timeout(this.timeoutMs)
      })

      if (!response.ok) {
        const errorText = await response.text()
        return { success: false, message: `Telegram API error ${response.status}: ${errorText.slice(0, 200)}` }
      }

      const data = await response.json() as { ok: boolean; description?: string }
      if (!data.ok) {
        return { success: false, message: data.description || 'Telegram API returned not ok' }
      }

      return { success: true, message: 'Message sent to Telegram' }
    } catch (error: any) {
      return { success: false, message: error.message || 'Failed to send Telegram message' }
    }
  }

  async test(): Promise<WebhookResult> {
    return this.send('🐰 GoRabbit 测试消息 - Telegram 连接成功！')
  }
}
