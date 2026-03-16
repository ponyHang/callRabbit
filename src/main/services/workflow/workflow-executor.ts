import { BrowserWindow } from 'electron'
import { IPC_CHANNELS } from '../../../shared/constants/ipc-channels'
import type { Workflow, WorkflowNode, WorkflowEdge, WorkflowStepEvent } from '../../../shared/types'
import { logger } from '../../../shared/utils/logger'
import { MessageRepo, ModelProviderRepo } from '../../database/repositories'
import { WorkflowRunRepo } from '../../database/repositories/workflow-run.repository'
import { runAgentLoop } from '../ai/agent-loop'
import { getToolDefinitions } from '../tools/tool-registry'
import { createOpenAIProviderV2 } from '../ai/openai.provider'
import { createClaudeProviderV2 } from '../ai/claude.provider'
import { resolveExecutionSettings } from '../ai/execution-settings'
import { DispatchRuntimeContext } from '../ai/dispatch-context'
import { buildWorkflowRecordMessage } from '../chat/chat-record-message'
import {
  invalidateConversationRuntimeCache,
  scheduleConversationRuntimeOffload
} from '../chat/chat-runtime.middleware'

const TAG = 'WorkflowExecutor'

export type { WorkflowStepEvent }

function sendStepEvent(sender: BrowserWindow | null | undefined, event: WorkflowStepEvent): void {
  if (!sender || sender.isDestroyed()) return
  try {
    sender.webContents.send(IPC_CHANNELS.WORKFLOW_STEP_EVENT, event)
  } catch (e) {
    logger.warn(TAG, 'Failed to send step event', e)
  }
}

function getNextNodeId(edges: WorkflowEdge[], nodeId: string, handle?: string): string | undefined {
  const edge = edges.find(e =>
    e.source === nodeId &&
    (handle == null || e.sourceHandle === handle || !e.sourceHandle)
  )
  return edge?.target
}

function interpolate(template: string, outputs: Record<string, string>, lastOutput: string): string {
  return template
    .replace(/\{\{output\}\}/g, lastOutput)
    .replace(/\{\{outputs\.([^}]+)\}\}/g, (_, nodeId) => outputs[nodeId] ?? '')
}

/**
 * Execute a workflow using the edge graph for traversal.
 * Agent nodes invoke the real agent-loop; condition nodes evaluate JS expressions.
 * Execution history is persisted to the workflow_runs table.
 */
