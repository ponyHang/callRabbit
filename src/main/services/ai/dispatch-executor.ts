/**
 * Dispatch Executor
 *
 * Executes a TaskPlan step by step, running each agent's loop
 * and reporting progress via events.
 */

import { BrowserWindow, Notification } from 'electron'
import type { TaskPlan, TaskPlanEvent, APIMessage, StreamChunkV2 } from '../../../shared/types'
import type { StreamFunctionV2 } from './provider'
import { IPC_CHANNELS } from '../../../shared/constants/ipc-channels'
import { runAgentLoop } from './agent-loop'
import { getAgentManager } from '../agents/agent-manager'
import { getSkillManager } from '../skills/skill-manager'
import { buildSkillRuntimeContext } from '../skills/skill-context'
import { getToolDefinitions } from '../tools/tool-registry'
import { PlanRepo } from '../../database/repositories/plan.repository'
import { logger } from '../../../shared/utils/logger'
import { resolveExecutionSettings } from './execution-settings'

const TAG = 'DispatchExecutor'

interface ExecutorOptions {
  plan: TaskPlan
  conversationId: string
  provider: StreamFunctionV2
  model: string
  sender?: BrowserWindow | null
  signal?: AbortSignal
  onProgress?: (message: string) => Promise<void> | void
}

function sendPlanEvent(sender: BrowserWindow | null | undefined, event: TaskPlanEvent): void {
  if (!sender || sender.isDestroyed()) return
  try {
    sender.webContents.send(IPC_CHANNELS.DISPATCH_PLAN_EVENT, event)
  } catch (e) {
    logger.error(TAG, 'Failed to send plan event:', e)
  }
}

function sendLog(sender: BrowserWindow | null | undefined, content: string): void {
  if (!sender || sender.isDestroyed()) return
  try {
    sender.webContents.send(IPC_CHANNELS.CHAT_STREAM_CHUNK, { type: 'text', content })
  } catch { /* ignore */ }
}

async function emitProgress(
  onProgress: ExecutorOptions['onProgress'],
  message: string
): Promise<void> {
  if (!onProgress || !message.trim()) return
  try {
    await Promise.resolve(onProgress(message.trim()))
  } catch (error) {
    logger.warn(TAG, 'Failed to publish dispatch progress:', error)
  }
}

/**
 * Execute a task plan step by step.
 */
