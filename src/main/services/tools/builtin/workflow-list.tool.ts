import type { ToolDefinition } from '../../../../shared/types'
import { registerTool } from '../tool-registry'
import { WorkflowRepo } from '../../../database/repositories/workflow.repository'

const def: ToolDefinition = {
  name: 'workflow_list',
  description: '列出所有已配置的工作流，包括ID、名称、描述、状态。用于了解可触发哪些工作流。',
  category: 'custom',
  parameters: {
    type: 'object',
    properties: {
      enabledOnly: {
        type: 'boolean',
        description: '是否只返回已启用的工作流（默认false返回全部）'
      }
    },
    required: []
  }
}

export function registerWorkflowListTool(): void {
  registerTool(def, async (args: Record<string, any>) => {
    const { enabledOnly = false } = args
    const workflows = WorkflowRepo.list()
    const filtered = enabledOnly ? workflows.filter(w => w.isEnabled) : workflows

    if (filtered.length === 0) {
      return enabledOnly ? '当前没有已启用的工作流。' : '当前没有任何工作流，请先在工作流视图中创建。'
    }

    const lines = filtered.map(w => {
      const nodeCount = w.nodes.filter(n => n.type !== 'start' && n.type !== 'end').length
      const status = w.isEnabled ? '✓ 启用' : '○ 禁用'
      const desc = w.description ? `  描述: ${w.description}` : ''
      return `[${status}] ${w.name}\n  ID: ${w.id}\n  节点数: ${nodeCount}${desc}`
    })

    return `共找到 ${filtered.length} 个工作流：\n\n${lines.join('\n\n')}`
  })
}
