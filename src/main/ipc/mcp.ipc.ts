import { ipcMain } from 'electron'
import { IPC_CHANNELS } from '../../shared/constants/ipc-channels'
import type { McpServerInstallInput } from '../../shared/types'
import { getMcpManager } from '../services/mcp/mcp-manager'

export function registerMcpIpc(): void {
  ipcMain.handle(IPC_CHANNELS.MCP_LIST, () => {
    return getMcpManager().listServers()
  })

  ipcMain.handle(IPC_CHANNELS.MCP_INSTALL, async (_event, input: McpServerInstallInput) => {
    return getMcpManager().installServer(input)
  })

  ipcMain.handle(IPC_CHANNELS.MCP_DELETE, (_event, id: string) => {
    getMcpManager().deleteServer(id)
  })

  ipcMain.handle(IPC_CHANNELS.MCP_REFRESH, async (_event, id: string) => {
    return getMcpManager().refreshServer(id)
  })
}

