import { v4 as uuidv4 } from 'uuid'
import type { McpServerConfig, McpServerInstallInput, McpToolInfo } from '../../../shared/types'
import { logger } from '../../../shared/utils/logger'
import { registerTool, unregisterTool } from '../tools/tool-registry'
import { deleteStoredMcpServer, getStoredMcpServer, listStoredMcpServers, saveStoredMcpServer } from './mcp-store'
import { McpStdioClient, type McpToolDescriptor } from './mcp-client'

const TAG = 'McpManager'

interface RegisteredMcpToolBinding {
  serverId: string
  mcpToolName: string
}

function sanitizeId(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-|-$/g, '') || `mcp-${Date.now()}`
}

function buildRegisteredToolName(server: McpServerConfig, toolName: string): string {
  const serverKey = sanitizeId(server.name || server.id)
  const toolKey = sanitizeId(toolName)
  return `mcp.${serverKey}.${toolKey}`
}

function formatMcpCallResult(result: any): string {
  const blocks: string[] = []

  if (Array.isArray(result?.content)) {
    for (const item of result.content) {
      if (item?.type === 'text' && typeof item.text === 'string') {
        blocks.push(item.text)
        continue
      }

      if (item?.type === 'image') {
        blocks.push(`[MCP image result: ${item.mimeType || 'unknown'}]`)
        continue
      }

      if (item) {
        blocks.push(JSON.stringify(item, null, 2))
      }
    }
  }

  if (result?.structuredContent) {
    blocks.push(`Structured content:\n${JSON.stringify(result.structuredContent, null, 2)}`)
  }

  if (blocks.length === 0) {
    blocks.push(JSON.stringify(result, null, 2))
  }

  const formatted = blocks.join('\n\n').trim()
  if (result?.isError) {
    throw new Error(formatted || 'MCP tool returned an error')
  }

  return formatted || 'MCP tool executed successfully.'
}

class McpManager {
  private clients = new Map<string, McpStdioClient>()
  private registeredTools = new Map<string, RegisteredMcpToolBinding>()
  private loadingPromise: Promise<void> | null = null

  async initialize(): Promise<void> {
    if (this.loadingPromise) {
      return this.loadingPromise
    }

    this.loadingPromise = (async () => {
      const servers = listStoredMcpServers().filter(server => server.enabled)
      for (const server of servers) {
        try {
          await this.refreshServer(server.id)
        } catch (error) {
          logger.warn(TAG, `Failed to initialize MCP server ${server.id}:`, error)
        }
      }
    })()

    try {
      await this.loadingPromise
    } finally {
      this.loadingPromise = null
    }
  }

  listServers(): McpServerConfig[] {
    return listStoredMcpServers()
  }

  async installServer(input: McpServerInstallInput): Promise<McpServerConfig> {
    const now = Date.now()
    const name = input.name.trim()
    if (!name) {
      throw new Error('MCP 名称不能为空')
    }

    if (input.sourceType === 'npm' && !input.packageName?.trim()) {
      throw new Error('NPM 模式必须填写包名')
    }

    if (input.sourceType === 'command' && !input.command?.trim()) {
      throw new Error('命令模式必须填写 command')
    }

    const id = `${input.sourceType}:${sanitizeId(name)}-${uuidv4().slice(0, 8)}`
    const server: McpServerConfig = {
      id,
      name,
      description: input.description?.trim() || undefined,
      sourceType: input.sourceType,
      transport: input.transport || 'stdio',
      packageName: input.packageName?.trim() || undefined,
      command: input.command?.trim() || undefined,
      args: input.args ? [...input.args] : [],
      env: input.env ? { ...input.env } : {},
      enabled: input.enabled !== false,
      status: 'connecting',
      toolCount: 0,
      tools: [],
      createdAt: now,
      updatedAt: now
    }

    saveStoredMcpServer(server)
    return this.refreshServer(server.id)
  }

  async refreshServer(id: string): Promise<McpServerConfig> {
    const server = getStoredMcpServer(id)
    if (!server) {
      throw new Error(`未找到 MCP：${id}`)
    }

    this.unregisterServerTools(id)
    this.stopClient(id)

    const connectingServer = saveStoredMcpServer({
      ...server,
      status: 'connecting',
      lastError: undefined,
      updatedAt: Date.now()
    })

    try {
      const client = new McpStdioClient(connectingServer)
      this.clients.set(id, client)

      const tools = await client.listTools()
      const registeredTools = this.registerServerTools(connectingServer, tools)

      return saveStoredMcpServer({
        ...connectingServer,
        status: 'ready',
        toolCount: registeredTools.length,
        tools: registeredTools,
        lastError: undefined,
        updatedAt: Date.now()
      })
    } catch (error: any) {
      logger.error(TAG, `Failed to refresh MCP server ${id}:`, error)
      this.stopClient(id)
      return saveStoredMcpServer({
        ...connectingServer,
        status: 'error',
        lastError: error?.message || 'Unknown MCP error',
        toolCount: 0,
        tools: [],
        updatedAt: Date.now()
      })
    }
  }

  deleteServer(id: string): void {
    this.unregisterServerTools(id)
    this.stopClient(id)
    deleteStoredMcpServer(id)
  }

  private stopClient(id: string): void {
    const client = this.clients.get(id)
    if (!client) return
    client.stop()
    this.clients.delete(id)
  }

  private unregisterServerTools(serverId: string): void {
    const toolNames = Array.from(this.registeredTools.entries())
      .filter(([, binding]) => binding.serverId === serverId)
      .map(([toolName]) => toolName)

    for (const toolName of toolNames) {
      unregisterTool(toolName)
      this.registeredTools.delete(toolName)
    }
  }

  private registerServerTools(server: McpServerConfig, tools: McpToolDescriptor[]): McpToolInfo[] {
    return tools.map(tool => {
      const registeredToolName = buildRegisteredToolName(server, tool.name)
      const inputSchema = (tool.inputSchema && typeof tool.inputSchema === 'object')
        ? tool.inputSchema
        : { type: 'object', properties: {} }

      registerTool(
        {
          name: registeredToolName,
          description: `[MCP/${server.name}] ${tool.description || tool.name}`,
          category: 'custom',
          parameters: inputSchema
        },
        async (args) => {
          let client = this.clients.get(server.id)
          if (!client) {
            await this.refreshServer(server.id)
            client = this.clients.get(server.id)
          }
          if (!client) {
            throw new Error(`MCP server unavailable: ${server.name}`)
          }
          const result = await client.callTool(tool.name, args)
          return formatMcpCallResult(result)
        }
      )

      this.registeredTools.set(registeredToolName, {
        serverId: server.id,
        mcpToolName: tool.name
      })

      return {
        name: tool.name,
        description: tool.description || '',
        inputSchema,
        registeredToolName
      }
    })
  }
}

let instance: McpManager | null = null

export async function initMcpManager(): Promise<McpManager> {
  if (!instance) {
    instance = new McpManager()
  }
  await instance.initialize()
  return instance
}

export function getMcpManager(): McpManager {
  if (!instance) {
    instance = new McpManager()
  }
  return instance
}

