import {
  ConversationRepo,
  IntegrationRepo,
  MemoryRepo,
  MessageRepo,
  PlanRepo
} from '../../database/repositories'
import { createClaudeProviderV2 } from '../ai/claude.provider'
import { createOpenAIProviderV2 } from '../ai/openai.provider'
import { createTaskPlan, detectDispatchIntent } from '../ai/dispatch-planner'
import { executeTaskPlan } from '../ai/dispatch-executor'
import { runAgentLoop } from '../ai/agent-loop'
import { DispatchRuntimeContext } from '../ai/dispatch-context'
import { resolveExecutionSettings } from '../ai/execution-settings'
import { getAgentManager } from '../agents/agent-manager'
import { getConfig } from '../config/store'
import { buildSkillRuntimeContext } from '../skills/skill-context'
import {
  buildRuntimeContext,
  invalidateConversationRuntimeCache,
  scheduleConversationRuntimeOffload
} from './chat-runtime.middleware'
import type {
  Agent,
  APIMessage,
  ExternalConversationContentItem,
  ExternalConversationPayload,
  ExternalConversationReply,
  Integration,
  TaskPlan
} from '../../../shared/types'
import { logger } from '../../../shared/utils/logger'
import { tryHandleExternalCommand } from './external-command-router'
import { EXTERNAL_IM_AUTO_OPERATE_PROMPT, getExternalImToolDefinitions } from './external-im-tool-policy'
import { buildConversationDefaultModelFields, persistConversationResolvedModel, resolveConversationModel } from './default-model-resolver'

const TAG = 'ExternalChatBridge'
const EXTERNAL_PROGRESS_THROTTLE_MS = 1_500

const sessionMapping = new Map<string, string>()

export interface ExternalChatRouteOptions {
  onProgress?: (message: string) => Promise<void> | void
}

