import { v4 as uuidv4 } from 'uuid'
import type { ToolDefinition } from '../../../../shared/types'
import { registerTool } from '../tool-registry'
import { WorkflowRepo } from '../../../database/repositories/workflow.repository'

const def: ToolDefinition = {
  name: 'workflow_create',
  description: '根据描述自动创建工作流。传入工作流名称和步骤定义，系统将自动构建节点和连接，并保存到数据库。创建后可用 workflow_trigger 触发运行。',
  category: 'custom',
  parameters: {
    type: 'object',
    properties: {
      name: {
        type: 'string',
        description: '工作流名称'
      },
      description: {
        type: 'string',
        description: '工作流描述（可选）'
      },
      steps: {
        type: 'array',
        description: '步骤定义列表（按顺序执行）',
        items: {
          type: 'object',
          properties: {
            type: { type: 'string', enum: ['agent', 'skill', 'condition'], description: '节点类型' },
            label: { type: 'string', description: '节点名称/标签' },
            agentId: { type: 'string', description: 'Agent节点: Agent ID' },
            skillName: { type: 'string', description: 'Skill节点: 技能目录名' },
            prompt: { type: 'string', description: 'Agent节点: 执行提示词' },
            condition: { type: 'string', description: '条件节点: 条件表达式' }
          },
          required: ['type', 'label']
        }
      }
    },
    required: ['name', 'steps']
  }
}

export function registerWorkflowCreateTool(): void {
  registerTool(def, async (args: Record<string, any>) => {
    const { name, description = '', steps = [] } = args

    if (!name || typeof name !== 'string') return '错误: 必须提供工作流名称'
    if (!Array.isArray(steps) || steps.length === 0) return '错误: 必须提供至少一个步骤'

    // Build nodes: start → step1 → step2 → ... → end
    const startNode = {
      id: 'start',
      type: 'start' as const,
      label: '开始',
      config: {},
      position: { x: 200, y: 60 }
    }

    const stepNodes = steps.map((step: any, i: number) => ({
      id: uuidv4(),
      type: (step.type || 'agent') as 'agent' | 'skill' | 'condition',
      label: step.label || `步骤${i + 1}`,
      config: {
        agentId: step.agentId,
        skillName: step.skillName,
        prompt: step.prompt,
        condition: step.condition
      },
      position: { x: 200, y: 160 + i * 120 }
    }))

    const endNode = {
      id: 'end',
      type: 'end' as const,
      label: '结束',
      config: {},
      position: { x: 200, y: 160 + steps.length * 120 }
    }

    const nodes = [startNode, ...stepNodes, endNode]

    // Build sequential edges: start → step[0] → step[1] → ... → end
    const allNodeIds = [startNode.id, ...stepNodes.map(n => n.id), endNode.id]
    const edges = allNodeIds.slice(0, -1).map((srcId, i) => ({
      id: `e-${srcId}-${allNodeIds[i + 1]}`,
      source: srcId,
      target: allNodeIds[i + 1]
    }))

    const created = WorkflowRepo.create({
      name,
      description,
      nodes,
      edges,
      isEnabled: true
    })

    return `工作流「${name}」创建成功！\nID: ${created.id}\n节点数: ${stepNodes.length} 个执行节点\n\n现在可以使用 workflow_trigger 工具触发运行：\n\`\`\`\nworkflow_trigger({ workflowId: "${created.id}" })\n\`\`\``
  })
}
