import { IntegrationRepo } from '../../database/repositories'
import type { Integration } from '../../../shared/types'
import type { DingTalkBotClient } from './dingtalk-bot'
import type { FeishuBotClient } from './feishu-bot'

export type ActiveIntegrationBot = DingTalkBotClient | FeishuBotClient
export type ActiveIntegrationBotStatus = 'stopped' | 'connecting' | 'running' | 'error' | 'unconfigured'

export interface IntegrationBotRuntimeSnapshot {
  integrationId: string
  name: string
  type: Integration['type']
  isActive: boolean
  isConfigured: boolean
  runtimeStatus: ActiveIntegrationBotStatus
  lastHeartbeat: number
}

export const activeIntegrationBots = new Map<string, ActiveIntegrationBot>()

export function getIntegrationBotRuntimeSnapshot(): IntegrationBotRuntimeSnapshot[] {
  return IntegrationRepo.list()
    .filter(item => item.type === 'dingtalk' || item.type === 'feishu')
    .map(integration => {
      const bot = activeIntegrationBots.get(integration.id)
      const isConfigured = Boolean(
        integration.secret
        && integration.webhookUrl
        && !integration.webhookUrl.startsWith('http')
      )

      return {
        integrationId: integration.id,
        name: integration.name,
        type: integration.type,
        isActive: integration.isActive,
        isConfigured,
        runtimeStatus: bot
          ? bot.getStatus()
          : isConfigured && integration.isActive
            ? 'stopped'
            : 'unconfigured',
        lastHeartbeat: bot?.getLastHeartbeat() ?? 0
      }
    })
}