export async function executeWorkflow(
  workflow: Workflow,
  sender?: BrowserWindow | null,
  inputs?: Record<string, string>,
  signal?: AbortSignal
): Promise<{ success: boolean; output: string }> {
  const outputs: Record<string, string> = { ...(inputs ?? {}) }
  let currentNodeId: string | undefined = workflow.nodes.find(n => n.type === 'start')?.id

  if (!currentNodeId) {
    return { success: false, output: '工作流没有开始节点' }
  }

  // Persist run record
  const runRecord = WorkflowRunRepo.create(workflow.id, workflow.name)
  const runSteps: WorkflowStepEvent[] = []
  const runtimeContext = DispatchRuntimeContext.get()
  const conversationId = runtimeContext?.conversationId

  const nodeMap = new Map<string, WorkflowNode>(workflow.nodes.map(n => [n.id, n]))
  let lastOutput = ''
  let finalStatus: 'running' | 'completed' | 'failed' = 'running'

  // Get active model provider once
  const providers = ModelProviderRepo.list().filter(p => p.isActive)
  const provider = providers[0]

  while (currentNodeId) {
    if (signal?.aborted) {
      finalStatus = 'failed'
      lastOutput = '工作流已取消'
      break
    }

    const node = nodeMap.get(currentNodeId)
    if (!node) break

    const nodeStartTime = Date.now()

    sendStepEvent(sender, {
      workflowId: workflow.id,
      nodeId: node.id,
      nodeLabel: node.label,
      status: 'running'
    })

    try {
      // ---- Start / End ----
      if (node.type === 'start') {
        const evt: WorkflowStepEvent = { workflowId: workflow.id, nodeId: node.id, nodeLabel: node.label, status: 'completed' }
        sendStepEvent(sender, evt)
        runSteps.push(evt)
        currentNodeId = getNextNodeId(workflow.edges, node.id)
        continue
      }

      if (node.type === 'end') {
        const evt: WorkflowStepEvent = { workflowId: workflow.id, nodeId: node.id, nodeLabel: node.label, status: 'completed' }
        sendStepEvent(sender, evt)
        runSteps.push(evt)
        finalStatus = 'completed'
        break
      }

      // ---- Webhook node ----
      if (node.type === 'webhook') {
        const stepOutput = '⚡ Webhook 节点需通过集成触发，直接运行时跳过'
        const elapsed = Date.now() - nodeStartTime
        const evt: WorkflowStepEvent = {
          workflowId: workflow.id,
          nodeId: node.id,
          nodeLabel: node.label,
          status: 'completed',
          output: stepOutput
        }
        sendStepEvent(sender, evt)
        runSteps.push(evt)
        logger.info(TAG, `Node "${node.label}" skipped (webhook) in ${elapsed}ms`)
        lastOutput = stepOutput
        outputs[node.id] = stepOutput
        currentNodeId = getNextNodeId(workflow.edges, node.id)
        continue
      }

      // ---- Condition ----
      if (node.type === 'condition') {
        const condition = node.config.condition || 'true'
        let result = false
        try {
          result = Boolean(new Function('output', 'outputs', `return (${condition})`)(lastOutput, outputs))
        } catch {
          result = false
        }
        const condOutput = `条件: ${condition} => ${result ? '是' : '否'}`
        const evt: WorkflowStepEvent = {
          workflowId: workflow.id,
          nodeId: node.id,
          nodeLabel: node.label,
          status: 'completed',
          output: condOutput
        }
        sendStepEvent(sender, evt)
        runSteps.push(evt)
        currentNodeId = getNextNodeId(workflow.edges, node.id, result ? 'true' : 'false')
        continue
      }

      // ---- Agent node ----
      let stepOutput = ''
      if (node.type === 'agent') {
        if (!provider) {
          stepOutput = '[无可用模型提供商，请先在设置中添加并激活 Provider]'
        } else {
          const prompt = node.config.prompt
            ? interpolate(node.config.prompt, outputs, lastOutput)
            : interpolate(node.label, outputs, lastOutput)

          // Use role label as system prompt hint when no agentId configured
          const agentId = node.config.agentId
          const roleName = agentId ? undefined : node.label
          const systemHint = roleName
            ? `你是一个专业的 AI 助手，当前角色：${roleName}。请认真完成分配给你的任务。`
            : undefined

          const streamProvider = provider.type === 'claude'
            ? createClaudeProviderV2(provider.baseUrl, provider.apiKey)
            : createOpenAIProviderV2(provider.baseUrl, provider.apiKey)

          const modelName = (provider.models as string[])[0] || 'gpt-4o-mini'
          const executionSettings = resolveExecutionSettings({
            timeout: 120,
            maxIterations: 10,
            maxTimeout: 1800,
            maxMaxIterations: 56
          })
          let agentOutput = ''

          try {
            const msgs: Array<{ role: string; content: string }> = []
            if (systemHint) msgs.push({ role: 'system', content: systemHint })
            msgs.push({ role: 'user', content: prompt })

            await runAgentLoop({
              messages: msgs as any,
              model: modelName,
              provider: streamProvider,
              tools: getToolDefinitions(),
              onChunk: (chunk) => {
                if (chunk.type === 'text') agentOutput += chunk.content
              },
              signal,
              maxIterations: executionSettings.maxIterations,
              timeout: executionSettings.timeout
            })
          } catch (e: any) {
            agentOutput = `[Agent 执行错误: ${e.message}]`
          }

          stepOutput = agentOutput
        }
      }

      // ---- Skill node ----
      if (node.type === 'skill') {
        if (!provider) {
          stepOutput = '[无可用模型提供商]'
        } else {
          const skillName = node.config.skillName ?? node.label
          const skillPrompt = node.config.prompt
            ? interpolate(node.config.prompt, outputs, lastOutput)
            : `请作为"${skillName}"技能执行以下任务：${lastOutput || node.label}`

          const systemPrompt = node.config.systemPrompt
            ? node.config.systemPrompt
            : `你是一个专业技能执行器，技能名称：${skillName}。请严格按照任务要求输出结果，不要有多余的解释。`

          const streamProvider = provider.type === 'claude'
            ? createClaudeProviderV2(provider.baseUrl, provider.apiKey)
            : createOpenAIProviderV2(provider.baseUrl, provider.apiKey)

          const modelName = (provider.models as string[])[0] || 'gpt-4o-mini'
          const executionSettings = resolveExecutionSettings({
            timeout: 60,
            maxIterations: 3,
            maxTimeout: 1800,
            maxMaxIterations: 56
          })
          let skillOutput = ''

          try {
            await runAgentLoop({
              messages: [
                { role: 'system', content: systemPrompt },
                { role: 'user', content: skillPrompt }
              ] as any,
              model: modelName,
              provider: streamProvider,
              tools: [], // skill nodes run without tools (pure LLM)
              onChunk: (chunk) => {
                if (chunk.type === 'text') skillOutput += chunk.content
              },
              signal,
              maxIterations: executionSettings.maxIterations,
              timeout: executionSettings.timeout
            })
          } catch (e: any) {
            skillOutput = `[技能执行错误: ${e.message}]`
          }

          stepOutput = skillOutput
        }
      }

      const elapsed = Date.now() - nodeStartTime
      logger.info(TAG, `Node "${node.label}" completed in ${elapsed}ms`)

      lastOutput = stepOutput
      outputs[node.id] = stepOutput

      const evt: WorkflowStepEvent = {
        workflowId: workflow.id,
        nodeId: node.id,
        nodeLabel: node.label,
        status: 'completed',
        output: stepOutput.slice(0, 2000)
      }
      sendStepEvent(sender, evt)
      runSteps.push(evt)

      currentNodeId = getNextNodeId(workflow.edges, node.id)
    } catch (e: any) {
      const evt: WorkflowStepEvent = {
        workflowId: workflow.id,
        nodeId: node.id,
        nodeLabel: node.label,
        status: 'failed',
        error: e.message
      }
      sendStepEvent(sender, evt)
      runSteps.push(evt)
      logger.error(TAG, `Node ${node.label} failed:`, e)
      finalStatus = 'failed'
      lastOutput = e.message || '工作流执行失败'
      break
    }
  }

  if (finalStatus === 'running') {
    finalStatus = runSteps.some(step => step.status === 'failed') ? 'failed' : 'completed'
  }

  WorkflowRunRepo.update(runRecord.id, finalStatus, runSteps)

  if (conversationId) {
    try {
      MessageRepo.create({
        conversationId,
        role: 'assistant',
        content: buildWorkflowRecordMessage(workflow, finalStatus, runSteps, lastOutput),
        createdAt: Date.now()
      })
      invalidateConversationRuntimeCache(conversationId)
      scheduleConversationRuntimeOffload(conversationId)
    } catch (error) {
      logger.warn(TAG, 'Failed to persist workflow record to chat history', error)
    }
  }

  return {
    success: finalStatus === 'completed',
    output: lastOutput || (finalStatus === 'completed' ? '工作流执行完成' : '工作流执行失败')
  }
}
