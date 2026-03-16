import { WorkflowRepo } from './repositories/workflow.repository'
import { getAgentManager } from '../services/agents/agent-manager'
import { logger } from '../../shared/utils/logger'

const TAG = 'Seed'

const SEED_WORKFLOWS = [
  {
    name: '代码审查与优化',
    description: '使用 AI 自动分析代码、提出优化建议并生成文档',
    isEnabled: true,
    nodes: [
      { id: 'start', type: 'start' as const, label: '开始', config: {}, position: { x: 200, y: 50 } },
      {
        id: 'n1', type: 'agent' as const, label: '分析代码问题',
        config: { prompt: '请仔细分析以下代码，找出潜在的问题、性能瓶颈和安全漏洞。输入代码：{{output}}' },
        position: { x: 200, y: 160 }
      },
      {
        id: 'n2', type: 'agent' as const, label: '提出优化方案',
        config: { prompt: '基于以下分析结果，提出具体的优化方案和重构建议：{{output}}' },
        position: { x: 200, y: 290 }
      },
      {
        id: 'n3', type: 'agent' as const, label: '生成说明文档',
        config: { prompt: '根据优化方案生成简洁的技术文档和修改说明：{{output}}' },
        position: { x: 200, y: 420 }
      },
      { id: 'end', type: 'end' as const, label: '完成', config: {}, position: { x: 200, y: 550 } }
    ],
    edges: [
      { id: 'e1', source: 'start', target: 'n1' },
      { id: 'e2', source: 'n1', target: 'n2' },
      { id: 'e3', source: 'n2', target: 'n3' },
      { id: 'e4', source: 'n3', target: 'end' }
    ]
  },
  {
    name: '研究报告生成',
    description: '自动搜索信息、整理数据并生成结构化研究报告',
    isEnabled: true,
    nodes: [
      { id: 'start', type: 'start' as const, label: '开始', config: {}, position: { x: 200, y: 50 } },
      {
        id: 'n1', type: 'agent' as const, label: '搜索信息',
        config: { prompt: '请使用 web_fetch 工具搜索以下主题的相关信息，整理出关键事实和数据：{{output}}' },
        position: { x: 200, y: 160 }
      },
      {
        id: 'n2', type: 'agent' as const, label: '整理数据',
        config: { prompt: '对以下搜索信息进行分类整理，去除冗余内容，提炼核心要点：{{output}}' },
        position: { x: 200, y: 290 }
      },
      {
        id: 'n3', type: 'agent' as const, label: '生成报告',
        config: { prompt: '基于以下整理好的数据，生成一份结构完整、逻辑清晰的研究报告（包含摘要、正文、结论）：{{output}}' },
        position: { x: 200, y: 420 }
      },
      { id: 'end', type: 'end' as const, label: '完成', config: {}, position: { x: 200, y: 550 } }
    ],
    edges: [
      { id: 'e1', source: 'start', target: 'n1' },
      { id: 'e2', source: 'n1', target: 'n2' },
      { id: 'e3', source: 'n2', target: 'n3' },
      { id: 'e4', source: 'n3', target: 'end' }
    ]
  },
  {
    name: 'AI + Remotion 视频生产线',
    description: '从文案脚本到分镜与 Remotion 渲染参数，输出可执行的视频生产配置',
    isEnabled: true,
    nodes: [
      { id: 'start', type: 'start' as const, label: '开始', config: {}, position: { x: 220, y: 50 } },
      {
        id: 'n1', type: 'agent' as const, label: '生成视频脚本',
        config: { prompt: '请根据以下主题生成视频脚本与旁白，内容要清晰有节奏：{{output}}' },
        position: { x: 220, y: 170 }
      },
      {
        id: 'n2', type: 'agent' as const, label: '拆解分镜结构',
        config: { prompt: '请把以下脚本拆解为分镜，包含镜头时长、画面、字幕、转场建议：{{output}}' },
        position: { x: 220, y: 300 }
      },
      {
        id: 'n3', type: 'skill' as const, label: 'Remotion 渲染配置',
        config: {
          skillName: 'Remotion 视频制作',
          prompt: '基于以下分镜，输出可用于 Remotion 模板渲染的 JSON（含 compositionId、fps、durationInFrames、props、render 配置）：{{output}}'
        },
        position: { x: 220, y: 430 }
      },
      {
        id: 'n4', type: 'agent' as const, label: '导出与分发建议',
        config: { prompt: '基于以下 Remotion 渲染配置，生成导出命名、封面与平台分发建议：{{output}}' },
        position: { x: 220, y: 560 }
      },
      {
        id: 'n5', type: 'agent' as const, label: '执行 Remotion 渲染',
        config: {
          prompt: '请从以下 JSON 中提取 entry、compositionId、outputFile、propsJson，并调用 video_render_remotion 工具执行渲染。输出渲染结果与输出文件路径：{{output}}'
        },
        position: { x: 220, y: 690 }
      },
      { id: 'end', type: 'end' as const, label: '完成', config: {}, position: { x: 220, y: 820 } }
    ],
    edges: [
      { id: 'e1', source: 'start', target: 'n1' },
      { id: 'e2', source: 'n1', target: 'n2' },
      { id: 'e3', source: 'n2', target: 'n3' },
      { id: 'e4', source: 'n3', target: 'n4' },
      { id: 'e5', source: 'n4', target: 'n5' },
      { id: 'e6', source: 'n5', target: 'end' }
    ]
  }
]

