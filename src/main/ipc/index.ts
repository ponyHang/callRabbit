import { registerConfigIpc } from './config.ipc'
import { registerModelIpc } from './model.ipc'
import { registerChatIpc } from './chat.ipc'
import { registerMemoryIpc } from './memory.ipc'
import { registerRoleIpc } from './role.ipc'
import { registerEnvIpc } from './env.ipc'
import { registerIntegrationIpc } from './integration.ipc'
import { registerDingTalkBotIpc } from './dingtalk-bot.ipc'
import { registerToolIpc } from './tool.ipc'
import { registerSkillIpc } from './skill.ipc'
import { registerLearningIpc } from './learning.ipc'
import { registerAgentIpc } from './agent.ipc'
import { registerDispatchIpc } from './dispatch.ipc'
import { registerWorkflowIpc } from './workflow.ipc'
import { registerKnowledgeIpc } from './knowledge.ipc'
import { registerDataIpc } from './data.ipc'
import { registerWindowIpc } from './window.ipc'
import { registerMcpIpc } from './mcp.ipc'
import { registerPlatformIpc } from './platform.ipc'

export function registerAllIpc(): void {
  registerConfigIpc()
  registerModelIpc()
  registerChatIpc()
  registerMemoryIpc()
  registerRoleIpc()
  registerEnvIpc()
  registerIntegrationIpc()
  registerDingTalkBotIpc()
  registerToolIpc()
  registerSkillIpc()
  registerLearningIpc()
  registerAgentIpc()
  registerDispatchIpc()
  registerWorkflowIpc()
  registerKnowledgeIpc()
  registerMcpIpc()
  registerPlatformIpc()
  registerDataIpc()
  registerWindowIpc()
}
