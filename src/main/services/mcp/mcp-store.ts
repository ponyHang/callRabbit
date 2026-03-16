import Store from 'electron-store'
import type { McpServerConfig } from '../../../shared/types'

interface McpStoreSchema {
  servers: McpServerConfig[]
}

const store = new Store<McpStoreSchema>({
  name: 'gorabbit-mcp',
  defaults: {
    servers: []
  }
})

function cloneServer(server: McpServerConfig): McpServerConfig {
  return {
    ...server,
    args: [...server.args],
    env: { ...server.env },
    tools: server.tools?.map(tool => ({ ...tool, inputSchema: { ...tool.inputSchema } }))
  }
}

export function listStoredMcpServers(): McpServerConfig[] {
  return (store.get('servers') || []).map(cloneServer)
}

export function getStoredMcpServer(id: string): McpServerConfig | undefined {
  return listStoredMcpServers().find(server => server.id === id)
}

export function saveStoredMcpServer(server: McpServerConfig): McpServerConfig {
  const servers = listStoredMcpServers()
  const index = servers.findIndex(item => item.id === server.id)
  if (index >= 0) {
    servers[index] = cloneServer(server)
  } else {
    servers.push(cloneServer(server))
  }
  store.set('servers', servers)
  return cloneServer(server)
}

export function deleteStoredMcpServer(id: string): void {
  store.set(
    'servers',
    listStoredMcpServers().filter(server => server.id !== id)
  )
}

