import { ipcMain, BrowserWindow } from 'electron'
import { IPC_CHANNELS } from '../../shared/constants/ipc-channels'
import { ConversationRepo, MessageRepo, MemoryRepo, ToolCallRepo, PlanRepo, RoleRepo } from '../database/repositories'
import { createOpenAIProviderV2 } from '../services/ai/openai.provider'
import { createClaudeProviderV2 } from '../services/ai/claude.provider'
import { runAgentLoop } from '../services/ai/agent-loop'
import { detectDispatchIntent, createTaskPlan } from '../services/ai/dispatch-planner'
import { executeTaskPlan } from '../services/ai/dispatch-executor'
import { DispatchRuntimeContext } from '../services/ai/dispatch-context'
import { getToolDefinitions } from '../services/tools/tool-registry'
import { buildSkillRuntimeContext } from '../services/skills/skill-context'
import { getAgentManager } from '../services/agents/agent-manager'
import { WorkflowContext } from '../services/workflow/workflow-context'
import type { APIMessage, ChatRequestOptions, StreamChunkV2, ToolCall } from '../../shared/types'
import { buildChatAttachmentContent } from '../../shared/utils/chat-attachment-content'
import { logger } from '../../shared/utils/logger'
import { getConfig } from '../services/config/store'
import { setDispatchAbortRef } from './dispatch.ipc'
import { buildConversationDefaultModelFields, persistConversationResolvedModel, resolveConversationModel } from '../services/chat/default-model-resolver'
import { generateImages } from '../services/media/image-generation.service'
import { buildTaskPlanRecordMessage } from '../services/chat/chat-record-message'
import {
  buildRuntimeContext,
  getPagedConversationMessages,
  invalidateConversationRuntimeCache,
  scheduleConversationRuntimeOffload,
  cancelConversationRuntimeOffload
} from '../services/chat/chat-runtime.middleware'
import {
  readUploadedImageDataUrl,
  readUploadedFilePreview,
  saveUploadedFileAs,
  selectAndStoreUploadedFiles,
  storeClipboardUploadedFiles,
  storeDroppedUploadedFiles,
  type ClipboardUploadInput
} from '../services/chat/chat-upload.service'

const TAG = 'IPC:Chat'

const abortControllers = new Map<number, AbortController>()

// Pending tool approval callbacks
const pendingApprovals = new Map<string, { resolve: (approved: boolean) => void }>()

// Dynamically estimate execution complexity based on message content
function estimateExecution(userMessage: string): { maxIterations: number; timeout: number } {
  let iterations = 15
  let timeout = 300

  const len = userMessage.length
  if (len > 300) { iterations += 3; timeout += 60 }
  if (len > 800) { iterations += 4; timeout += 120 }
  if (len > 1500) { iterations += 5; timeout += 180 }

  const complexKeywords = ['完整', '全面', '详细', '步骤', '分析', '深入', '综合', '系统', '全部', '所有', 'complete', 'comprehensive', 'detailed', 'analyze', 'thorough']
  const toolKeywords = ['执行', '运行', '安装', '部署', '搜索', '下载', '创建', '生成', '发送', '连接', 'run', 'install', 'deploy', 'search', 'create', 'execute']

  for (const kw of complexKeywords) {
    if (userMessage.toLowerCase().includes(kw.toLowerCase())) { iterations += 2; timeout += 30 }
  }
  for (const kw of toolKeywords) {
    if (userMessage.toLowerCase().includes(kw.toLowerCase())) { iterations += 2; timeout += 40 }
  }

  return {
    maxIterations: Math.min(iterations, 40),
    timeout: Math.min(timeout, 1200)
  }
}

function getAutoOperateExecutionBoost(userMessage: string): { extraIterations: number; extraTimeout: number } {
  const len = userMessage.length
  let extraIterations = 6
  let extraTimeout = 180

  if (len > 1200) {
    extraIterations += 4
    extraTimeout += 180
  } else if (len > 600) {
    extraIterations += 2
    extraTimeout += 120
  }

  return {
    extraIterations: Math.min(extraIterations, 14),
    extraTimeout: Math.min(extraTimeout, 480)
  }
}