export async function routeExternalMessageToChat(
  payload: ExternalConversationPayload,
  options: ExternalChatRouteOptions = {}
): Promise<ExternalConversationReply> {
  const progress = createExternalProgressReporter(options.onProgress)
  const userRequest = buildUserMessage(payload.contents)

  try {
    const integration = payload.integrationId ? IntegrationRepo.getById(payload.integrationId) : undefined
    const integrationName = integration?.name || getPlatformLabel(payload.platform)
    const localConversationId = ensureLocalConversation(payload, integrationName)

    invalidateConversationRuntimeCache(localConversationId)
    MessageRepo.create({
      conversationId: localConversationId,
      role: 'user',
      content: userRequest,
      createdAt: Date.now()
    })
    scheduleConversationRuntimeOffload(localConversationId)

    const commandReply = await tryHandleExternalCommand(payload, localConversationId)
    if (commandReply) {
      const commandText = (commandReply.replyText || '').trim()
      if (commandText) {
        MessageRepo.create({
          conversationId: localConversationId,
          role: 'assistant',
          content: sanitizeReply(commandText),
          createdAt: Date.now()
        })
      }
      invalidateConversationRuntimeCache(localConversationId)
      scheduleConversationRuntimeOffload(localConversationId)
      return {
        ...commandReply,
        conversationId: localConversationId
      }
    }

    await progress.send('已收到消息，正在分析任务…', { force: true })

    const resolvedModel = resolveConversationModel({ conversationId: localConversationId })
    if (!resolvedModel) {
      const fallback = '当前未配置可用模型，请先在 GoRabbit 中启用一个模型提供商。'
      MessageRepo.create({
        conversationId: localConversationId,
        role: 'assistant',
        content: fallback,
        createdAt: Date.now()
      })
      invalidateConversationRuntimeCache(localConversationId)
      return { replyText: fallback, conversationId: localConversationId }
    }

    const { provider, modelName } = resolvedModel
    persistConversationResolvedModel(localConversationId, resolvedModel)
    await progress.send(`已开始处理，当前模型：${provider.name} / ${modelName}`)

    const boundAgent = resolveBoundAgent(integration)
    const streamProvider = provider.type === 'claude'
      ? createClaudeProviderV2(provider.baseUrl, provider.apiKey)
      : createOpenAIProviderV2(provider.baseUrl, provider.apiKey)

    const allAgents = getAgentManager().listAgents()
    const { shouldDispatch, mentionedAgents } = detectDispatchIntent(userRequest, allAgents, {
      agentMode: 'auto'
    })

    if (shouldDispatch && allAgents.some(agent => agent.isEnabled)) {
      logger.info(TAG, `External dispatch detected: mentioned=${mentionedAgents.length} agents`)
      await progress.send('已识别为多步骤任务，正在规划执行步骤…', { force: true })
      const plan = await createTaskPlan(
        userRequest,
        localConversationId,
        allAgents,
        mentionedAgents,
        streamProvider,
        modelName,
        { agentMode: 'auto' }
      )

      if (plan.steps.length > 0) {
        PlanRepo.create(plan)
        await progress.send(buildExternalDispatchStartProgress(plan), { force: true })
        await executeTaskPlan({
          plan,
          conversationId: localConversationId,
          provider: streamProvider,
          model: modelName,
          sender: null,
          onProgress: (message) => progress.send(message, { force: true })
        })

        const dispatchSummary = buildExternalDispatchSummary(plan)
        MessageRepo.create({
          conversationId: localConversationId,
          role: 'assistant',
          content: dispatchSummary,
          model: modelName,
          createdAt: Date.now()
        })
        invalidateConversationRuntimeCache(localConversationId)
        scheduleConversationRuntimeOffload(localConversationId)

        return {
          replyText: dispatchSummary,
          conversationId: localConversationId
        }
      }
    }

    const runtimeContext = buildRuntimeContext(localConversationId)
    const memoryContext = buildMemoryContext()
    const skillPrompts = buildSkillRuntimeContext(userRequest)
    const agentPrompt = buildAgentPrompt(boundAgent)
    const systemPrompt = `${buildSystemPrompt(payload, integrationName)}${agentPrompt}${memoryContext}${skillPrompts}${EXTERNAL_IM_AUTO_OPERATE_PROMPT}`

    const apiMessages: APIMessage[] = runtimeContext.messages.map(message => ({
      ...message,
      content: message.role === 'system'
        ? `${message.content}${memoryContext}${skillPrompts}${agentPrompt}${EXTERNAL_IM_AUTO_OPERATE_PROMPT}`
        : message.content
    }))

    if (!apiMessages.find(item => item.role === 'system')) {
      apiMessages.unshift({
        role: 'system',
        content: systemPrompt
      })
    }

    const maxPermissionMode = Boolean(getConfig('maxPermissionMode'))
    const tools = getExternalImToolDefinitions(maxPermissionMode)
    const toolModeEnabled = tools.length > 0
    const executionSettings = resolveExecutionSettings({
      timeout: boundAgent?.timeout ?? (maxPermissionMode ? 180 : toolModeEnabled ? 120 : 60),
      maxIterations: boundAgent?.maxIterations ?? (maxPermissionMode ? 12 : toolModeEnabled ? 8 : 5),
      maxTimeout: 1800,
      maxMaxIterations: 56
    })

    let reply = ''
    let result: Awaited<ReturnType<typeof runAgentLoop>>

    DispatchRuntimeContext.set({
      conversationId: localConversationId,
      provider: streamProvider,
      model: modelName,
      sender: null
    })

    try {
      result = await runAgentLoop({
        messages: apiMessages,
        model: modelName,
        provider: streamProvider,
        tools,
        onChunk: (chunk) => {
          if (chunk.type === 'text') {
            reply += chunk.content
            return
          }

          if (chunk.type === 'tool_call') {
            const toolName = chunk.toolCall.name || 'unknown'
            if (chunk.status === 'running') {
              void progress.send(`正在执行工具：${toolName}`)
            } else if (chunk.status === 'completed') {
              void progress.send(`工具已完成：${toolName}`)
            } else if (chunk.status === 'failed' || chunk.status === 'denied') {
              void progress.send(`工具执行异常：${toolName}`, { force: true })
            }
            return
          }

          if (chunk.type === 'error' && chunk.error) {
            void progress.send(`处理中遇到问题：${truncateText(chunk.error, 120)}`, { force: true })
          }
        },
        permissionChecker: toolModeEnabled ? async () => true : undefined,
        maxIterations: executionSettings.maxIterations,
        timeout: executionSettings.timeout
      })
    } catch (error: any) {
      logger.error(TAG, 'Agent loop error:', error)

      // Try fallback to default model on any error
      logger.warn(TAG, 'Model connection error in external chat, attempting fallback to default model')
      const fallbackModel = resolveConversationModel({ conversationId: localConversationId })

      if (fallbackModel && (fallbackModel.provider.id !== provider.id || fallbackModel.modelName !== modelName)) {
        logger.info(TAG, `Retrying with fallback model: ${fallbackModel.provider.name} / ${fallbackModel.modelName}`)
        await progress.send(`原模型连接失败，已切换到默认模型 ${fallbackModel.provider.name} / ${fallbackModel.modelName}`, { force: true })

        const fallbackProvider = fallbackModel.provider.type === 'claude'
          ? createClaudeProviderV2(fallbackModel.provider.baseUrl, fallbackModel.provider.apiKey)
          : createOpenAIProviderV2(fallbackModel.provider.baseUrl, fallbackModel.provider.apiKey)

        DispatchRuntimeContext.set({
          conversationId: localConversationId,
          provider: fallbackProvider,
          model: fallbackModel.modelName,
          sender: null
        })

        try {
          result = await runAgentLoop({
            messages: apiMessages,
            model: fallbackModel.modelName,
            provider: fallbackProvider,
            tools,
            onChunk: (chunk) => {
              if (chunk.type === 'text') {
                reply += chunk.content
                return
              }

              if (chunk.type === 'tool_call') {
                const toolName = chunk.toolCall.name || 'unknown'
                if (chunk.status === 'running') {
                  void progress.send(`正在执行工具：${toolName}`)
                } else if (chunk.status === 'completed') {
                  void progress.send(`工具已完成：${toolName}`)
                } else if (chunk.status === 'failed' || chunk.status === 'denied') {
                  void progress.send(`工具执行异常：${toolName}`, { force: true })
                }
                return
              }

              if (chunk.type === 'error' && chunk.error) {
                void progress.send(`处理中遇到问题：${truncateText(chunk.error, 120)}`, { force: true })
              }
            },
            permissionChecker: toolModeEnabled ? async () => true : undefined,
            maxIterations: executionSettings.maxIterations,
            timeout: executionSettings.timeout
          })
        } catch (fallbackError: any) {
          logger.error(TAG, 'Fallback model also failed:', fallbackError)
          DispatchRuntimeContext.clear()
          throw new Error(`原模型和默认模型均连接失败：${fallbackError.message || '生成失败'}`)
        }
      } else {
        DispatchRuntimeContext.clear()
        throw error
      }
    } finally {
      DispatchRuntimeContext.clear()
    }

    await progress.send('正在整理最终结果…', { force: true })

    const lastAssistantMessage = [...result.messages].reverse().find(item => item.role === 'assistant' && item.content?.trim())
    const finalReply = sanitizeReply(lastAssistantMessage?.content || reply)
    MessageRepo.create({
      conversationId: localConversationId,
      role: 'assistant',
      content: finalReply,
      model: modelName,
      createdAt: Date.now()
    })
    invalidateConversationRuntimeCache(localConversationId)
    scheduleConversationRuntimeOffload(localConversationId)

    return {
      replyText: finalReply,
      conversationId: localConversationId
    }
  } catch (error: any) {
    logger.error(TAG, 'Failed to route external message:', error?.message || error)
    return {
      replyText: `处理${getPlatformLabel(payload.platform)}消息失败：${error?.message || 'unknown error'}`
    }
  }
}

