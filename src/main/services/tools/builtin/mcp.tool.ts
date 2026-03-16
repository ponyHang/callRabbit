import { registerTool } from '../tool-registry'
import { getMcpManager } from '../../mcp/mcp-manager'
import { logger } from '../../../../shared/utils/logger'

const TAG = 'McpTools'

export function registerMcpManagementTools(): void {
  registerTool(
    {
      name: 'mcp_server_list',
      description: 'List installed MCP servers and the MCP tools they expose to chat.',
      category: 'system',
      parameters: {
        type: 'object',
        properties: {},
        additionalProperties: false
      }
    },
    async () => {
      const servers = getMcpManager().listServers()
      if (servers.length === 0) {
        return 'No MCP servers installed.'
      }

      return servers.map(server => {
        const source = server.sourceType === 'npm'
          ? `npm:${server.packageName || 'unknown'}`
          : `cmd:${server.command || 'unknown'}`
        const tools = server.tools?.map(tool => `  - ${tool.registeredToolName}`).join('\n') || '  - (no tools loaded)'
        return [
          `- ${server.name} [${server.status || 'unknown'}] ${source}`,
          tools
        ].join('\n')
      }).join('\n')
    }
  )

  registerTool(
    {
      name: 'mcp_server_install',
      description: 'Install or register an MCP server from npm or a local command so chat can call its tools.',
      category: 'system',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Display name for this MCP server.' },
          sourceType: { type: 'string', enum: ['npm', 'command'] },
          packageName: { type: 'string', description: 'NPM package name when sourceType=npm.' },
          command: { type: 'string', description: 'Executable command when sourceType=command.' },
          description: { type: 'string' },
          args: {
            type: 'array',
            items: { type: 'string' },
            description: 'Optional launch arguments.'
          },
          env: {
            type: 'object',
            description: 'Optional environment variables.',
            additionalProperties: { type: 'string' }
          }
        },
        required: ['name', 'sourceType'],
        additionalProperties: false
      }
    },
    async (args) => {
      const server = await getMcpManager().installServer({
        name: String(args.name || ''),
        sourceType: args.sourceType === 'command' ? 'command' : 'npm',
        packageName: typeof args.packageName === 'string' ? args.packageName : undefined,
        command: typeof args.command === 'string' ? args.command : undefined,
        description: typeof args.description === 'string' ? args.description : undefined,
        args: Array.isArray(args.args) ? args.args.filter(item => typeof item === 'string') as string[] : [],
        env: typeof args.env === 'object' && args.env
          ? Object.entries(args.env as Record<string, unknown>).reduce<Record<string, string>>((acc, [key, value]) => {
            if (typeof value === 'string') {
              acc[key] = value
            }
            return acc
          }, {})
          : {}
      })

      return `MCP server installed: ${server.name}\nStatus: ${server.status || 'unknown'}\nTools: ${server.tools?.map(tool => tool.registeredToolName).join(', ') || 'none'}`
    }
  )

  registerTool(
    {
      name: 'mcp_server_refresh',
      description: 'Reconnect to an installed MCP server and refresh its exposed tools.',
      category: 'system',
      parameters: {
        type: 'object',
        properties: {
          serverId: { type: 'string', description: 'MCP server id returned by mcp_server_list.' }
        },
        required: ['serverId'],
        additionalProperties: false
      }
    },
    async (args) => {
      const server = await getMcpManager().refreshServer(String(args.serverId || ''))
      return `MCP server refreshed: ${server.name}\nStatus: ${server.status || 'unknown'}\nTools: ${server.tools?.map(tool => tool.registeredToolName).join(', ') || 'none'}`
    }
  )

  registerTool(
    {
      name: 'mcp_server_remove',
      description: 'Remove an installed MCP server and unregister its tools from chat.',
      category: 'system',
      parameters: {
        type: 'object',
        properties: {
          serverId: { type: 'string', description: 'MCP server id returned by mcp_server_list.' }
        },
        required: ['serverId'],
        additionalProperties: false
      }
    },
    async (args) => {
      getMcpManager().deleteServer(String(args.serverId || ''))
      return `MCP server removed: ${String(args.serverId || '')}`
    }
  )

  logger.info(TAG, 'MCP management tools registered')
}