const AUTO_OPERATE_SYSTEM_PROMPT = `
[Autonomous execution policy]
- Actively break down complex tasks and continue until verifiable completion.
- Prefer concrete tool operations over generic advice whenever tools are available.
- At each major step, briefly summarize: goal, action, result, and next step.
- If a step fails, attempt a safe fallback path before asking the user.
- Keep outputs concise but include enough evidence for verification.
`

export function registerChatIpc(): void {
  ipcMain.handle(IPC_CHANNELS.CHAT_LIST_CONVERSATIONS, () => {
    return ConversationRepo.list()
  })

  ipcMain.handle(IPC_CHANNELS.CHAT_GET_CONVERSATION, (_event, id: string) => {
    return ConversationRepo.getById(id)
  })

  ipcMain.handle(IPC_CHANNELS.CHAT_CREATE_CONVERSATION, (_event, title?: string, roleId?: string) => {
    return ConversationRepo.create(title || '新对话', roleId, buildConversationDefaultModelFields())
  })

  ipcMain.handle(IPC_CHANNELS.CHAT_DELETE_CONVERSATION, (_event, id: string) => {
    try {
      PlanRepo.deleteByConversation(id)
      MessageRepo.deleteByConversation(id)
      ConversationRepo.delete(id)
      invalidateConversationRuntimeCache(id)
      cancelConversationRuntimeOffload(id)
    } catch (e) {
      logger.error(TAG, 'Failed to delete conversation:', e)
      throw e
    }
  })

  ipcMain.handle(IPC_CHANNELS.CHAT_GET_MESSAGES, (_event, conversationId: string) => {
    return MessageRepo.getByConversation(conversationId)
  })

  ipcMain.handle(
    IPC_CHANNELS.CHAT_GET_MESSAGES_PAGE,
    (_event, conversationId: string, options?: { limit?: number; beforeCreatedAt?: number; beforeId?: string }) => {
      return getPagedConversationMessages(conversationId, options)
    }
  )

  ipcMain.handle(IPC_CHANNELS.CHAT_UPDATE_CONVERSATION_TITLE, (_event, id: string, title: string) => {
    ConversationRepo.update(id, { title })
  })

  ipcMain.handle(IPC_CHANNELS.CHAT_DELETE_MESSAGE, (_event, messageId: string) => {
    MessageRepo.delete(messageId)
    invalidateConversationRuntimeCache()
  })

  ipcMain.handle(IPC_CHANNELS.CHAT_SET_AUTO_OPERATE, (_event, conversationId: string, enabled: boolean) => {
    ConversationRepo.setAutoOperate(conversationId, enabled)
  })

  ipcMain.handle(IPC_CHANNELS.CHAT_UPLOAD_FILE, async (event) => {
    const sender = BrowserWindow.fromWebContents(event.sender)
    if (!sender) return []
    return selectAndStoreUploadedFiles(sender)
  })

  ipcMain.handle(
    IPC_CHANNELS.CHAT_UPLOAD_CLIPBOARD_FILES,
    (_event, files: ClipboardUploadInput[]) => {
      const safeFiles = Array.isArray(files) ? files : []
      return storeClipboardUploadedFiles(safeFiles)
    }
  )

  ipcMain.handle(
    IPC_CHANNELS.CHAT_UPLOAD_DROPPED_FILES,
    (_event, filePaths: string[]) => {
      const safePaths = Array.isArray(filePaths) ? filePaths : []
      return storeDroppedUploadedFiles(safePaths)
    }
  )

  ipcMain.handle(
    IPC_CHANNELS.CHAT_READ_UPLOADED_FILE_PREVIEW,
    (_event, filePath: string, options?: { offset?: number; limit?: number }) => {
      return readUploadedFilePreview(filePath, options)
    }
  )

  ipcMain.handle(
    IPC_CHANNELS.CHAT_READ_UPLOADED_IMAGE_DATA_URL,
    (_event, filePath: string) => {
      return readUploadedImageDataUrl(filePath)
    }
  )

  ipcMain.handle(
    IPC_CHANNELS.CHAT_SAVE_UPLOADED_FILE_AS,
    async (event, filePath: string, suggestedName?: string) => {
      const sender = BrowserWindow.fromWebContents(event.sender)
      if (!sender) {
        throw new Error('No sender window found')
      }
      return saveUploadedFileAs(sender, filePath, suggestedName)
    }
  )

  ipcMain.handle(
    IPC_CHANNELS.CHAT_GENERATE_IMAGE,
    async (event, conversationId: string, prompt: string, providerId?: string, model?: string) => {
      const sender = BrowserWindow.fromWebContents(event.sender)
      if (!sender) {
        throw new Error('No sender window found')
      }

      const normalizedConversationId = String(conversationId || '').trim()
      const normalizedPrompt = String(prompt || '').trim()
      if (!normalizedConversationId) {
        throw new Error('conversationId is required')
      }
      if (!normalizedPrompt) {
        throw new Error('prompt is required')
      }

      const windowId = sender.id
      abortControllers.get(windowId)?.abort()
      const abortController = new AbortController()
      abortControllers.set(windowId, abortController)

      try {
        invalidateConversationRuntimeCache(normalizedConversationId)
        MessageRepo.create({
          conversationId: normalizedConversationId,
          role: 'user',
          content: `生图需求\n${normalizedPrompt}`,
          createdAt: Date.now()
        })
        scheduleConversationRuntimeOffload(normalizedConversationId)

        const result = await generateImages({
          conversationId: normalizedConversationId,
          providerId,
          chatModel: model,
          prompt: normalizedPrompt,
          signal: abortController.signal
        })

        const summaryLines = [
          `已为你生成 ${result.files.length} 张图片，可直接在聊天区预览或下载。`,
          `供应商: ${result.provider.name}`,
          `模型: ${result.model}`,
          `提示词: ${normalizedPrompt}`
        ]
        if (result.revisedPrompt && result.revisedPrompt !== normalizedPrompt) {
          summaryLines.push(`模型优化后的提示词: ${result.revisedPrompt}`)
        }

        MessageRepo.create({
          conversationId: normalizedConversationId,
          role: 'assistant',
          content: buildChatAttachmentContent(summaryLines.join('\n'), result.files),
          model: result.model,
          createdAt: Date.now()
        })
        invalidateConversationRuntimeCache(normalizedConversationId)
        scheduleConversationRuntimeOffload(normalizedConversationId)
      } finally {
        abortControllers.delete(windowId)
      }
    }
  )

  ipcMain.handle(IPC_CHANNELS.CHAT_STOP_GENERATION, (event) => {
    const windowId = BrowserWindow.fromWebContents(event.sender)?.id ?? 0
    const ctrl = abortControllers.get(windowId)
    if (ctrl) {
      ctrl.abort()
      abortControllers.delete(windowId)
      logger.info(TAG, 'Generation stopped by user')
    }
  })

  // Tool approval handlers
  ipcMain.handle(IPC_CHANNELS.TOOL_APPROVE, (_event, toolCallId: string) => {
    const pending = pendingApprovals.get(toolCallId)
    if (pending) {
      pending.resolve(true)
      pendingApprovals.delete(toolCallId)
    }
  })

  ipcMain.handle(IPC_CHANNELS.TOOL_DENY, (_event, toolCallId: string) => {
    const pending = pendingApprovals.get(toolCallId)
    if (pending) {
      pending.resolve(false)
      pendingApprovals.delete(toolCallId)
    }
  })

  ipcMain.handle(
    IPC_CHANNELS.CHAT_SEND_MESSAGE,
    async (event, conversationId: string, content: string, providerId?: string, model?: string, options?: ChatRequestOptions) => {
      logger.info(TAG, 'sendMessage', conversationId)

      const sender = BrowserWindow.fromWebContents(event.sender)
      if (!sender) {
        logger.error(TAG, 'No sender window found')
        return
      }
      const windowId = sender.id

      // Share sender reference for workflow tool trigger
      WorkflowContext.setSender(sender)

      // Save user message
      invalidateConversationRuntimeCache(conversationId)
      MessageRepo.create({
        conversationId,
        role: 'user',
        content,
        createdAt: Date.now()
      })
      scheduleConversationRuntimeOffload(conversationId)

      // Runtime middleware: keep only a bounded context window for inference
      const runtimeContext = buildRuntimeContext(conversationId)
      const dbMessages = runtimeContext.messages
      const totalMessageCount = runtimeContext.totalMessages
      if (runtimeContext.droppedMessages > 0) {
        logger.info(
          TAG,
          `Context window applied: kept=${runtimeContext.includedMessages}, dropped=${runtimeContext.droppedMessages}`
        )
      }

      // Get memory context
      let memoryContext = ''
      try {
        const relevantMemories = MemoryRepo.getRuntimeContext(10)

        if (relevantMemories.length > 0) {
          memoryContext = '\n\n[Related memories]\n' +
            relevantMemories.map(m => `- ${m.key}: ${m.content}`).join('\n')
        }
      } catch (e) {
        logger.warn(TAG, 'Failed to load memory context', e)
      }

      // Collect enabled skill system prompts
      let skillPrompts = ''
      try {
        skillPrompts = buildSkillRuntimeContext(content)
      } catch (e) {
        logger.warn(TAG, 'Failed to load skill prompts', e)
      }

      const resolvedModel = resolveConversationModel({
        conversationId,
        providerId,
        model
      })

      if (!resolvedModel) {
        logger.warn(TAG, 'No available provider found for conversation:', conversationId)
        sender.webContents.send(IPC_CHANNELS.CHAT_STREAM_ERROR, '未配置AI模型，请先在模型配置页面添加并启用')
        sender.webContents.send(IPC_CHANNELS.CHAT_STREAM_END)
        return
      }

      const { provider, modelName } = resolvedModel
      persistConversationResolvedModel(conversationId, resolvedModel)

      if (!provider.apiKey && provider.type !== 'ollama') {
        sender.webContents.send(IPC_CHANNELS.CHAT_STREAM_ERROR, `供应商 "${provider.name}" 未设置 API Key`)
        sender.webContents.send(IPC_CHANNELS.CHAT_STREAM_END)
        return
      }

      logger.info(
        TAG,
        `Using provider: ${provider.name} (${provider.type}), model: ${modelName}, source: ${resolvedModel.source}, baseUrl: ${provider.baseUrl}`
      )

      // Select provider (V2 with tool support)
      const streamProvider = provider.type === 'claude'
        ? createClaudeProviderV2(provider.baseUrl, provider.apiKey)
        : createOpenAIProviderV2(provider.baseUrl, provider.apiKey)

      // ---- Agent Dispatch Detection ----
      try {
        const agentManager = getAgentManager()
        const allAgents = agentManager.listAgents()
        const { shouldDispatch, mentionedAgents } = detectDispatchIntent(content, allAgents, {
          agentMode: options?.agentMode,
          selectedAgentIds: options?.selectedAgentIds
        })

        if (shouldDispatch && allAgents.filter(a => a.isEnabled).length > 0) {
          logger.info(TAG, `Dispatch detected: mentioned=${mentionedAgents.length} agents`)

          const plan = await createTaskPlan(
              content,
              conversationId,
              allAgents,
              mentionedAgents,
              streamProvider,
              modelName,
              {
                agentMode: options?.agentMode,
                selectedAgentIds: options?.selectedAgentIds
              }
            )

          if (plan.steps.length > 0) {
            // Persist plan to DB before execution
            PlanRepo.create(plan)

            // Execute the dispatch plan
            const dispatchCtrl = new AbortController()
            abortControllers.set(windowId, dispatchCtrl)
            setDispatchAbortRef(() => dispatchCtrl.abort())

            await executeTaskPlan({
              plan,
              conversationId,
              provider: streamProvider,
              model: modelName,
              sender,
              signal: dispatchCtrl.signal
            })

            abortControllers.delete(windowId)

            try {
              MessageRepo.create({
                conversationId,
                role: 'assistant',
                content: buildTaskPlanRecordMessage(plan),
                model: modelName,
                createdAt: Date.now()
              })
              invalidateConversationRuntimeCache(conversationId)
              scheduleConversationRuntimeOffload(conversationId)
            } catch (error) {
              logger.warn(TAG, 'Failed to persist task execution record to chat history', error)
            }

            sender.webContents.send(IPC_CHANNELS.CHAT_STREAM_END)
            return
          }
        }
      } catch (e) {
        logger.warn(TAG, 'Dispatch detection failed, falling back to normal flow:', e)
      }

      // Check if auto-operate is enabled for this conversation
      const convRecord = ConversationRepo.getById(conversationId)
      const isAutoOperate = convRecord?.autoOperate === true
      const maxPermissionMode = Boolean(getConfig('maxPermissionMode'))
      const bypassApproval = isAutoOperate || maxPermissionMode
      const autoOperateSystemPrompt = bypassApproval ? AUTO_OPERATE_SYSTEM_PROMPT : ''

      let rolePrompt = ''
      try {
        const activeRoleId = options?.roleId || convRecord?.roleId
        if (activeRoleId) {
          const role = RoleRepo.getById(activeRoleId)
          if (role?.systemPrompt) {
            rolePrompt = `\n\n[Role: ${role.name}]\n${role.systemPrompt}`
          }
        }
      } catch (e) {
        logger.warn(TAG, 'Failed to load role prompt', e)
      }

      // Prepare messages for API
      const apiMessages: APIMessage[] = dbMessages.map(m => {
        const msg: APIMessage = {
          role: m.role,
          content: m.role === 'system'
            ? m.content + rolePrompt + memoryContext + skillPrompts + autoOperateSystemPrompt
            : m.content
        }
        if (m.tool_calls) msg.tool_calls = m.tool_calls
        if (m.tool_call_id) msg.tool_call_id = m.tool_call_id
        if (m.name) msg.name = m.name
        return msg
      })

      // If no system message, add a default one
      const botName = getConfig('botName') || 'GoRabbit'
      const orchestrationPrompt = (options?.orchestrationMode || options?.agentMode === 'auto' || options?.agentMode === 'decade')
        ? `\n\n[工作流编排模式已激活] 对于复杂任务，优先使用以下工具：\n- workflow_list: 查看所有可用工作流\n- workflow_create: 从描述自动创建工作流（步骤序列）\n- workflow_trigger: 触发并运行已有工作流\n- plan_query: 查询当前调度计划状态\n对于多步骤任务，主动思考是否可以将其编排为工作流，并使用 workflow_create 创建，然后用 workflow_trigger 运行。`
        : ''
      const imagePrompt = '\n\n[图片生成] 当用户明确要求生成图片、海报、插画、封面、商品图或宣传图时，优先调用 image_generate 工具，并在生成后简要说明结果与可继续修改的方向。'
      const systemPromptTail = rolePrompt + memoryContext + skillPrompts + orchestrationPrompt + imagePrompt + autoOperateSystemPrompt
      if (!apiMessages.find(m => m.role === 'system')) {
        apiMessages.unshift({
          role: 'system',
          content: `你是 ${botName}，一个友好、专业的 AI 助手。你可以使用工具来执行操作、获取信息和帮助用户完成任务。` + systemPromptTail
        })
      }

      // Record how many messages we're sending into the loop,
      // so we can correctly slice out only the NEW messages afterwards.
      const initialMessageCount = apiMessages.length

      // Create abort controller per window
      abortControllers.get(windowId)?.abort()
      const abortController = new AbortController()
      abortControllers.set(windowId, abortController)

      // Get available tools
      const tools = getToolDefinitions()

      // Track tool names for audit logging
      const toolCallNameMap = new Map<string, string>()

      try {
        DispatchRuntimeContext.set({
          conversationId,
          sender,
          provider: streamProvider,
          model: modelName
        })

        // Estimate execution complexity from message content
        const estimated = estimateExecution(content)
        const userTimeout = (getConfig('agentTimeout') as number | undefined) ?? 300
        const userMaxIter = (getConfig('agentMaxIterations') as number | undefined) ?? 20
        const baseTimeout = Math.max(estimated.timeout, userTimeout)
        const baseMaxIter = Math.max(estimated.maxIterations, userMaxIter)
        const autoBoost = bypassApproval ? getAutoOperateExecutionBoost(content) : { extraIterations: 0, extraTimeout: 0 }
        const finalTimeout = Math.min(
          baseTimeout + autoBoost.extraTimeout,
          bypassApproval ? 1800 : 1200
        )
        const finalMaxIter = Math.min(
          baseMaxIter + autoBoost.extraIterations,
          bypassApproval ? 56 : 40
        )
        logger.info(
          TAG,
          `Estimated: maxIterations=${finalMaxIter}, timeout=${finalTimeout}s, autoOperate=${isAutoOperate}, maxPermissionMode=${maxPermissionMode}`
        )

        // Run the agent loop
        const result = await runAgentLoop({
          messages: apiMessages,
          model: modelName,
          provider: streamProvider,
          tools,
          signal: abortController.signal,
          maxIterations: finalMaxIter,
          timeout: finalTimeout,
          onChunk: (chunk: StreamChunkV2) => {
            // Log chunk type for debugging
            if (chunk.type === 'text') {
              logger.info(TAG, `Sending text chunk to renderer, length: ${chunk.content.length}`)
            } else {
              logger.info(TAG, `Sending ${chunk.type} chunk to renderer`)
            }
            sender.webContents.send(IPC_CHANNELS.CHAT_STREAM_CHUNK, chunk)

            // Track tool call names for audit
            if (chunk.type === 'tool_call') {
              toolCallNameMap.set(chunk.toolCall.id, chunk.toolCall.name)
            }

            // Record tool results to audit log
            if (chunk.type === 'tool_result') {
              const toolName = toolCallNameMap.get(chunk.result.toolCallId) || 'unknown'
              ToolCallRepo.create({
                conversationId,
                toolName,
                arguments: '{}',
                status: chunk.result.success ? 'completed' : 'failed',
                output: chunk.result.output || undefined,
                error: chunk.result.error || undefined,
                durationMs: chunk.result.durationMs,
                createdAt: Date.now()
              })
            }
          },
          permissionChecker: bypassApproval
            ? async () => true
            : async (toolCall: ToolCall) => {
            // Send approval request to frontend
            sender.webContents.send(IPC_CHANNELS.TOOL_CALL_EVENT, {
              toolCallId: toolCall.id,
              toolName: toolCall.name,
              status: 'pending',
              arguments: toolCall.arguments
            })

            // Wait for user response
            return new Promise<boolean>((resolve) => {
              pendingApprovals.set(toolCall.id, { resolve })
              // Auto-deny after 60 seconds
              setTimeout(() => {
                if (pendingApprovals.has(toolCall.id)) {
                  pendingApprovals.delete(toolCall.id)
                  resolve(false)
                }
              }, 60_000)
            })
          }
        })

        // Save ONLY the new messages from the agent loop to the database.
        // Use initialMessageCount (not dbMessages.length) because we may have
        // prepended a system message that wasn't in the DB.
        const newMessages = result.messages.slice(initialMessageCount)
        logger.info(TAG, `Agent loop done. Total iterations: ${result.totalIterations}, new messages: ${newMessages.length}`)
        for (const msg of newMessages) {
          MessageRepo.create({
            conversationId,
            role: msg.role,
            content: msg.content,
            toolCalls: msg.tool_calls,
            toolCallId: msg.tool_call_id,
            toolName: msg.name,
            model: msg.role === 'assistant' ? modelName : undefined,
            createdAt: Date.now()
          })
        }
        invalidateConversationRuntimeCache(conversationId)
        scheduleConversationRuntimeOffload(conversationId)

        sender.webContents.send(IPC_CHANNELS.CHAT_STREAM_END)

        // Update conversation title if it's the first exchange
        const conv = ConversationRepo.getById(conversationId)
        if (conv && conv.title === '新对话' && totalMessageCount <= 2) {
          const title = content.slice(0, 30) + (content.length > 30 ? '...' : '')
          ConversationRepo.update(conversationId, { title })
        }
      } catch (error: any) {
        if (error.name === 'AbortError') {
          sender.webContents.send(IPC_CHANNELS.CHAT_STREAM_END)
        } else {
          const errorMsg = error.message || '生成失败'
          logger.error(TAG, 'Stream error:', errorMsg)

          // Always try to fallback to default model on any error
          logger.warn(TAG, `Model connection error detected, attempting fallback to default model`)

          // Try to get default model (without explicit providerId/model)
          const fallbackModel = resolveConversationModel({ conversationId })

          if (fallbackModel &&
              (fallbackModel.provider.id !== provider.id || fallbackModel.modelName !== modelName)) {
            logger.info(TAG, `Retrying with fallback model: ${fallbackModel.provider.name} / ${fallbackModel.modelName}`)

            sender.webContents.send(IPC_CHANNELS.CHAT_STREAM_CHUNK,
              `\n\n[系统提示：原模型连接失败，已自动切换到默认模型 ${fallbackModel.provider.name} / ${fallbackModel.modelName}]\n\n`)

            // Create fallback provider
            const fallbackProvider = fallbackModel.provider.type === 'claude'
              ? createClaudeProviderV2(fallbackModel.provider.baseUrl, fallbackModel.provider.apiKey)
              : createOpenAIProviderV2(fallbackModel.provider.baseUrl, fallbackModel.provider.apiKey)

            // Retry with fallback model
            try {
              const fallbackResult = await runAgentLoop({
                messages: apiMessages,
                model: fallbackModel.modelName,
                streamProvider: fallbackProvider,
                tools: toolDefinitions,
                onChunk: (chunk: string) => {
                  sender.webContents.send(IPC_CHANNELS.CHAT_STREAM_CHUNK, chunk)
                },
                onToolCall: async (toolCall: ToolCall) => {
                  sender.webContents.send(IPC_CHANNELS.CHAT_TOOL_CALL, toolCall)
                  if (!bypassApproval) {
                    return new Promise<boolean>((resolve) => {
                      pendingApprovals.set(toolCall.id, { resolve })
                    })
                  }
                  return true
                },
                onToolResult: (toolCall: ToolCall, result: string) => {
                  sender.webContents.send(IPC_CHANNELS.CHAT_TOOL_RESULT, { toolCall, result })
                },
                signal: abortController.signal,
                maxIterations: executionParams.maxIterations,
                timeout: executionParams.timeout
              })

              // Save all messages from fallback attempt
              for (const msg of fallbackResult.messages) {
                MessageRepo.create({
                  conversationId,
                  role: msg.role,
                  content: msg.content,
                  toolCalls: msg.tool_calls,
                  toolCallId: msg.tool_call_id,
                  toolName: msg.name,
                  model: msg.role === 'assistant' ? fallbackModel.modelName : undefined,
                  createdAt: Date.now()
                })
              }
              invalidateConversationRuntimeCache(conversationId)
              scheduleConversationRuntimeOffload(conversationId)

              sender.webContents.send(IPC_CHANNELS.CHAT_STREAM_END)

              // Update conversation title if needed
              const conv = ConversationRepo.getById(conversationId)
              if (conv && conv.title === '新对话' && totalMessageCount <= 2) {
                const title = content.slice(0, 30) + (content.length > 30 ? '...' : '')
                ConversationRepo.update(conversationId, { title })
              }

              // Successfully recovered, exit without error
              DispatchRuntimeContext.clear()
              abortControllers.delete(windowId)
              return
            } catch (fallbackError: any) {
              logger.error(TAG, 'Fallback model also failed:', fallbackError.message)
              sender.webContents.send(IPC_CHANNELS.CHAT_STREAM_ERROR,
                `原模型和默认模型均连接失败：${fallbackError.message || '生成失败'}`)
              sender.webContents.send(IPC_CHANNELS.CHAT_STREAM_END)
              DispatchRuntimeContext.clear()
              abortControllers.delete(windowId)
              return
            }
          }

          sender.webContents.send(IPC_CHANNELS.CHAT_STREAM_ERROR, errorMsg)
          sender.webContents.send(IPC_CHANNELS.CHAT_STREAM_END)
        }
      } finally {
        DispatchRuntimeContext.clear()
        abortControllers.delete(windowId)
      }
    }
  )
}
