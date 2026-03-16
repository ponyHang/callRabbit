import type { ToolDefinition } from '../../../../shared/types'
import { registerTool } from '../tool-registry'
import { PlanRepo } from '../../../database/repositories/plan.repository'

const def: ToolDefinition = {
  name: 'plan_query',
  description: '查询当前或历史任务计划的执行状态。当用户询问"进度如何"、"任务完成了吗"等问题时使用此工具。',
  category: 'custom',
  parameters: {
    type: 'object',
    properties: {
      conversationId: {
        type: 'string',
        description: '对话ID（可选），不传则查询所有活跃计划'
      }
    },
    required: []
  }
}

export function registerPlanQueryTool(): void {
  registerTool(def, async () => {
    const active = PlanRepo.listActive()
    if (active.length === 0) {
      return '当前没有正在执行的任务计划。'
    }
    const lines = active.map(plan => {
      const doneSteps = plan.steps.filter(s => s.status === 'completed').length
      const totalSteps = plan.steps.length
      const stepSummary = plan.steps
        .map(s => {
          const icon = s.status === 'completed' ? '✓' : s.status === 'running' ? '▶' : s.status === 'failed' ? '✕' : '○'
          return `  ${icon} ${s.agentName}: ${s.description}`
        })
        .join('\n')
      return `计划「${plan.userRequest.slice(0, 40)}」\n状态: ${plan.status} (${doneSteps}/${totalSteps} 步)\n${stepSummary}`
    })
    return lines.join('\n\n')
  })
}