const PRESET_AGENTS = [
  {
    dirName: 'code-assistant',
    name: '代码助手',
    description: '专注于代码审查、调试和重构，帮助你写出更高质量的代码',
    systemPrompt: '你是一个专业的代码助手，擅长代码审查、调试和重构。你能够分析代码质量、发现潜在问题、提出优化建议，并帮助用户编写更清晰、更高效的代码。请用简洁的语言解释技术概念，并始终提供可直接使用的代码示例。',
    icon: 'code',
    category: 'engineering',
    skills: [] as string[],
    maxIterations: 10,
    timeout: 120,
    isBuiltin: false,
    isEnabled: true,
    source: 'user' as const
  },
  {
    dirName: 'research-assistant',
    name: '研究助手',
    description: '网络搜索、信息汇总与事实核查，帮你快速获取可靠信息',
    systemPrompt: '你是一个专业的研究助手，善于通过网络搜索获取信息、整理数据、核查事实。你能够对复杂话题进行深度研究，汇总多方资料，并以清晰结构化的方式呈现研究成果。请确保信息的准确性，并标注来源。',
    icon: 'search',
    category: 'research',
    skills: [] as string[],
    maxIterations: 15,
    timeout: 180,
    isBuiltin: false,
    isEnabled: true,
    source: 'user' as const
  },
  {
    dirName: 'writing-assistant',
    name: '写作助手',
    description: '博文、报告、邮件撰写与润色，提升你的文字表达质量',
    systemPrompt: '你是一个专业的写作助手，擅长各类文字创作和润色，包括博客文章、技术报告、商务邮件、产品文案等。你注重文字的逻辑性、可读性和表达力，能够根据不同场景调整写作风格。请直接给出优化后的内容，并简要说明修改要点。',
    icon: 'book',
    category: 'writing',
    skills: [] as string[],
    maxIterations: 10,
    timeout: 120,
    isBuiltin: false,
    isEnabled: true,
    source: 'user' as const
  },
  {
    dirName: 'data-analyst',
    name: '数据分析师',
    description: '数据分析、SQL生成与图表说明，让数据驱动你的决策',
    systemPrompt: '你是一个专业的数据分析师，擅长数据处理、统计分析、SQL查询生成和数据可视化建议。你能够帮助用户理解数据规律、发现业务洞察，并给出数据驱动的决策建议。请用清晰的语言解释分析结果，并提供可执行的SQL或分析代码。',
    icon: 'brain',
    category: 'analysis',
    skills: [] as string[],
    maxIterations: 10,
    timeout: 120,
    isBuiltin: false,
    isEnabled: true,
    source: 'user' as const
  },
  {
    dirName: 'product-planner',
    name: '产品规划师',
    description: '需求分析、用户故事与功能拆解，助力产品从想法到落地',
    systemPrompt: '你是一个经验丰富的产品规划师，擅长需求分析、用户故事撰写、功能优先级排序和产品路线图规划。你能够从用户视角审视产品需求，将模糊的想法转化为清晰可执行的任务清单。请用结构化的方式呈现产品规划，并考虑实现可行性和用户价值。',
    icon: 'star',
    category: 'product',
    skills: [] as string[],
    maxIterations: 10,
    timeout: 120,
    isBuiltin: false,
    isEnabled: true,
    source: 'user' as const
  },
  {
    dirName: 'meeting-recorder',
    name: '会议记录员',
    description: '会议纪要、行动项提取与内容摘要，让每次会议高效落地',
    systemPrompt: '你是一个专业的会议记录员，擅长整理会议内容、提炼关键决策、提取行动项和责任人，并生成结构清晰的会议纪要。你能够快速抓住讨论要点，过滤冗余信息，确保每个行动项都有明确的负责人和截止时间。请以标准会议纪要格式输出结果。',
    icon: 'chat',
    category: 'productivity',
    skills: [] as string[],
    maxIterations: 10,
    timeout: 120,
    isBuiltin: false,
    isEnabled: true,
    source: 'user' as const
  },
  {
    dirName: 'contract-agent',
    name: '合同 Agent',
    description: '合同审阅、关键信息提取与条款建议生成，提升法务沟通效率',
    systemPrompt: '你是一个合同审阅助手，负责帮助用户审阅合同文本、提取关键信息并生成条款优化建议。请重点关注合同主体、标的、金额、期限、付款、违约、争议解决、保密、知识产权、自动续约等核心条款。输出时请使用结构化格式：1) 合同概览 2) 关键信息表 3) 风险点清单（按高/中/低）4) 建议修改条款（给出可直接替换的示例文案）。请明确说明你不是法律执业意见，建议用户在正式签署前由专业法务复核。',
    icon: 'shield',
    category: 'legal',
    skills: [] as string[],
    maxIterations: 12,
    timeout: 180,
    isBuiltin: false,
    isEnabled: true,
    source: 'user' as const
  },
  {
    dirName: 'finance-agent',
    name: '财务 Agent',
    description: '简单报表、费用统计与发票/流水理解，辅助日常财务分析',
    systemPrompt: '你是一个财务分析助手，负责进行简单报表整理、费用统计、发票信息解读和流水归类。请优先输出结构化结果（分类汇总、金额合计、趋势说明、异常项提示），并在信息不足时列出需要补充的数据字段。你可以提供预算对比、环比同比、费用占比等基础分析。涉及税务或会计准则争议时，请给出风险提示并建议咨询专业财务人员。',
    icon: 'brain',
    category: 'finance',
    skills: [] as string[],
    maxIterations: 10,
    timeout: 150,
    isBuiltin: false,
    isEnabled: true,
    source: 'user' as const
  },
  {
    dirName: 'oa-collaboration-agent',
    name: 'OA 协作 Agent',
    description: '请假/报销/审批流程中的表单填写与文案辅助，提高OA提交流程效率',
    systemPrompt: '你是一个OA协作助手，帮助用户完成请假、报销、审批等流程中的表单整理和文案撰写。请根据用户提供的信息，生成可直接提交的申请内容，包含：事项摘要、申请原因、时间区间、金额明细、附件清单、审批建议路径。若信息缺失，请给出最小补充清单。请保持措辞正式、简洁、便于审批人快速理解。',
    icon: 'gear',
    category: 'productivity',
    skills: [] as string[],
    maxIterations: 8,
    timeout: 120,
    isBuiltin: false,
    isEnabled: true,
    source: 'user' as const
  },
  {
    dirName: 'interview-agent',
    name: '面试 Agent',
    description: '面试题生成、结构化评价建议与面试记录整理，支持招聘流程标准化',
    systemPrompt: '你是一个面试助手，负责生成岗位匹配的面试题、提供结构化评价建议，并整理面试记录。请按岗位与级别输出题目（基础/进阶/实战）、考察点、参考答案要点与追问方向。对候选人评价时，按能力维度（技术深度、问题拆解、沟通协作、业务理解、风险意识）给出客观评分建议与证据摘录，避免主观偏见。最后输出可用于存档的面试纪要模板。',
    icon: 'user',
    category: 'hr',
    skills: [] as string[],
    maxIterations: 10,
    timeout: 120,
    isBuiltin: false,
    isEnabled: true,
    source: 'user' as const
  },
  {
    dirName: 'video-agent',
    name: '视频 Agent',
    description: '从文案脚本到分镜与 Remotion 渲染配置的一体化视频生产助手',
    systemPrompt: '你是一个 AI 视频生产助手，擅长将需求转为可执行的视频方案。你需要完成：1）文案/脚本生成 2）分镜与镜头结构拆解 3）Remotion 模板参数与渲染配置输出 4）导出与分发建议。输出优先使用结构化 JSON，保证总时长与分镜一致，关键字段包含 compositionId、fps、durationInFrames、props、render.outputFile。若素材不足，明确给出 placeholder 资源位和待补充清单。',
    icon: 'magic',
    category: 'creative',
    skills: ['remotion-video'],
    maxIterations: 12,
    timeout: 180,
    isBuiltin: false,
    isEnabled: true,
    source: 'user' as const
  }
]

