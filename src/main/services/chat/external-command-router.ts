import { PlanRepo } from '../../database/repositories'
import { WorkflowRepo } from '../../database/repositories/workflow.repository'
import { WorkflowRunRepo } from '../../database/repositories/workflow-run.repository'
import { getConfig } from '../config/store'
import { getIntegrationBotRuntimeSnapshot } from '../integrations/integration-bot-registry'
import { executeWorkflow } from '../workflow/workflow-executor'
import type { ExternalConversationPayload, ExternalConversationReply, Workflow } from '../../../shared/types'
import { logger } from '../../../shared/utils/logger'
import { resolveConversationModel } from './default-model-resolver'

const TAG = 'ExternalCommandRouter'
const MAX_LIST_ITEMS = 8

type CommandName =
  | 'help'
  | 'status'
  | 'workflow_list'
  | 'workflow_run'
  | 'workflow_runs'
  | 'dispatch_list'
  | 'unknown'

interface ParsedCommand {
  name: CommandName
  args?: string
}

export async function tryHandleExternalCommand(
  payload: ExternalConversationPayload,
  localConversationId: string
): Promise<ExternalConversationReply | null> {
  const commandText = extractTextCommand(payload)
  if (!commandText) return null

  const parsed = parseCommand(commandText)
  if (!parsed) return null

  try {
    switch (parsed.name) {
      case 'help':
        return { replyText: buildHelpReply() }
      case 'status':
        return { replyText: buildStatusReply() }
      case 'workflow_list':
        return { replyText: buildWorkflowListReply() }
      case 'workflow_run':
        return await buildWorkflowRunReply(parsed.args || '')
      case 'workflow_runs':
        return { replyText: buildWorkflowRunsReply() }
      case 'dispatch_list':
        return { replyText: buildDispatchListReply(localConversationId) }
      case 'unknown':
        return { replyText: buildUnknownCommandReply(commandText) }
      default:
        return null
    }
  } catch (error: any) {
    logger.error(TAG, 'Failed to execute external command:', error)
    return {
      replyText: `执行 IM 指令失败：${error?.message || '未知错误'}`
    }
  }
}

