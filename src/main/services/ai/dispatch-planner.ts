/**
 * Dispatch Planner
 *
 * Analyzes user requests and creates a multi-agent TaskPlan.
 * Supports manual selection, automatic routing, and a more aggressive
 * "Decade" collaboration mode that prefers multi-role decomposition.
 */

import { v4 as uuidv4 } from 'uuid'
import type { Agent, ChatAgentMode, TaskPlan, TaskPlanStep } from '../../../shared/types'
import type { StreamFunctionV2 } from './provider'
import { logger } from '../../../shared/utils/logger'

const TAG = 'DispatchPlanner'

interface DispatchPlanningOptions {
  agentMode?: ChatAgentMode
  selectedAgentIds?: string[]
}

function uniqueAgents(agents: Agent[]): Agent[] {
  const seen = new Set<string>()
  return agents.filter(agent => {
    if (seen.has(agent.id)) return false
    seen.add(agent.id)
    return true
  })
}

function matchMentionedAgents(content: string, agents: Agent[]): Agent[] {
  const mentionedAgents: Agent[] = []
  const mentionPattern = /@(\S+)/g
  let match: RegExpExecArray | null

  while ((match = mentionPattern.exec(content)) !== null) {
    const mention = match[1].toLowerCase()
    const agent = agents.find(
      item => item.isEnabled && (
        item.name.toLowerCase() === mention ||
        item.dirName.toLowerCase() === mention ||
        item.id.toLowerCase() === `builtin:${mention}` ||
        item.id.toLowerCase() === `user:${mention}`
      )
    )
    if (agent) {
      mentionedAgents.push(agent)
    }
  }

  return uniqueAgents(mentionedAgents)
}

function pickRelevantAgents(userRequest: string, agents: Agent[], limit: number): Agent[] {
  const lowerRequest = userRequest.toLowerCase()
  const thematicKeywords: Array<{ request: RegExp; agent: RegExp }> = [
    { request: /代码|编程|bug|修复|review|code|debug|开发/, agent: /code|coder|dev|开发|代码/ },
    { request: /研究|调研|资料|文献|research|search/, agent: /research|研究|search|浏览/ },
    { request: /数据|分析|报表|图表|data|analytics/, agent: /data|分析|report|chart/ },
    { request: /运维|部署|服务器|监控|devops|deploy|ops/, agent: /ops|devops|部署|运维/ },
    { request: /设计|原型|界面|ui|ux|design/, agent: /design|designer|ui|ux|设计/ },
    { request: /产品|需求|规划|roadmap|product/, agent: /product|pm|需求|产品/ }
  ]

  return [...agents]
    .map(agent => {
      const corpus = [agent.name, agent.description, agent.category || '', ...agent.skills].join(' ').toLowerCase()
      let score = 0

      if (lowerRequest.includes(agent.name.toLowerCase())) score += 8
      if (agent.category && lowerRequest.includes(agent.category.toLowerCase())) score += 5

      for (const skill of agent.skills) {
        if (skill && lowerRequest.includes(skill.toLowerCase())) score += 4
      }

      for (const keyword of thematicKeywords) {
        if (keyword.request.test(lowerRequest) && keyword.agent.test(corpus)) {
          score += 6
        }
      }

      if (score === 0 && /总结|汇总|协调|整合|plan|summary|coordinator/.test(corpus)) {
        score += 2
      }

      return { agent, score }
    })
    .sort((left, right) => right.score - left.score || left.agent.name.localeCompare(right.agent.name))
    .slice(0, limit)
    .map(item => item.agent)
}

function buildDirectPlan(
  planId: string,
  conversationId: string,
  userRequest: string,
  agents: Agent[],
  mode: ChatAgentMode = 'manual'
): TaskPlan {
  const baseSteps: TaskPlanStep[] = agents.map((agent, index) => ({
    id: `${planId}-step-${index}`,
    agentId: agent.id,
    agentName: agent.name,
    description: mode === 'decade'
      ? `从 ${agent.name} 的专业视角处理任务并产出关键结论`
      : `使用 ${agent.name} 协同处理当前任务`,
    status: 'pending'
  }))

  const steps = mode === 'decade' && agents.length > 1
    ? [
      ...baseSteps,
      {
        id: `${planId}-step-summary`,
        agentId: agents[0].id,
        agentName: agents[0].name,
        description: `整合前面各 Agent 的结论，形成统一执行方案与最终回复`,
        status: 'pending' as const
      }
    ]
    : baseSteps

  return {
    id: planId,
    conversationId,
    userRequest,
    steps,
    status: 'planning',
    createdAt: Date.now()
  }
}

function buildHeuristicPlan(
  planId: string,
  conversationId: string,
  userRequest: string,
  enabledAgents: Agent[],
  mode: ChatAgentMode = 'auto'
): TaskPlan {
  const desiredCount = mode === 'decade' ? Math.min(3, enabledAgents.length) : Math.min(2, enabledAgents.length)
  const picked = pickRelevantAgents(userRequest, enabledAgents, desiredCount)
  if (picked.length === 0) {
    return {
      id: planId,
      conversationId,
      userRequest,
      steps: [],
      status: 'failed',
      createdAt: Date.now()
    }
  }

  return buildDirectPlan(planId, conversationId, userRequest, picked, mode)
}

/**
 * Detect whether a user message warrants agent dispatch.
 */