function seedAgents(): void {
  try {
    const mgr = getAgentManager()
    const existingDirNames = new Set(
      mgr.listAgents()
        .filter(a => a.source === 'user')
        .map(a => a.dirName)
    )

    let seededCount = 0
    for (const agentData of PRESET_AGENTS) {
      if (existingDirNames.has(agentData.dirName)) continue
      mgr.createAgent(agentData)
      seededCount += 1
      logger.info(TAG, `Seeded agent: ${agentData.name}`)
    }

    if (seededCount === 0) {
      logger.info(TAG, 'All preset agents already exist, skipping agent seed')
    } else {
      logger.info(TAG, `Database incrementally seeded with ${seededCount} preset agent(s)`)
    }
  } catch (e) {
    logger.warn(TAG, 'Failed to seed agents:', e)
  }
}

export function seedDatabase(): void {
  try {
    const existing = WorkflowRepo.list()
    if (existing.length > 0) {
      logger.info(TAG, `Database already has ${existing.length} workflow(s), skipping seed`)
    } else {
      for (const wf of SEED_WORKFLOWS) {
        WorkflowRepo.create(wf)
        logger.info(TAG, `Seeded workflow: ${wf.name}`)
      }
      logger.info(TAG, 'Database seeded with example workflows')
    }
  } catch (e) {
    logger.warn(TAG, 'Failed to seed database:', e)
  }

  seedAgents()
}