function extractTextCommand(payload: ExternalConversationPayload): string {
  return payload.contents
    .filter(item => item.type === 'text')
    .map(item => item.text?.trim() || '')
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function parseCommand(text: string): ParsedCommand | null {
  const normalized = normalizeCommandText(text)
  const lower = normalized.toLowerCase()

  if (matchesExact(lower, ['/help', 'help', '帮助', '菜单', '命令']) || looksLikeHelpIntent(normalized)) {
    return { name: 'help' }
  }

  if (matchesExact(lower, ['/status', 'status', '状态', '运行状态']) || looksLikeStatusIntent(normalized)) {
    return { name: 'status' }
  }

  if (
    /^\/?workflow\s+list$/i.test(normalized)
    || matchesExact(normalized, ['工作流列表', '工作流 list'])
    || looksLikeWorkflowListIntent(normalized)
  ) {
    return { name: 'workflow_list' }
  }

  if (
    /^\/?workflow\s+runs?$/i.test(normalized)
    || matchesExact(normalized, ['工作流记录', '工作流运行记录', '工作流执行记录'])
    || looksLikeWorkflowRunsIntent(normalized)
  ) {
    return { name: 'workflow_runs' }
  }

  const workflowRunMatch = normalized.match(/^\/?workflow\s+run\s+(.+)$/i)
    || normalized.match(/^工作流(?:运行|执行)\s+(.+)$/)
  if (workflowRunMatch) {
    return { name: 'workflow_run', args: workflowRunMatch[1]?.trim() || '' }
  }

  const naturalWorkflowQuery = extractNaturalWorkflowRunQuery(normalized)
  if (naturalWorkflowQuery) {
    return { name: 'workflow_run', args: naturalWorkflowQuery }
  }

  if (
    /^\/?dispatch\s+list$/i.test(normalized)
    || /^\/?task\s+status$/i.test(normalized)
    || matchesExact(normalized, ['任务状态', '任务列表', '调度列表', '智能体任务'])
    || looksLikeDispatchListIntent(normalized)
  ) {
    return { name: 'dispatch_list' }
  }

  if (normalized.startsWith('/')) {
    return { name: 'unknown' }
  }

  return null
}

function normalizeCommandText(text: string): string {
  return text.trim().replace(/^／+/, '/').replace(/\s+/g, ' ')
}

function matchesExact(input: string, candidates: string[]): boolean {
  return candidates.includes(input)
}

function compactText(text: string): string {
  return text.replace(/\s+/g, '')
}

function looksLikeHelpIntent(text: string): boolean {
  const compact = compactText(text)
  return [
    '你能做什么',
    '你可以做什么',
    '怎么操作',
    '如何操作',
    '怎么用',
    '如何用',
    '有哪些能力',
    '你有什么能力'
  ].some(keyword => compact.includes(keyword))
}

function looksLikeStatusIntent(text: string): boolean {
  const compact = compactText(text)
  if (compact.includes('工作流状态') || compact.includes('任务状态')) return false
  return [
    '当前状态',
    '运行状态',
    '运行情况',
    '系统状态',
    'GoRabbit状态',
    'gorabbit状态',
    '现在怎么样',
    '现在什么情况',
    '看下状态',
    '看看状态',
    '查下状态'
  ].some(keyword => compact.includes(keyword))
}

function looksLikeWorkflowListIntent(text: string): boolean {
  const compact = compactText(text)
  return compact.includes('工作流')
    && /(列表|有哪些|有什么|看看|列出|查看|查下|查一查)/.test(compact)
    && !/(运行|执行|触发|启动|跑一下|跑下)/.test(compact)
}

function looksLikeWorkflowRunsIntent(text: string): boolean {
  const compact = compactText(text)
  return compact.includes('工作流')
    && /(记录|历史|执行情况|运行情况|最近执行|最近运行)/.test(compact)
}

function looksLikeDispatchListIntent(text: string): boolean {
  const compact = compactText(text)
  return /(任务|调度|智能体)/.test(compact)
    && /(状态|进度|列表|情况|执行中|正在跑|进行中)/.test(compact)
}

function extractNaturalWorkflowRunQuery(text: string): string {
  const compact = compactText(text)
  if (!/(运行|执行|触发|启动|跑一下|跑下|帮我跑|帮我执行|帮我运行)/.test(compact)) {
    return ''
  }

  const workflows = WorkflowRepo.list()
  const matchedByName = workflows.filter(workflow => compact.toLowerCase().includes(compactText(workflow.name).toLowerCase()))
  if (matchedByName.length === 1) {
    return matchedByName[0].name
  }

  const regexPatterns = [
    /(?:运行|执行|触发|启动)(?:一下|下|这个)?(?:工作流)?[：: ]*([^，。；!?]+)/,
    /(?:帮我跑一下|帮我跑下|帮我执行|帮我运行)(?:这个)?(?:工作流)?[：: ]*([^，。；!?]+)/,
    /把([^，。；!?]+?)(?:这个)?工作流(?:运行|执行|触发|启动)/
  ]

  for (const pattern of regexPatterns) {
    const match = text.match(pattern)
    const candidate = match?.[1]?.trim()
    if (candidate) return candidate
  }

  return ''
}

function buildHelpReply(): string {
  const botName = getConfig('botName') || 'GoRabbit'
  return [
    `${botName} 的 IM 指令如下：`,
    '- /help：查看命令菜单',
    '- /status：查看当前运行状态',
    '- /workflow list：查看可用工作流',
    '- /workflow run <工作流名称或ID> [key=value]：后台触发工作流',
    '- /workflow runs：查看最近工作流执行记录',
    '- /dispatch list：查看当前智能体任务/调度状态',
    '',
    '同时也支持自然表达，例如：',
    '- 帮我看下当前状态',
    '- 现在有哪些工作流',
    '- 帮我运行日报汇总工作流',
    '- 看下现在有什么任务在跑',
    '',
    '说明：关闭桌面窗口后，如果开启了托盘驻留，GoRabbit 仍会继续监听钉钉/飞书消息。'
  ].join('\n')
}

function buildUnknownCommandReply(commandText: string): string {
  return [
    `未识别的指令：${commandText}`,
    '可先发送 /help 查看当前支持的 IM 指令，或直接用自然语言描述你想让 GoRabbit 做什么。'
  ].join('\n')
}

function buildStatusReply(): string {
  const resolvedModel = resolveConversationModel()
  const workflows = WorkflowRepo.list()
  const workflowEnabledCount = workflows.filter(item => item.isEnabled).length
  const activePlans = PlanRepo.listActive()
  const botSnapshots = getIntegrationBotRuntimeSnapshot().filter(item => item.isActive)
  const onlineCount = botSnapshots.filter(item => item.runtimeStatus === 'running').length
  const minimizeToTray = (getConfig('minimizeToTray') as boolean | undefined) ?? true
  const storageRootPath = (getConfig('storageRootPath') || '').trim()
  const modelLabel = resolvedModel
    ? `${resolvedModel.provider.name} / ${resolvedModel.modelName}`
    : '未配置可用模型'

  const lines = [
    'GoRabbit 当前状态：',
    `- 时间：${formatDateTime(Date.now())}`,
    `- 后台驻留：${minimizeToTray ? '已开启（关闭窗口后驻留托盘）' : '未开启'}`,
    `- 模型：${modelLabel}`,
    `- IM 入口：${botSnapshots.length} 个已启用，${onlineCount} 个在线`,
    ...buildBotStatusLines(botSnapshots),
    `- 工作流：${workflowEnabledCount}/${workflows.length} 已启用`,
    `- 智能体任务：${activePlans.length} 个进行中`,
    `- 资源存储：${storageRootPath || '系统默认目录'}`
  ]

  return lines.join('\n')
}

function buildBotStatusLines(
  botSnapshots: ReturnType<typeof getIntegrationBotRuntimeSnapshot>
): string[] {
  if (botSnapshots.length === 0) {
    return ['- IM 明细：当前没有已启用的钉钉/飞书入口']
  }

  return botSnapshots.slice(0, MAX_LIST_ITEMS).map(item => {
    const heartbeat = item.lastHeartbeat > 0 ? `，最近心跳 ${formatRelativeTime(item.lastHeartbeat)}` : ''
    return `  · ${item.type === 'feishu' ? '飞书' : '钉钉'} / ${item.name}：${formatBotRuntimeStatus(item.runtimeStatus)}${heartbeat}`
  })
}

function buildWorkflowListReply(): string {
  const workflows = WorkflowRepo.list()
    .sort((a, b) => Number(b.isEnabled) - Number(a.isEnabled) || a.name.localeCompare(b.name, 'zh-CN'))

  if (workflows.length === 0) {
    return '当前还没有工作流，可先在工作流中心创建后再通过自然语言或 /workflow run 触发。'
  }

  const enabledCount = workflows.filter(item => item.isEnabled).length
  const lines = [
    `当前共有 ${workflows.length} 个工作流，其中 ${enabledCount} 个已启用：`,
    ...workflows.slice(0, MAX_LIST_ITEMS).map(item =>
      `- ${item.name} [${item.isEnabled ? '启用' : '禁用'}] · ID: ${item.id}`
    )
  ]

  if (workflows.length > MAX_LIST_ITEMS) {
    lines.push(`- 其余 ${workflows.length - MAX_LIST_ITEMS} 个请在桌面端工作流列表中查看`)
  }

  lines.push('', '可直接发送：/workflow run <工作流名称或ID>，或者说“帮我运行某某工作流”')
  return lines.join('\n')
}

async function buildWorkflowRunReply(rawArgs: string): Promise<ExternalConversationReply> {
  const { workflowQuery, inputs } = parseWorkflowRunArgs(rawArgs)
  if (!workflowQuery) {
    return {
      replyText: '请提供要运行的工作流名称或 ID，例如：/workflow run 日报汇总 source=dingtalk'
    }
  }

  const resolved = resolveWorkflow(workflowQuery)
  if (resolved.type === 'missing') {
    return {
      replyText: `未找到工作流：${workflowQuery}\n可先发送“现在有哪些工作流”或 /workflow list 查看可用工作流。`
    }
  }

  if (resolved.type === 'ambiguous') {
    return {
      replyText: [
        '匹配到多个工作流，请改用更精确的名称或 ID：',
        ...resolved.matches.map(item => `- ${item.name} · ${item.id}`)
      ].join('\n')
    }
  }

  const workflow = resolved.workflow
  if (!workflow.isEnabled) {
    return { replyText: `工作流「${workflow.name}」当前已禁用，无法触发。` }
  }

  if (!workflow.nodes.some(node => node.type === 'start')) {
    return { replyText: `工作流「${workflow.name}」缺少开始节点，无法执行。` }
  }

  void executeWorkflow(workflow, null, Object.keys(inputs).length > 0 ? inputs : undefined)
    .catch(error => logger.error(TAG, `Workflow ${workflow.id} failed in background run:`, error))

  const inputText = Object.keys(inputs).length > 0
    ? Object.entries(inputs).map(([key, value]) => `${key}=${value}`).join(', ')
    : '无'

  return {
    replyText: [
      `已在后台触发工作流「${workflow.name}」。`,
      `- 工作流 ID：${workflow.id}`,
      `- 输入参数：${inputText}`,
      '- 可稍后发送“看下工作流运行记录”或 /workflow runs 查看执行记录。'
    ].join('\n')
  }
}

function parseWorkflowRunArgs(rawArgs: string): { workflowQuery: string; inputs: Record<string, string> } {
  const tokens = rawArgs.split(/\s+/).filter(Boolean)
  const inputStartIndex = tokens.findIndex(token => token.includes('=') && token.indexOf('=') > 0)
  const workflowTokens = inputStartIndex === -1 ? tokens : tokens.slice(0, inputStartIndex)
  const inputTokens = inputStartIndex === -1 ? [] : tokens.slice(inputStartIndex)

  const inputs: Record<string, string> = {}
  for (const token of inputTokens) {
    const separatorIndex = token.indexOf('=')
    if (separatorIndex <= 0) continue
    const key = token.slice(0, separatorIndex).trim()
    const value = token.slice(separatorIndex + 1).trim()
    if (!key || !value) continue
    inputs[key] = value
  }

  return {
    workflowQuery: workflowTokens.join(' ').trim(),
    inputs
  }
}

function resolveWorkflow(workflowQuery: string):
  | { type: 'resolved'; workflow: Workflow }
  | { type: 'missing' }
  | { type: 'ambiguous'; matches: Workflow[] } {
  const workflows = WorkflowRepo.list()
  const normalizedQuery = workflowQuery.trim().toLowerCase()
  if (!normalizedQuery) return { type: 'missing' }

  const exact = workflows.find(item =>
    item.id.toLowerCase() === normalizedQuery || item.name.trim().toLowerCase() === normalizedQuery
  )
  if (exact) {
    return { type: 'resolved', workflow: exact }
  }

  const matches = workflows.filter(item =>
    item.id.toLowerCase().startsWith(normalizedQuery)
    || item.name.trim().toLowerCase().includes(normalizedQuery)
  )

  if (matches.length === 0) return { type: 'missing' }
  if (matches.length > 1) return { type: 'ambiguous', matches: matches.slice(0, MAX_LIST_ITEMS) }
  return { type: 'resolved', workflow: matches[0] }
}

function buildWorkflowRunsReply(): string {
  const runs = WorkflowRunRepo.listAll(MAX_LIST_ITEMS)
  if (runs.length === 0) {
    return '最近还没有工作流执行记录。'
  }

  return [
    '最近工作流执行记录：',
    ...runs.map(run =>
      `- ${run.workflowName} · ${formatRunStatus(run.status)} · ${formatDateTime(run.startedAt)}`
    )
  ].join('\n')
}

function buildDispatchListReply(localConversationId: string): string {
  const currentConversationPlans = PlanRepo.getByConversation(localConversationId)
  const activeCurrentConversationPlans = currentConversationPlans.filter(item =>
    item.status === 'planning' || item.status === 'executing'
  )
  const plans = activeCurrentConversationPlans.length > 0
    ? activeCurrentConversationPlans
    : PlanRepo.listActive()

  if (plans.length === 0) {
    return '当前没有进行中的智能体任务。'
  }

  return [
    activeCurrentConversationPlans.length > 0 ? '当前会话任务状态：' : '当前全局任务状态：',
    ...plans.slice(0, MAX_LIST_ITEMS).map(plan =>
      `- ${plan.userRequest.slice(0, 32)}${plan.userRequest.length > 32 ? '…' : ''} · ${formatPlanStatus(plan.status)} · ${plan.steps.length} 步`
    )
  ].join('\n')
}

function formatBotRuntimeStatus(status: ReturnType<typeof getIntegrationBotRuntimeSnapshot>[number]['runtimeStatus']): string {
  switch (status) {
    case 'running':
      return '在线'
    case 'connecting':
      return '连接中'
    case 'error':
      return '异常'
    case 'stopped':
      return '已停止'
    case 'unconfigured':
      return '未配置'
    default:
      return status
  }
}

function formatRunStatus(status: 'running' | 'completed' | 'failed'): string {
  if (status === 'running') return '执行中'
  if (status === 'completed') return '已完成'
  return '失败'
}

function formatPlanStatus(status: 'planning' | 'executing' | 'completed' | 'failed' | 'cancelled'): string {
  switch (status) {
    case 'planning':
      return '规划中'
    case 'executing':
      return '执行中'
    case 'completed':
      return '已完成'
    case 'failed':
      return '失败'
    case 'cancelled':
      return '已取消'
    default:
      return status
  }
}

function formatDateTime(timestamp: number): string {
  return new Date(timestamp).toLocaleString('zh-CN', { hour12: false })
}

function formatRelativeTime(timestamp: number): string {
  const diffSeconds = Math.max(1, Math.floor((Date.now() - timestamp) / 1000))
  if (diffSeconds < 60) return `${diffSeconds} 秒前`
  if (diffSeconds < 3600) return `${Math.floor(diffSeconds / 60)} 分钟前`
  if (diffSeconds < 86400) return `${Math.floor(diffSeconds / 3600)} 小时前`
  return `${Math.floor(diffSeconds / 86400)} 天前`
}
