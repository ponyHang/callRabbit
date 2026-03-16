import { PlanRepo } from '../../../database/repositories/plan.repository'
import { getAgentManager } from '../../agents/agent-manager'
import { createTaskPlan } from '../../ai/dispatch-planner'
import { DispatchRuntimeContext } from '../../ai/dispatch-context'
import { executeTaskPlan } from '../../ai/dispatch-executor'
import { registerTool } from '../tool-registry'
import type { ChatAgentMode, ToolDefinition } from '../../../../shared/types'

const AGENT_LIST_DEF: ToolDefinition = {
  name: 'agent_list',
  description: '列出当前可用的 Agent 以及它们擅长的任务类型。',
  category: 'custom',
  parameters: {
    type: 'object',
    properties: {},
    additionalProperties: false
  }
}

const AGENT_DISPATCH_DEF: ToolDefinition = {
  name: 'agent_dispatch',
  description: '在当前 Chat 中发起多 Agent 协作。适合复杂任务、需要多视角分析或自动分工的场景。',
  category: 'custom',
  parameters: {
    type: 'object',
    properties: {
      request: {
        type: 'string',
        description: '要交给多 Agent 协作处理的完整任务描述。'
      },
      mode: {
        type: 'string',
        enum: ['manual', 'auto', 'decade'],
        description: 'manual=按指定 Agent 执行，auto=自动挑选，decade=优先拆成多角色协作。'
      },
      agentIds: {
        type: 'array',
        items: { type: 'string' },
        description: 'manual 模式下可选，指定参与协作的 Agent ID 列表。'
      }
    },
    required: ['request'],
    additionalProperties: false
  }
}

function formatAgentCatalog(): string {
  const agents = getAgentManager().listAgents().filter(agent => agent.isEnabled)
  if (agents.length === 0) {
    return '当前没有可用 Agent。'
  }

  return agents
    .map(agent => {
      const skills = agent.skills.length > 0 ? agent.skills.join(', ') : '无'
      return `- ${agent.name} (${agent.id})\n  描述: ${agent.description}\n  分类: ${agent.category || 'general'}\n  技能: ${skills}`
    })
    .join('\n')
}

export function registerAgentDispatchTools(): void {
  registerTool(AGENT_LIST_DEF, async () => formatAgentCatalog())

  registerTool(AGENT_DISPATCH_DEF, async (args) => {
    const runtime = DispatchRuntimeContext.get()
    if (!runtime) {
      throw new Error('当前不在 Chat 运行时上下文中，无法发起 Agent 调度。')
    }

    const activePlan = PlanRepo.listActive().find(plan => plan.conversationId === runtime.conversationId)
    if (activePlan) {
      return `当前对话已有执行中的协作计划：${activePlan.id}。请等待完成或取消后再发起新的协作。`
    }

    const request = String(args.request || '').trim()
    if (!request) {
      throw new Error('agent_dispatch 需要 request 参数。')
    }

    const mode = (args.mode === 'manual' || args.mode === 'decade' || args.mode === 'auto'
      ? args.mode
      : 'auto') as ChatAgentMode

    const allAgents = getAgentManager().listAgents()
    const selectedAgentIds = Array.isArray(args.agentIds)
      ? args.agentIds.filter((item): item is string => typeof item === 'string')
      : []
    const selectedAgents = allAgents.filter(agent => selectedAgentIds.includes(agent.id))

    const plan = await createTaskPlan(
      request,
      runtime.conversationId,
      allAgents,
      selectedAgents,
      runtime.provider,
      runtime.model,
      {
        agentMode: mode,
        selectedAgentIds
      }
    )

    if (plan.steps.length === 0) {
      return '未能为当前任务生成可执行的 Agent 协作计划。'
    }

    PlanRepo.create(plan)

    await executeTaskPlan({
      plan,
      conversationId: runtime.conversationId,
      provider: runtime.provider,
      model: runtime.model,
      sender: runtime.sender
    })

    const summary = plan.steps
      .map(step => `- ${step.agentName}: ${step.status === 'completed' ? '完成' : step.status}${step.error ? ` (${step.error})` : ''}`)
      .join('\n')

    return `多 Agent 协作已执行完成。\n计划状态: ${plan.status}\n${summary}`
  })
}

