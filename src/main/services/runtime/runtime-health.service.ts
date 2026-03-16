import { ensureActiveIntegrationBotsHealthy, stopAllActiveIntegrationBots } from '../../ipc/integration.ipc'
import { IntegrationRepo } from '../../database/repositories'
import { getDingTalkBotManager } from '../integrations/dingtalk-bot-manager'
import { logger } from '../../../shared/utils/logger'

const TAG = 'RuntimeHealth'
const HEALTH_CHECK_INTERVAL_MS = 60_000

let healthTimer: ReturnType<typeof setInterval> | null = null

function hasActiveDingTalkIntegrationBot(): boolean {
  return IntegrationRepo.list().some(item =>
    item.isActive
    && item.type === 'dingtalk'
    && !!item.secret
    && !!item.webhookUrl
    && !item.webhookUrl.startsWith('http')
  )
}

async function runHealthChecks(): Promise<void> {
  try {
    const manager = getDingTalkBotManager()
    if (hasActiveDingTalkIntegrationBot()) {
      const state = manager.getState()
      if (state.status === 'running' || state.status === 'connecting' || state.status === 'error') {
        await manager.stop('已切换到集成机器人托管')
      }
    } else {
      await manager.ensureRunning()
    }
  } catch (error) {
    logger.warn(TAG, 'DingTalk runtime health check failed:', error)
  }

  try {
    await ensureActiveIntegrationBotsHealthy()
  } catch (error) {
    logger.warn(TAG, 'Integration bot health check failed:', error)
  }
}

export function startRuntimeHealthMonitor(): void {
  if (healthTimer) return

  logger.info(TAG, `Runtime health monitor started (${HEALTH_CHECK_INTERVAL_MS}ms)`) 
  void runHealthChecks()
  healthTimer = setInterval(() => {
    void runHealthChecks()
  }, HEALTH_CHECK_INTERVAL_MS)
}

export async function stopRuntimeHealthMonitor(reason = '应用退出'): Promise<void> {
  if (healthTimer) {
    clearInterval(healthTimer)
    healthTimer = null
  }

  try {
    await getDingTalkBotManager().stop(reason)
  } catch (error) {
    logger.warn(TAG, 'Failed to stop DingTalk runtime monitor target:', error)
  }

  stopAllActiveIntegrationBots()
}
