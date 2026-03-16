import { spawn, type ChildProcessWithoutNullStreams } from 'child_process'
import type { McpServerConfig } from '../../../shared/types'
import { logger } from '../../../shared/utils/logger'

const TAG = 'McpClient'
const REQUEST_TIMEOUT_MS = 25_000
const MCP_PROTOCOL_VERSION = '2025-03-26'

interface JsonRpcRequest {
  jsonrpc: '2.0'
  id?: string | number
  method: string
  params?: Record<string, unknown>
}

interface JsonRpcResponse {
  jsonrpc: '2.0'
  id?: string | number
  result?: any
  error?: {
    code: number
    message: string
    data?: unknown
  }
}

interface McpToolDescriptor {
  name: string
  description?: string
  inputSchema?: Record<string, unknown>
}

function resolveLaunchCommand(server: McpServerConfig): { command: string; args: string[] } {
  if (server.sourceType === 'npm') {
    if (!server.packageName) {
      throw new Error(`MCP server "${server.name}" 缺少 packageName`)
    }
    return {
      command: process.platform === 'win32' ? 'npx.cmd' : 'npx',
      args: ['-y', server.packageName, ...server.args]
    }
  }

  if (!server.command) {
    throw new Error(`MCP server "${server.name}" 缺少 command`)
  }

  return {
    command: server.command,
    args: [...server.args]
  }
}

function formatRpcError(error?: JsonRpcResponse['error']): string {
  if (!error) return 'Unknown MCP error'
  return error.data ? `${error.message} (${JSON.stringify(error.data)})` : error.message
}

export class McpStdioClient {
  private child: ChildProcessWithoutNullStreams | null = null
  private initialized = false
  private starting: Promise<void> | null = null
  private buffer = ''
  private nextId = 1
  private pending = new Map<
    string | number,
    {
      resolve: (value: any) => void
      reject: (error: Error) => void
      timer: NodeJS.Timeout
    }
  >()

  constructor(private readonly server: McpServerConfig) {}

  async ensureStarted(): Promise<void> {
    if (this.child && this.initialized) return
    if (this.starting) return this.starting

    this.starting = this.start()
    try {
      await this.starting
    } finally {
      this.starting = null
    }
  }

  async listTools(): Promise<McpToolDescriptor[]> {
    await this.ensureStarted()
    const result = await this.request('tools/list', {})
    return Array.isArray(result?.tools) ? result.tools : []
  }

  async callTool(name: string, args: Record<string, unknown>): Promise<any> {
    await this.ensureStarted()
    return this.request('tools/call', {
      name,
      arguments: args
    })
  }

  stop(reason = 'MCP client stopped'): void {
    const pendingEntries = Array.from(this.pending.values())
    this.pending.clear()
    pendingEntries.forEach(entry => {
      clearTimeout(entry.timer)
      entry.reject(new Error(reason))
    })

    if (this.child) {
      this.child.removeAllListeners()
      this.child.stdout.removeAllListeners()
      this.child.stderr.removeAllListeners()
      this.child.kill()
    }

    this.child = null
    this.initialized = false
    this.buffer = ''
  }

  private async start(): Promise<void> {
    const { command, args } = resolveLaunchCommand(this.server)
    logger.info(TAG, `Starting MCP server ${this.server.id}: ${command} ${args.join(' ')}`)

    this.child = spawn(command, args, {
      stdio: 'pipe',
      env: {
        ...process.env,
        ...this.server.env
      },
      windowsHide: true,
      shell: false
    })

    this.child.stdout.setEncoding('utf8')
    this.child.stderr.setEncoding('utf8')
    this.child.stdout.on('data', (chunk: string) => this.handleStdout(chunk))
    this.child.stderr.on('data', (chunk: string) => {
      const stderr = chunk.trim()
      if (stderr) {
        logger.warn(TAG, `[${this.server.id}] stderr: ${stderr}`)
      }
    })
    this.child.on('error', (error) => {
      logger.error(TAG, `MCP server ${this.server.id} process error:`, error)
      this.stop(error.message || `MCP server ${this.server.name} failed to start`)
    })
    this.child.on('exit', (code, signal) => {
      logger.warn(TAG, `MCP server ${this.server.id} exited: code=${code}, signal=${signal}`)
      this.stop(`MCP server ${this.server.name} 已退出`)
    })

    await this.request('initialize', {
      protocolVersion: MCP_PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: {
        name: 'GoRabbit',
        version: '1.0.0'
      }
    })

    this.notify('notifications/initialized', {})
    this.initialized = true
  }

  private handleStdout(chunk: string): void {
    this.buffer += chunk
    const parts = this.buffer.split(/\r?\n/)
    this.buffer = parts.pop() || ''

    for (const part of parts) {
      const line = part.trim()
      if (!line) continue

      try {
        const payload = JSON.parse(line) as JsonRpcRequest & JsonRpcResponse
        this.handleMessage(payload)
      } catch (error) {
        logger.warn(TAG, `Failed to parse MCP line from ${this.server.id}: ${line}`)
      }
    }
  }

  private handleMessage(message: JsonRpcRequest & JsonRpcResponse): void {
    if (message.id !== undefined && (Object.prototype.hasOwnProperty.call(message, 'result') || message.error)) {
      const pending = this.pending.get(message.id)
      if (!pending) return
      this.pending.delete(message.id)
      clearTimeout(pending.timer)
      if (message.error) {
        pending.reject(new Error(formatRpcError(message.error)))
      } else {
        pending.resolve(message.result)
      }
      return
    }

    if (!message.method || message.id === undefined) {
      return
    }

    if (message.method === 'ping') {
      this.send({
        jsonrpc: '2.0',
        id: message.id,
        result: {}
      } as JsonRpcResponse)
      return
    }

    this.send({
      jsonrpc: '2.0',
      id: message.id,
      error: {
        code: -32601,
        message: `Method not supported by GoRabbit MCP client: ${message.method}`
      }
    } as JsonRpcResponse)
  }

  private request(method: string, params: Record<string, unknown>): Promise<any> {
    if (!this.child) {
      throw new Error(`MCP server ${this.server.name} is not running`)
    }

    const id = `${this.server.id}:${this.nextId++}`

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`MCP request timed out: ${method}`))
      }, REQUEST_TIMEOUT_MS)

      this.pending.set(id, { resolve, reject, timer })
      this.send({
        jsonrpc: '2.0',
        id,
        method,
        params
      })
    })
  }

  private notify(method: string, params: Record<string, unknown>): void {
    if (!this.child) return
    this.send({
      jsonrpc: '2.0',
      method,
      params
    })
  }

  private send(payload: JsonRpcRequest | JsonRpcResponse): void {
    if (!this.child) {
      throw new Error(`MCP server ${this.server.name} is not running`)
    }
    this.child.stdin.write(`${JSON.stringify(payload)}\n`)
  }
}

export type { McpToolDescriptor }

