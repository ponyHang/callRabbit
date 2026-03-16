import { registerWebFetchTool } from './web-fetch.tool'
import { registerMemoryTools } from './memory-tool'
import { registerSystemInfoTool } from './system-info.tool'
import { registerSendMessageTool } from './send-message.tool'
import { registerScreenshotTool } from './screenshot.tool'
import { registerFileTools } from './file-tools'
import { registerShellExecTool } from './shell-exec.tool'
import { registerTaskScheduleTools } from './task-schedule.tool'
import { registerDesktopTools } from './desktop.tool'
import { registerPlanQueryTool } from './plan-query.tool'
import { registerPlanCancelTool } from './plan-cancel.tool'
import { registerWorkflowTriggerTool } from './workflow-trigger.tool'
import { registerWorkflowListTool } from './workflow-list.tool'
import { registerWorkflowCreateTool } from './workflow-create.tool'
import { registerKnowledgeSearchTool } from './knowledge-search.tool'
import { registerVideoRenderRemotionTool } from './video-render-remotion.tool'
import { registerMcpManagementTools } from './mcp.tool'
import { registerAgentDispatchTools } from './agent-dispatch.tool'
import { registerPptGenerateHtmlTool } from './ppt-generate-html.tool'
import { registerImageGenerateTool } from './image-generate.tool'
import { registerPlatformQueryTool } from './platform-query.tool'
import { registerCoPawControlTool } from './copaw-control.tool'
import { logger } from '../../../../shared/utils/logger'

const TAG = 'BuiltinTools'

export function registerAllBuiltinTools(): void {
  logger.info(TAG, 'Registering all built-in tools...')
  registerWebFetchTool()
  registerMemoryTools()
  registerSystemInfoTool()
  registerSendMessageTool()
  registerScreenshotTool()
  registerFileTools()
  registerShellExecTool()
  registerTaskScheduleTools()
  registerDesktopTools()
  registerPlanQueryTool()
  registerPlanCancelTool()
  registerWorkflowTriggerTool()
  registerWorkflowListTool()
  registerWorkflowCreateTool()
  registerKnowledgeSearchTool()
  registerVideoRenderRemotionTool()
  registerMcpManagementTools()
  registerAgentDispatchTools()
  registerPptGenerateHtmlTool()
  registerImageGenerateTool()
  registerPlatformQueryTool()
  registerCoPawControlTool()
  logger.info(TAG, 'All built-in tools registered')
}
