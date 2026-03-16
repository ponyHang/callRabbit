import { ipcMain } from 'electron'
import { IPC_CHANNELS } from '../../shared/constants/ipc-channels'
import { getToolDefinitions } from '../services/tools/tool-registry'
import { ToolCallRepo } from '../database/repositories'
import {
  getPermissionConfig,
  setGlobalMode,
  setToolOverride,
  removeToolOverride,
  setCategoryDefault
} from '../services/tools/permission-manager'
import type { PermissionMode, ToolCategory } from '../../shared/types'

export function registerToolIpc(): void {
  ipcMain.handle(IPC_CHANNELS.TOOL_LIST_AVAILABLE, () => {
    return getToolDefinitions()
  })

  ipcMain.handle(IPC_CHANNELS.TOOL_GET_HISTORY, (_event, conversationId?: string) => {
    if (conversationId) {
      return ToolCallRepo.getByConversation(conversationId)
    }
    return ToolCallRepo.getRecent(50)
  })

  // Permission management
  ipcMain.handle(IPC_CHANNELS.PERMISSION_GET_CONFIG, () => {
    return getPermissionConfig()
  })

  ipcMain.handle(IPC_CHANNELS.PERMISSION_SET_GLOBAL_MODE, (_event, mode: PermissionMode) => {
    setGlobalMode(mode)
  })

  ipcMain.handle(
    IPC_CHANNELS.PERMISSION_SET_RULE,
    (_event, rule: { toolName?: string; category?: string; mode: PermissionMode }) => {
      if (rule.toolName) {
        setToolOverride(rule.toolName, rule.mode)
      } else if (rule.category) {
        setCategoryDefault(rule.category as ToolCategory, rule.mode)
      }
    }
  )

  ipcMain.handle(IPC_CHANNELS.PERMISSION_DELETE_RULE, (_event, toolName: string) => {
    removeToolOverride(toolName)
  })
}
