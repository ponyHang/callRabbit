import type { ToolDefinition } from '../../../../shared/types'
import { registerTool } from '../tool-registry'
import { PlanRepo } from '../../../database/repositories/plan.repository'

const def: ToolDefinition = {
  name: 'plan_cancel',
  description: '取消正在执行的任务计划。当用户说"停止"、"取消任务"等时使用此工具。',
  category: 'custom',
  parameters: {
    type: 'object',
    properties: {
      planId: {
        type: 'string',
        description: '要取消的计划ID。如不知道ID，先用 plan_query 查询。'
      }
    },
    required: ['planId']
  }
}

export function registerPlanCancelTool(): void {
  registerTool(def, async (args: Record<string, any>) => {
    const { planId } = args
    const plan = PlanRepo.getById(planId)
    if (!plan) return `未找到计划: ${planId}`
    if (plan.status === 'cancelled' || plan.status === 'completed') {
      return `计划已经是 ${plan.status} 状态，无需取消。`
    }
    const updatedSteps = plan.steps.map(s =>
      s.status === 'pending' || s.status === 'running'
        ? { ...s, status: 'cancelled' as const }
        : s
    )
    PlanRepo.update(planId, { status: 'cancelled', steps: updatedSteps, completedAt: Date.now() })
    return `计划「${plan.userRequest.slice(0, 40)}」已取消。`
  })
}