export async function executeTaskPlan(options: ExecutorOptions): Promise<TaskPlan> {
  const { plan, provider, model, sender, signal, onProgress } = options
  const agentManager = getAgentManager()

  // Mark plan as executing and persist
  plan.status = 'executing'
  PlanRepo.update(plan.id, { status: 'executing', steps: plan.steps })
  sendPlanEvent(sender, { type: 'plan_created', plan: { ...plan } })
  await emitProgress(onProgress, `执行计划已开始，共 ${plan.steps.length} 步。`)

  let allStepOutputs: string[] = []

  for (let stepIdx = 0; stepIdx < plan.steps.length; stepIdx++) {
    const step = plan.steps[stepIdx]
    const stepLabel = `[${stepIdx + 1}/${plan.steps.length}]`

    // Check abort
    if (signal?.aborted) {
      step.status = 'cancelled'
      plan.status = 'cancelled'
      PlanRepo.update(plan.id, { status: 'cancelled', steps: plan.steps })
      sendPlanEvent(sender, { type: 'plan_cancelled', planId: plan.id })
      await emitProgress(onProgress, '任务已取消。')
      break
    }

    // Find the agent
    const agent = agentManager.getAgent(step.agentId)
    if (!agent) {
      step.status = 'failed'
      step.error = `Agent not found: ${step.agentId}`
      PlanRepo.update(plan.id, { steps: plan.steps })
      sendPlanEvent(sender, {
        type: 'step_failed',
        planId: plan.id,
        stepId: step.id,
        error: step.error || '执行失败'
      })
      continue
    }

    // Mark step as running
    step.status = 'running'
    step.startedAt = Date.now()
    PlanRepo.update(plan.id, { steps: plan.steps })
    sendPlanEvent(sender, { type: 'step_started', planId: plan.id, stepId: step.id })
    sendLog(sender, `\n▶ ${stepLabel} **${step.agentName}** 正在执行...\n`)
    await emitProgress(onProgress, `步骤 ${stepIdx + 1}/${plan.steps.length} 开始：${step.agentName} - ${step.description}`)

    try {
      // Build the system prompt with agent config + related skill prompts
      let systemPrompt = agent.systemPrompt
      const skillManager = getSkillManager()
      const agentSkills: ReturnType<typeof skillManager.listSkills> = []
      for (const skillId of agent.skills) {
        const allSkills = skillManager.listSkills()
        const skill = allSkills.find(s => s.id === skillId || s.dirName === skillId)
        if (skill) agentSkills.push(skill)
      }
      if (agentSkills.length > 0) {
        systemPrompt += buildSkillRuntimeContext(`${plan.userRequest}\n${step.description}`, {
          skills: agentSkills,
          includeCatalog: false,
          maxMatchedSkills: agentSkills.length
        })
      }

      // Build messages for this step
      const stepMessages: APIMessage[] = [
        { role: 'system', content: systemPrompt },
        {
          role: 'user',
          content: `任务: ${plan.userRequest}\n\n当前步骤: ${step.description}\n\n${allStepOutputs.length > 0 ? '前序步骤结果:\n' + allStepOutputs.map((o, i) => `步骤${i + 1}: ${o}`).join('\n') : ''}`
        }
      ]

      // Get tools
      const tools = getToolDefinitions()

      // Collect step output
      let stepOutput = ''

      const executionSettings = resolveExecutionSettings({
        timeout: agent.timeout ?? 120,
        maxIterations: agent.maxIterations ?? 10,
        maxTimeout: 1800,
        maxMaxIterations: 56
      })

      // Run agent loop
      const result = await runAgentLoop({
        messages: stepMessages,
        model,
        provider,
        tools,
        maxIterations: executionSettings.maxIterations,
        timeout: executionSettings.timeout,
        signal,
        onChunk: (chunk: StreamChunkV2) => {
          if (chunk.type === 'text') {
            stepOutput += chunk.content
          }
          // Forward chunk to frontend for display
          if (sender && !sender.isDestroyed()) {
            sender.webContents.send(IPC_CHANNELS.CHAT_STREAM_CHUNK, chunk)
          }
        },
        permissionChecker: async () => true // Auto-approve in dispatch mode
      })

      // Extract final assistant message as output
      const assistantMessages = result.messages.filter(m => m.role === 'assistant')
      if (assistantMessages.length > 0) {
        stepOutput = assistantMessages[assistantMessages.length - 1].content
      }

      const durationSec = ((Date.now() - (step.startedAt ?? Date.now())) / 1000).toFixed(1)
      step.status = 'completed'
      step.output = stepOutput.slice(0, 2000)
      step.completedAt = Date.now()
      allStepOutputs.push(step.output)

      PlanRepo.update(plan.id, { steps: plan.steps })
      sendPlanEvent(sender, {
        type: 'step_completed',
        planId: plan.id,
        stepId: step.id,
        output: step.output
      })
      sendLog(sender, `✓ ${stepLabel} 完成（${durationSec}s）\n`)
      await emitProgress(onProgress, `步骤 ${stepIdx + 1}/${plan.steps.length} 完成：${step.agentName}`)

      logger.info(TAG, `Step completed: ${step.agentName} - ${step.description}`)
    } catch (e: any) {
      // Check if abort
      if (signal?.aborted) {
        step.status = 'cancelled'
        plan.status = 'cancelled'
        PlanRepo.update(plan.id, { status: 'cancelled', steps: plan.steps })
        sendPlanEvent(sender, { type: 'plan_cancelled', planId: plan.id })
        await emitProgress(onProgress, '任务已取消。')
        break
      }

      step.status = 'failed'
      step.error = e.message || '执行失败'
      step.completedAt = Date.now()

      PlanRepo.update(plan.id, { steps: plan.steps })
      sendPlanEvent(sender, {
        type: 'step_failed',
        planId: plan.id,
        stepId: step.id,
        error: step.error || '执行失败'
      })
      await emitProgress(onProgress, `步骤 ${stepIdx + 1}/${plan.steps.length} 失败：${step.agentName}，将继续后续步骤。`)

      logger.error(TAG, `Step failed: ${step.agentName}`, e)
      // Continue to next step even if one fails
    }
  }

  // Determine overall status (only if not already cancelled)
  if (plan.status !== 'cancelled') {
    const hasFailedSteps = plan.steps.some(s => s.status === 'failed')
    const allCompleted = plan.steps.every(s => s.status === 'completed')
    plan.status = allCompleted ? 'completed' : (hasFailedSteps ? 'failed' : 'completed')
    plan.completedAt = Date.now()

    PlanRepo.update(plan.id, { status: plan.status, steps: plan.steps, completedAt: plan.completedAt })
    sendPlanEvent(sender, { type: 'plan_completed', planId: plan.id })
    await emitProgress(onProgress, plan.status === 'completed' ? '执行计划已完成，正在整理最终结果。' : '执行计划已结束，正在整理结果。')

    // Send desktop notification
    try {
      const stepSummary = `${plan.steps.filter(s => s.status === 'completed').length}/${plan.steps.length} 步完成`
      const notification = new Notification({
        title: plan.status === 'completed' ? 'Agent 任务完成' : 'Agent 任务结束',
        body: `${plan.userRequest.slice(0, 50)}... — ${stepSummary}`,
        silent: false
      })
      notification.show()
    } catch (e) {
      logger.warn(TAG, 'Failed to show notification:', e)
    }
  }

  logger.info(TAG, `Plan ${plan.id} finished with status: ${plan.status}`)
  return plan
}
