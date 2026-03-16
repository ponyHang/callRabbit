import { ipcMain } from 'electron'
import { IPC_CHANNELS } from '../../shared/constants/ipc-channels'
import { PlanRepo } from '../database/repositories/plan.repository'
import { logger } from '../../shared/utils/logger'

const TAG = 'IPC:Dispatch'

// Reference to the current abort controller — set by chat.ipc.ts
let abortRef: (() => void) | null = null

export function setDispatchAbortRef(fn: () => void): void {
  abortRef = fn
}

export function registerDispatchIpc(): void {
  ipcMain.handle(IPC_CHANNELS.DISPATCH_LIST, (_event, conversationId: string) => {
    logger.info(TAG, 'list', conversationId)
    return PlanRepo.getByConversation(conversationId)
  })

  ipcMain.handle(IPC_CHANNELS.DISPATCH_LIST_ALL, () => {
    return PlanRepo.listAll()
  })

  ipcMain.handle(IPC_CHANNELS.DISPATCH_GET, (_event, id: string) => {
    return PlanRepo.getById(id)
  })

  ipcMain.handle(IPC_CHANNELS.DISPATCH_CANCEL, (_event, planId: string) => {
    logger.info(TAG, 'cancel', planId)
    // Abort the current execution
    if (abortRef) {
      abortRef()
    }
    // Update plan status in DB
    const plan = PlanRepo.getById(planId)
    if (plan) {
      const updatedSteps = plan.steps.map(s =>
        s.status === 'pending' || s.status === 'running'
          ? { ...s, status: 'cancelled' as const }
          : s
      )
      PlanRepo.update(planId, { status: 'cancelled', steps: updatedSteps, completedAt: Date.now() })
    }
    return { success: true }
  })
}