export function detectDispatchIntent(
  content: string,
  agents: Agent[],
  options: DispatchPlanningOptions = {}
): { shouldDispatch: boolean; mentionedAgents: Agent[] } {
  const enabledAgents = agents.filter(agent => agent.isEnabled)
  const mentionedAgents = matchMentionedAgents(content, enabledAgents)
  const selectedAgents = enabledAgents.filter(agent => options.selectedAgentIds?.includes(agent.id))
  const manualAgents = uniqueAgents([...selectedAgents, ...mentionedAgents])

  if (options.agentMode === 'manual') {
    return {
      shouldDispatch: manualAgents.length > 0,
      mentionedAgents: manualAgents
    }
  }

  if (options.agentMode === 'decade') {
    return {
      shouldDispatch: enabledAgents.length > 0,
      mentionedAgents: manualAgents
    }
  }

  const lowerContent = content.toLowerCase()
  const dispatchKeywords = [
    '调度agent', '使用agent', '启动agent', '多智能体', '多 agent',
    '多步骤', '自动执行', '任务规划', '协同', '协作',
    '创建工作流', '定时执行', '自动化', '批量处理', '流水线',
    'schedule workflow', 'workflow', 'orchestrate'
  ]
  const complexitySignals = [
    '分别', '同时', '并且', '综合', '对比', '汇总', '拆解', '多角度',
    'analyze', 'compare', 'summarize', 'coordinate', 'parallel'
  ]
  const hasKeyword = dispatchKeywords.some(keyword => lowerContent.includes(keyword))
  const looksComplex =
    content.length >= 80 ||
    complexitySignals.some(keyword => lowerContent.includes(keyword)) ||
    /[;；\n]/.test(content)

  if (options.agentMode === 'auto') {
    return {
      shouldDispatch: hasKeyword || looksComplex,
      mentionedAgents: manualAgents
    }
  }

  if (manualAgents.length > 0) {
    return { shouldDispatch: true, mentionedAgents: manualAgents }
  }

  return { shouldDispatch: hasKeyword, mentionedAgents: [] }
}

/**
 * Create a task plan using AI to analyze the request and assign agent steps.
 */
export async function createTaskPlan(
  userRequest: string,
  conversationId: string,
  agents: Agent[],
  mentionedAgents: Agent[],
  provider: StreamFunctionV2,
  model: string,
  options: DispatchPlanningOptions = {}
): Promise<TaskPlan> {
  const planId = uuidv4()
  const enabledAgents = agents.filter(agent => agent.isEnabled)

  if (mentionedAgents.length > 0) {
    return buildDirectPlan(planId, conversationId, userRequest, uniqueAgents(mentionedAgents), options.agentMode || 'manual')
  }

  if (options.agentMode === 'manual') {
    const selectedAgents = enabledAgents.filter(agent => options.selectedAgentIds?.includes(agent.id))
    if (selectedAgents.length > 0) {
      return buildDirectPlan(planId, conversationId, userRequest, selectedAgents, 'manual')
    }
  }

  if (enabledAgents.length === 0) {
    return {
      id: planId,
      conversationId,
      userRequest,
      steps: [],
      status: 'failed',
      createdAt: Date.now()
    }
  }

  const agentDescriptions = enabledAgents
    .map(agent => `- ${agent.name} (ID: ${agent.id}): ${agent.description} [分类: ${agent.category || 'general'}] [技能: ${agent.skills.join(', ') || '无'}]`)
    .join('\n')

  const planningDirectives = options.agentMode === 'decade'
    ? [
      '当前为 Decade 模式：优先拆成多角色协作链路。',
      '至少选择 2 个不同 Agent（如果可用）。',
      '最后增加一个“整合总结”步骤，用于汇总所有前序结论。'
    ].join('\n')
    : '当前为自动调度模式：可选择 1 到多个 Agent，按最合理的执行顺序拆解。'

  const planPrompt = `你是一个任务规划器。根据用户请求，分析需要哪些 Agent 来完成任务，并制定执行计划。

可用 Agent 列表：
${agentDescriptions}

用户请求: ${userRequest}

规划要求：
${planningDirectives}

请返回一个 JSON 数组，每个元素代表一个执行步骤：
[
  { "agentId": "agent的ID", "agentName": "agent名称", "description": "这一步要做什么" }
]

规则：
1. 每步只分配一个 Agent
2. 步骤按执行顺序排列
3. 只使用上面列出的 Agent
4. 如果没有合适的 Agent，返回空数组 []
5. 只返回 JSON，不要其他文字`

  try {
    const result = await provider(
      [
        { role: 'system', content: '你是一个任务规划 AI，只返回 JSON 格式的执行计划。' },
        { role: 'user', content: planPrompt }
      ],
      model,
      () => {},
      undefined,
      undefined
    )

    const jsonMatch = result.fullText.match(/\[[\s\S]*\]/)
    if (jsonMatch) {
      const planSteps = JSON.parse(jsonMatch[0]) as Array<{
        agentId: string
        agentName: string
        description: string
      }>

      const steps: TaskPlanStep[] = planSteps
        .filter(step => enabledAgents.some(agent => agent.id === step.agentId))
        .map((step, index) => ({
          id: `${planId}-step-${index}`,
          agentId: step.agentId,
          agentName: step.agentName,
          description: step.description,
          status: 'pending' as const
        }))

      if (steps.length > 0) {
        return {
          id: planId,
          conversationId,
          userRequest,
          steps,
          status: 'planning',
          createdAt: Date.now()
        }
      }
    }
  } catch (error) {
    logger.error(TAG, 'Failed to create task plan via AI:', error)
  }

  return buildHeuristicPlan(
    planId,
    conversationId,
    userRequest,
    enabledAgents,
    options.agentMode === 'decade' ? 'decade' : 'auto'
  )
}
