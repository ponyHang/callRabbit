import { ipcMain, BrowserWindow } from 'electron'
import { IPC_CHANNELS } from '../../shared/constants/ipc-channels'
import { getWorkflowManager } from '../services/workflow/workflow-manager'
import { executeWorkflow } from '../services/workflow/workflow-executor'
import { WorkflowRunRepo } from '../database/repositories/workflow-run.repository'
import type { Workflow } from '../../shared/types'
import { logger } from '../../shared/utils/logger'

const TAG = 'IPC:Workflow'

export function registerWorkflowIpc(): void {
  ipcMain.handle(IPC_CHANNELS.WORKFLOW_LIST, () => {
    return getWorkflowManager().listWorkflows()
  })

  ipcMain.handle(IPC_CHANNELS.WORKFLOW_GET, (_event, id: string) => {
    return getWorkflowManager().getWorkflow(id)
  })

  ipcMain.handle(IPC_CHANNELS.WORKFLOW_CREATE, (_event, data: Omit<Workflow, 'id' | 'createdAt' | 'updatedAt'>) => {
    logger.info(TAG, 'create', data.name)
    return getWorkflowManager().createWorkflow(data)
  })

  ipcMain.handle(IPC_CHANNELS.WORKFLOW_UPDATE, (_event, workflow: Workflow) => {
    logger.info(TAG, 'update', workflow.id)
    getWorkflowManager().updateWorkflow(workflow)
  })

  ipcMain.handle(IPC_CHANNELS.WORKFLOW_DELETE, (_event, id: string) => {
    logger.info(TAG, 'delete', id)
    getWorkflowManager().deleteWorkflow(id)
  })

  ipcMain.handle(IPC_CHANNELS.WORKFLOW_TRIGGER, async (event, id: string, inputs?: Record<string, string>) => {
    const workflow = getWorkflowManager().getWorkflow(id)
    if (!workflow) return { success: false, output: '工作流不存在' }
    if (!workflow.isEnabled) return { success: false, output: '工作流已禁用' }

    const sender = BrowserWindow.fromWebContents(event.sender)
    if (!sender) return { success: false, output: '无法获取窗口' }

    logger.info(TAG, 'trigger', id)
    return await executeWorkflow(workflow, sender, inputs)
  })

  ipcMain.handle(IPC_CHANNELS.WORKFLOW_RUN_LIST, (_event, workflowId?: string) => {
    if (workflowId) {
      return WorkflowRunRepo.listByWorkflow(workflowId)
    }
    return WorkflowRunRepo.listAll()
  })

  ipcMain.handle(IPC_CHANNELS.WORKFLOW_RUN_CLEAR, () => {
    WorkflowRunRepo.deleteAll()
  })
}
