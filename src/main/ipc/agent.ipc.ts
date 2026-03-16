/**
 * Agent IPC Handlers
 */

import { ipcMain } from 'electron'
import { IPC_CHANNELS } from '../../shared/constants/ipc-channels'
import { getAgentManager } from '../services/agents/agent-manager'
import { fetchCombinedAgentList, installAgentPackage, uninstallAgentPackage, installAgentPackageFromSource } from '../services/agents/agents-hub'
import type { AgentHubPackage } from '../services/agents/agents-hub'
import type { Agent } from '../../shared/types'

export function registerAgentIpc(): void {
  ipcMain.handle(IPC_CHANNELS.AGENT_LIST, () => {
    return getAgentManager().listAgents()
  })

  ipcMain.handle(IPC_CHANNELS.AGENT_GET, (_event, id: string) => {
    return getAgentManager().getAgent(id) || null
  })

  ipcMain.handle(IPC_CHANNELS.AGENT_ENABLE, (_event, id: string) => {
    getAgentManager().enableAgent(id)
  })

  ipcMain.handle(IPC_CHANNELS.AGENT_DISABLE, (_event, id: string) => {
    getAgentManager().disableAgent(id)
  })

  ipcMain.handle(IPC_CHANNELS.AGENT_RELOAD, () => {
    getAgentManager().reloadAll()
  })

  ipcMain.handle(IPC_CHANNELS.AGENT_CREATE, (_event, data: Omit<Agent, 'id' | 'createdAt' | 'updatedAt'>) => {
    return getAgentManager().createAgent(data)
  })

  ipcMain.handle(IPC_CHANNELS.AGENT_UPDATE, (_event, agent: Agent) => {
    getAgentManager().updateAgent(agent)
  })

  ipcMain.handle(IPC_CHANNELS.AGENT_DELETE, (_event, id: string) => {
    getAgentManager().deleteAgent(id)
  })

  // Agent Hub handlers
  ipcMain.handle(IPC_CHANNELS.AGENT_HUB_LIST, async () => {
    return fetchCombinedAgentList()
  })

  ipcMain.handle(IPC_CHANNELS.AGENT_HUB_INSTALL, async (_event, pkg: AgentHubPackage) => {
    return installAgentPackage(pkg)
  })

  ipcMain.handle(IPC_CHANNELS.AGENT_HUB_INSTALL_FROM_SOURCE, async (_event, source: string) => {
    return installAgentPackageFromSource(source)
  })

  ipcMain.handle(IPC_CHANNELS.AGENT_HUB_UNINSTALL, async (_event, pkgId: string) => {
    return uninstallAgentPackage(pkgId)
  })
}