function createExternalProgressReporter(
  onProgress?: (message: string) => Promise<void> | void
): { send: (message: string, options?: { force?: boolean }) => Promise<void> } {
  let lastMessage = ''
  let lastSentAt = 0

  return {
    async send(message: string, options: { force?: boolean } = {}) {
      const normalized = normalizeExternalProgressMessage(message)
      if (!onProgress || !normalized) return

      const now = Date.now()
      if (!options.force) {
        if (normalized === lastMessage) return
        if (now - lastSentAt < EXTERNAL_PROGRESS_THROTTLE_MS) return
      }

      lastMessage = normalized
      lastSentAt = now

      try {
        await Promise.resolve(onProgress(normalized))
      } catch (error) {
        logger.warn(TAG, 'Failed to publish external progress:', error)
      }
    }
  }
}

function normalizeExternalProgressMessage(message: string): string {
  return truncateText(message.replace(/\s+/g, ' ').trim(), 180)
}

function buildExternalDispatchStartProgress(plan: TaskPlan): string {
  const preview = plan.steps
    .slice(0, 3)
    .map((step, index) => `${index + 1}.${step.agentName}`)
    .join('、')
  const suffix = plan.steps.length > 3 ? ' 等步骤。' : '。'
  return `执行计划已生成，共 ${plan.steps.length} 步，开始执行：${preview}${suffix}`
}

