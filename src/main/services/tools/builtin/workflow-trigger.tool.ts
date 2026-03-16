import type { ToolDefinition } from '../../../../shared/types'
import { registerTool } from '../tool-registry'
import { WorkflowRepo } from '../../../database/repositories/workflow.repository'
import { WorkflowContext } from '../../workflow/workflow-context'
import { executeWorkflow } from '../../workflow/workflow-executor'

const def: ToolDefinition = {
  name: 'workflow_trigger',
  description: '触发并执行一个已配置的工作流。当用户想要运行自动化工作流时使用。',
  category: 'custom',
  parameters: {
    type: 'object',
    properties: {
      workflowId: {
        type: 'string',
        description: '工作流ID'
      },
      inputs: {
        type: 'object',
        description: '可选的输入参数',
        additionalProperties: { type: 'string' }
      }
    },
    required: ['workflowId']
  }
}

export function registerWorkflowTriggerTool(): void {
  registerTool(def, async (args: Record<string, any>) => {
    const { workflowId, inputs } = args
    const workflow = WorkflowRepo.getById(workflowId)
    if (!workflow) return `未找到工作流: ${workflowId}`
    if (!workflow.isEnabled) return `工作流「${workflow.name}」已禁用。`

    const sender = WorkflowContext.getSender()
    const execNodeCount = workflow.nodes.filter(n => n.type !== 'start' && n.type !== 'end').length

    if (sender) {
      // Fire-and-forget: execute async so tool returns immediately
      executeWorkflow(workflow, sender, inputs as Record<string, string> | undefined).catch(() => {})
      return `工作流「${workflow.name}」已启动（${execNodeCount} 个执行节点），结果将实时显示在对话中。`
    }

    return `工作流「${workflow.name}」已触发（共 ${workflow.nodes.length} 个节点）。请在工作流视图中查看执行状态。`
  })
}
