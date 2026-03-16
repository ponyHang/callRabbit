import type { TaskPlan, Workflow, WorkflowStepEvent } from '../../../shared/types'
import { parseChatAttachmentContent } from '../../../shared/utils/chat-attachment-content'
import { buildChatUiRecordMarker } from '../../../shared/utils/chat-ui-record'

function trimText(value: string, maxLength: number): string {
  const normalized = String(value || '').trim()
  if (!normalized) return ''
  if (normalized.length <= maxLength) return normalized
  return `${normalized.slice(0, maxLength)}...`
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function escapeFence(value: string): string {
  return value.replace(/```/g, '``\\`')
}

function buildDetails(summary: string, body: string, open = false): string {
  if (!body.trim()) return ''
  return [
    `<details${open ? ' open' : ''}>`,
    `<summary>${escapeHtml(summary)}</summary>`,
    '',
    body.trim(),
    '</details>'
  ].join('\n')
}

function normalizeRecordContent(value?: string): { text: string; attachmentCount: number } {
  const parsed = parseChatAttachmentContent(String(value || ''))
  const text = trimText(parsed.text, 1200)
  return {
    text,
    attachmentCount: parsed.attachments.length
  }
}

function taskStatusLabel(status: TaskPlan['status']): string {
  switch (status) {
    case 'planning': return '规划中'
    case 'executing': return '执行中'
    case 'completed': return '已完成'
    case 'failed': return '失败'
    case 'cancelled': return '已取消'
    default: return status
  }
}

function workflowStatusLabel(status: 'running' | 'completed' | 'failed'): string {
  switch (status) {
    case 'running': return '执行中'
    case 'completed': return '已完成'
    case 'failed': return '失败'
    default: return status
  }
}

function stepStatusLabel(status: TaskPlan['steps'][number]['status'] | WorkflowStepEvent['status']): string {
  switch (status) {
    case 'pending': return '待执行'
    case 'running': return '执行中'
    case 'completed': return '已完成'
    case 'failed': return '失败'
    case 'cancelled': return '已取消'
    case 'skipped': return '已跳过'
    default: return status
  }
}

function buildTaskStepDetail(plan: TaskPlan, index: number): string {
  const step = plan.steps[index]
  const normalized = normalizeRecordContent(step.output || step.error || '')
  const lines = [
    `**状态**：${stepStatusLabel(step.status)}`,
    `**执行智能体**：${step.agentName}`,
    `**步骤说明**：${step.description}`
  ]

  if (normalized.attachmentCount > 0) {
    lines.push(`**附带内容**：包含 ${normalized.attachmentCount} 个附件/图片结果`)
  }
  if (normalized.text) {
    lines.push('**过程摘要**：')
    lines.push('')
    lines.push('```text')
    lines.push(escapeFence(normalized.text))
    lines.push('```')
  }

  return lines.join('\n')
}

export function buildTaskPlanRecordMessage(plan: TaskPlan): string {
  const completedCount = plan.steps.filter(step => step.status === 'completed').length
  const failedCount = plan.steps.filter(step => step.status === 'failed').length
  const cancelledCount = plan.steps.filter(step => step.status === 'cancelled').length

  const stepPreview = plan.steps
    .map((step, index) => `${index + 1}. ${step.agentName} · ${stepStatusLabel(step.status)} · ${step.description}`)
    .join('\n')

  const stepDetails = plan.steps
    .map((step, index) => {
      const detail = buildTaskStepDetail(plan, index)
      if (!detail) return ''
      return buildDetails(`步骤 ${index + 1} · ${step.agentName} · ${stepStatusLabel(step.status)}`, detail)
    })
    .filter(Boolean)
    .join('\n\n')

  const body = [
    buildChatUiRecordMarker('task'),
    '### Agent 任务记录',
    '',
    `- **状态**：${taskStatusLabel(plan.status)}`,
    `- **原始任务**：${trimText(plan.userRequest, 220)}`,
    `- **步骤统计**：${completedCount}/${plan.steps.length} 完成${failedCount > 0 ? `，${failedCount} 失败` : ''}${cancelledCount > 0 ? `，${cancelledCount} 取消` : ''}`,
    '',
    buildDetails(`查看执行摘要（${plan.steps.length} 个步骤）`, stepPreview, true),
    stepDetails
  ].filter(Boolean)

  return body.join('\n\n')
}

function buildWorkflowStepDetail(step: WorkflowStepEvent): string {
  const normalized = normalizeRecordContent(step.output || step.error || '')
  const lines = [
    `**状态**：${stepStatusLabel(step.status)}`,
    `**节点名称**：${step.nodeLabel}`
  ]

  if (normalized.attachmentCount > 0) {
    lines.push(`**附带内容**：包含 ${normalized.attachmentCount} 个附件/图片结果`)
  }
  if (normalized.text) {
    lines.push('**节点输出**：')
    lines.push('')
    lines.push('```text')
    lines.push(escapeFence(normalized.text))
    lines.push('```')
  }

  return lines.join('\n')
}

export function buildWorkflowRecordMessage(
  workflow: Workflow,
  status: 'running' | 'completed' | 'failed',
  steps: WorkflowStepEvent[],
  finalOutput?: string
): string {
  const execNodeIds = new Set(
    workflow.nodes
      .filter(node => node.type !== 'start' && node.type !== 'end')
      .map(node => node.id)
  )
  const execSteps = steps.filter(step => execNodeIds.has(step.nodeId))
  const completedCount = execSteps.filter(step => step.status === 'completed').length
  const failedCount = execSteps.filter(step => step.status === 'failed').length
  const preview = execSteps
    .map((step, index) => `${index + 1}. ${step.nodeLabel} · ${stepStatusLabel(step.status)}`)
    .join('\n')

  const detailBlocks = execSteps
    .map((step, index) => buildDetails(`节点 ${index + 1} · ${step.nodeLabel} · ${stepStatusLabel(step.status)}`, buildWorkflowStepDetail(step)))
    .join('\n\n')

  const finalSummary = normalizeRecordContent(finalOutput).text

  return [
    buildChatUiRecordMarker('workflow'),
    '### 工作流执行记录',
    '',
    `- **工作流**：${workflow.name}`,
    `- **状态**：${workflowStatusLabel(status)}`,
    `- **节点统计**：${completedCount}/${execSteps.length || workflow.nodes.length} 完成${failedCount > 0 ? `，${failedCount} 失败` : ''}`,
    finalSummary ? `- **最终输出摘要**：${trimText(finalSummary, 220)}` : '',
    '',
    preview ? buildDetails(`查看执行过程（${execSteps.length} 个节点）`, preview, true) : '',
    detailBlocks
  ].filter(Boolean).join('\n\n')
}

export function buildScheduledTaskRecordMessage(input: {
  taskName: string
  taskId: string
  success: boolean
  output: string
  timestamp: number
}): string {
  const normalized = normalizeRecordContent(input.output)
  const statusLabel = input.success ? '已完成' : '失败'
  const detail = normalized.text
    ? [
        `**任务 ID**：${input.taskId}`,
        `**执行时间**：${new Date(input.timestamp).toLocaleString()}`,
        `**输出**：`,
        '',
        '```text',
        escapeFence(normalized.text),
        '```'
      ].join('\n')
    : `**任务 ID**：${input.taskId}\n**执行时间**：${new Date(input.timestamp).toLocaleString()}`

  return [
    buildChatUiRecordMarker('scheduled-task'),
    '### 定时任务执行记录',
    '',
    `- **任务名称**：${input.taskName}`,
    `- **状态**：${statusLabel}`,
    normalized.attachmentCount > 0 ? `- **附带内容**：包含 ${normalized.attachmentCount} 个附件/图片结果` : '',
    '',
    buildDetails(`查看任务输出 · ${input.taskName}`, detail, true)
  ].filter(Boolean).join('\n\n')
}
