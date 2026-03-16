import { ipcMain } from 'electron'
import { IPC_CHANNELS } from '../../shared/constants/ipc-channels'
import { triggerLearningNow, getLearningStatus } from '../services/learning/self-learning'
import { logger } from '../../shared/utils/logger'

const TAG = 'IPC:Learning'

export function registerLearningIpc(): void {
  ipcMain.handle(IPC_CHANNELS.LEARNING_TRIGGER, async () => {
    logger.info(TAG, 'Learning trigger requested via IPC')
    await triggerLearningNow()
  })

  ipcMain.handle(IPC_CHANNELS.LEARNING_STATUS, () => {
    return getLearningStatus()
  })
}
