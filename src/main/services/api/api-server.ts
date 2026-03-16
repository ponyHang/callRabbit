/**
 * GoRabbit HTTP API Server
 *
 * Provides REST API endpoints for external applications to control GoRabbit
 */

import { createServer, IncomingMessage, ServerResponse } from 'http'
import { ConversationRepo, MessageRepo } from '../../database/repositories'
import { logger } from '../../../shared/utils/logger'

const TAG = 'APIServer'

interface APIServerConfig {
  port: number
  apiKey: string
  enabled: boolean
}

let server: ReturnType<typeof createServer> | null = null
let currentConfig: APIServerConfig | null = null

export function startAPIServer(config: APIServerConfig): void {
  if (server) {
    logger.warn(TAG, 'API server already running')
    return
  }

  if (!config.enabled) {
    logger.info(TAG, 'API server is disabled')
    return
  }

  currentConfig = config

  server = createServer((req, res) => {
    handleRequest(req, res, config.apiKey)
  })

  server.listen(config.port, () => {
    logger.info(TAG, `API server started on port ${config.port}`)
  })

  server.on('error', (error: any) => {
    logger.error(TAG, 'API server error:', error)
  })
}

export function stopAPIServer(): void {
  if (!server) return

  server.close(() => {
    logger.info(TAG, 'API server stopped')
  })
  server = null
  currentConfig = null
}

export function getAPIServerConfig(): APIServerConfig | null {
  return currentConfig
}

export function isAPIServerRunning(): boolean {
  return server !== null
}

async function handleRequest(
  req: IncomingMessage,
  res: ServerResponse,
  apiKey: string
): Promise<void> {
  // CORS headers
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')

  if (req.method === 'OPTIONS') {
    res.writeHead(200)
    res.end()
    return
  }

  // Auth check
  const authHeader = req.headers.authorization
  if (!authHeader || authHeader !== `Bearer ${apiKey}`) {
    sendJSON(res, 401, { error: 'Unauthorized' })
    return
  }

  const url = req.url || '/'
  const method = req.method || 'GET'

  try {
    if (method === 'POST' && url === '/api/chat') {
      await handleChatRequest(req, res)
    } else if (method === 'GET' && url === '/api/conversations') {
      await handleListConversations(req, res)
    } else if (method === 'GET' && url.startsWith('/api/conversations/')) {
      await handleGetConversation(req, res, url)
    } else if (method === 'GET' && url === '/api/health') {
      sendJSON(res, 200, { status: 'ok', timestamp: Date.now() })
    } else {
      sendJSON(res, 404, { error: 'Not found' })
    }
  } catch (error: any) {
    logger.error(TAG, 'Request handler error:', error)
    sendJSON(res, 500, { error: error.message || 'Internal server error' })
  }
}

async function handleChatRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const body = await readBody(req)
  const { message, conversationId, providerId, model } = body

  if (!message || typeof message !== 'string') {
    sendJSON(res, 400, { error: 'Missing or invalid message field' })
    return
  }

  // Get or create conversation
  let convId = conversationId
  if (!convId) {
    const conv = ConversationRepo.create('API对话')
    convId = conv.id
  } else {
    const existing = ConversationRepo.getById(convId)
    if (!existing) {
      sendJSON(res, 404, { error: 'Conversation not found' })
      return
    }
  }

  // Create user message
  MessageRepo.create({
    conversationId: convId,
    role: 'user',
    content: message,
    createdAt: Date.now()
  })

  // Import chat handler dependencies
  const { createOpenAIProviderV2 } = require('../../ai/openai.provider')
  const { createClaudeProviderV2 } = require('../../ai/claude.provider')
  const { runAgentLoop } = require('../../ai/agent-loop')
  const { resolveConversationModel } = require('../../chat/default-model-resolver')
  const { buildRuntimeContext } = require('../../chat/chat-runtime.middleware')
  const { getToolDefinitions } = require('../../tools/tool-registry')

  try {
    // Resolve model
    const resolvedModel = resolveConversationModel({
      conversationId: convId,
      providerId,
      model
    })

    if (!resolvedModel) {
      sendJSON(res, 500, { error: 'No model available' })
      return
    }

    const { provider, modelName } = resolvedModel

    // Create provider
    const streamProvider = provider.type === 'claude'
      ? createClaudeProviderV2(provider.baseUrl, provider.apiKey)
      : createOpenAIProviderV2(provider.baseUrl, provider.apiKey)

    // Build context
    const runtimeContext = buildRuntimeContext(convId)
    const toolDefinitions = getToolDefinitions()

    // Run agent loop
    const result = await runAgentLoop({
      messages: runtimeContext.messages,
      model: modelName,
      provider: streamProvider,
      tools: toolDefinitions,
      maxIterations: 10,
      timeout: 120
    })

    // Save assistant messages
    const assistantMessages = result.messages.filter(msg => msg.role === 'assistant')
    for (const msg of assistantMessages) {
      MessageRepo.create({
        conversationId: convId,
        role: 'assistant',
        content: msg.content,
        model: modelName,
        createdAt: Date.now()
      })
    }

    const lastAssistant = assistantMessages[assistantMessages.length - 1]
    const response = lastAssistant?.content || '无响应'

    sendJSON(res, 200, {
      conversationId: convId,
      response,
      timestamp: Date.now()
    })
  } catch (error: any) {
    logger.error(TAG, 'Chat API error:', error)
    sendJSON(res, 500, { error: error.message || 'Chat failed' })
  }
}

async function handleListConversations(_req: IncomingMessage, res: ServerResponse): Promise<void> {
  const conversations = ConversationRepo.list()
  sendJSON(res, 200, {
    conversations: conversations.map(conv => ({
      id: conv.id,
      title: conv.title,
      createdAt: conv.createdAt,
      updatedAt: conv.updatedAt
    }))
  })
}

async function handleGetConversation(_req: IncomingMessage, res: ServerResponse, url: string): Promise<void> {
  const id = url.split('/').pop()
  if (!id) {
    sendJSON(res, 400, { error: 'Invalid conversation ID' })
    return
  }

  const conversation = ConversationRepo.getById(id)
  if (!conversation) {
    sendJSON(res, 404, { error: 'Conversation not found' })
    return
  }

  const messages = MessageRepo.getByConversationId(id)
  sendJSON(res, 200, {
    conversation: {
      id: conversation.id,
      title: conversation.title,
      createdAt: conversation.createdAt,
      updatedAt: conversation.updatedAt
    },
    messages: messages.map(msg => ({
      id: msg.id,
      role: msg.role,
      content: msg.content,
      createdAt: msg.createdAt
    }))
  })
}

function sendJSON(res: ServerResponse, status: number, data: any): void {
  res.writeHead(status, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify(data))
}

async function readBody(req: IncomingMessage): Promise<any> {
  return new Promise((resolve, reject) => {
    let body = ''
    req.on('data', chunk => {
      body += chunk.toString()
    })
    req.on('end', () => {
      try {
        resolve(JSON.parse(body))
      } catch (error) {
        reject(new Error('Invalid JSON'))
      }
    })
    req.on('error', reject)
  })
}