function buildExternalDispatchSummary(plan: TaskPlan): string {
  const stepLines = plan.steps.map(step => {
    const status = step.status === 'completed'
      ? '完成'
      : step.status === 'running'
        ? '执行中'
        : step.status === 'failed'
          ? '失败'
          : step.status === 'cancelled'
            ? '已取消'
            : '待执行'
    const tail = step.output
      ? ` · ${truncateText(step.output, 120)}`
      : step.error
        ? ` · ${truncateText(step.error, 120)}`
        : ''
    return `- ${step.agentName}：${status}${tail}`
  })

  return [
    '已按多智能体流程处理完成。',
    `- 任务：${truncateText(plan.userRequest, 120)}`,
    `- 状态：${plan.status === 'completed' ? '已完成' : plan.status === 'failed' ? '部分失败' : plan.status === 'cancelled' ? '已取消' : plan.status}`,
    ...stepLines
  ].join('\n')
}

function truncateText(value: string, maxLength: number): string {
  return value.length <= maxLength ? value : `${value.slice(0, maxLength)}…`
}

function resolveBoundAgent(integration?: Integration): Agent | undefined {
  if (!integration?.agentId) return undefined
  const agent = getAgentManager().getAgent(integration.agentId)
  if (!agent?.isEnabled) return undefined
  return agent
}

function buildAgentPrompt(agent?: Agent): string {
  if (!agent?.systemPrompt?.trim()) return ''
  return `\n\n[Bound Agent: ${agent.name}]\n${agent.systemPrompt.trim()}`
}

function buildSystemPrompt(payload: ExternalConversationPayload, integrationName: string): string {
  const botName = getConfig('botName') || 'GoRabbit'
  const platformLabel = getPlatformLabel(payload.platform)
  return `你是 ${botName}，当前通过${platformLabel}机器人“${integrationName}”与用户对话。请保持回复简洁、清晰、可执行；如果外部平台消息里包含图片或文件，但当前没有文件正文，请明确说明你已经收到附件并可继续基于用户补充描述完成任务。`
}

function buildMemoryContext(): string {
  try {
    const relevantMemories = MemoryRepo.getRuntimeContext(10)
    if (relevantMemories.length === 0) return ''
    return '\n\n[Related memories]\n' + relevantMemories.map(item => `- ${item.key}: ${item.content}`).join('\n')
  } catch (error) {
    logger.warn(TAG, 'Failed to load memory context', error)
    return ''
  }
}

function buildUserMessage(contents: ExternalConversationContentItem[]): string {
  const normalized = contents
    .map(item => formatInboundContent(item))
    .filter(Boolean)
    .join('\n')
    .trim()

  return normalized || '[用户发送了一条无法解析的外部平台消息]'
}

function formatInboundContent(item: ExternalConversationContentItem): string {
  if (item.type === 'text') {
    return item.text?.trim() || ''
  }

  if (item.type === 'image') {
    const suffix = [item.fileName, item.key].filter(Boolean).join(' / ')
    return suffix ? `[用户发送了图片：${suffix}]` : '[用户发送了图片]'
  }

  const fileLabel = [item.fileName, item.mimeType, item.key].filter(Boolean).join(' / ')
  return fileLabel ? `[用户发送了文件：${fileLabel}]` : '[用户发送了文件]'
}

function ensureLocalConversation(payload: ExternalConversationPayload, integrationName: string): string {
  const mappingKey = buildSessionKey(payload)
  const mapped = sessionMapping.get(mappingKey)
  if (mapped) return mapped

  const externalTitle = buildConversationTitle(payload, integrationName)
  const existing = ConversationRepo.list().find(item => item.title === externalTitle)
  if (existing) {
    sessionMapping.set(mappingKey, existing.id)
    return existing.id
  }

  const created = ConversationRepo.create(externalTitle, undefined, buildConversationDefaultModelFields())
  sessionMapping.set(mappingKey, created.id)
  return created.id
}

function buildSessionKey(payload: ExternalConversationPayload): string {
  return [
    payload.platform,
    payload.integrationId || 'default',
    payload.remoteConversationId,
    payload.remoteUserId
  ].join('::')
}

function buildConversationTitle(payload: ExternalConversationPayload, integrationName: string): string {
  return `【${getPlatformLabel(payload.platform)}】${integrationName}::${payload.remoteConversationId}::${payload.remoteUserId}`
}

function sanitizeReply(content: string): string {
  const trimmed = content.trim()
  if (!trimmed) return '我已收到消息，但这次没有生成有效回复。'
  if (trimmed.length <= 4000) return trimmed
  return `${trimmed.slice(0, 3800)}\n\n[消息较长，已自动截断展示]`
}

function getPlatformLabel(platform: ExternalConversationPayload['platform']): string {
  return platform === 'feishu' ? '飞书' : '钉钉'
}
