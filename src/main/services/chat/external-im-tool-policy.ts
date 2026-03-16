import type { ToolDefinition } from '../../../shared/types'
import { getToolDefinitions } from '../tools/tool-registry'

const SAFE_EXTERNAL_IM_TOOL_NAMES = new Set([
  'system_info',
  'knowledge_search',
  'workflow_list',
  'workflow_trigger',
  'workflow_create',
  'agent_list',
  'agent_dispatch',
  'plan_query',
  'plan_cancel',
  'task_schedule',
  'task_list',
  'task_cancel',
  'ppt_generate_html',
  'open_url',
  'open_path',
  'desktop_notify',
  'send_message',
  'file_read',
  'file_list',
  'file_search',
  'file_tree',
  'screenshot'
])

export const EXTERNAL_IM_AUTO_OPERATE_PROMPT = `
[IM 自然操作模式]
- 用户可以直接用自然语言操作 GoRabbit，不要求必须使用 / 命令。
- 当用户是在查询状态、查看工作流、触发工作流、查询知识、生成 PPT、查看或搜索本地文件、打开目录、发送通知、创建定时任务、查看任务进度、多智能体协作时，优先使用工具直接执行，不要只停留在建议层。
- 对于“帮我看看”“帮我查一下”“帮我运行”“帮我生成”“帮我打开”“帮我发个消息”“帮我定时提醒”这类请求，先理解真实意图，再调用本地工具完成。
- 执行后明确反馈三件事：已做什么、结果是什么、下一步还能继续做什么。
- 如果当前 IM 白名单工具仍无法安全完成请求，要明确说明限制，并给出替代方案。
- 除非用户明确要求并且系统已开启高权限模式，否则不要使用高风险系统能力；当前 IM 入口默认只开放安全白名单工具。
- 对于复杂、多步骤、需要拆分角色的任务，可主动使用多智能体协作能力处理。
`

export function getExternalImToolDefinitions(maxPermissionMode: boolean): ToolDefinition[] {
  const allTools = getToolDefinitions()
  if (maxPermissionMode) return allTools
  return allTools.filter(tool => SAFE_EXTERNAL_IM_TOOL_NAMES.has(tool.name))
}
