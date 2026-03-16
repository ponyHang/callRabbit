import { ipcMain } from 'electron'
import { getDingTalkBotManager } from '../services/integrations/dingtalk-bot-manager'

const CHANNELS = {
  status: 'dingtalk-bot/status',
  start: 'dingtalk-bot/start',
  stop: 'dingtalk-bot/stop',
  restart: 'dingtalk-bot/restart'
} as const

export function registerDingTalkBotIpc(): void {
  ipcMain.handle(CHANNELS.status, () => {
    return getDingTalkBotManager().getState()
  })

  ipcMain.handle(CHANNELS.start, async () => {
    return await getDingTalkBotManager().start()
  })

  ipcMain.handle(CHANNELS.stop, async (_event, reason?: string) => {
    return await getDingTalkBotManager().stop(reason || '来自 UI 的停止请求')
  })

  ipcMain.handle(CHANNELS.restart, async () => {
    return await getDingTalkBotManager().restart()
  })
}

