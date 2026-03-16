import { ipcRenderer } from 'electron'
import { IPC_CHANNELS } from '../shared/constants/ipc-channels'
import type {
  Conversation,
  ChatMessage,
  ChatMessagePage,
  UploadedFile,
  UploadedFilePreview,
  ModelProviderConfig,
  Memory,
  MemoryLayer,
  Role,
  Integration,
  IntegrationMessagePayload,
  IntegrationSendResult,
  EnvCheckResult,
  AppConfig,
  StreamChunkV2,
  ToolDefinition,
  ToolCallRecord,
  ToolCallEvent,
  PermissionMode,
  Skill,
  Agent,
  TaskPlan,
  TaskPlanEvent,
  Workflow,
  ChatRequestOptions,
  McpServerConfig,
  McpServerInstallInput,
  KnowledgeItem,
  KnowledgeImportFile,
  KnowledgeTrainingResult,
  Platform
} from '../shared/types'

export const api = {
  // ---- Window ----
  windowMinimize: (): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.WINDOW_MINIMIZE),
  windowToggleMaximize: (): Promise<boolean> =>
    ipcRenderer.invoke(IPC_CHANNELS.WINDOW_TOGGLE_MAXIMIZE),
  windowIsMaximized: (): Promise<boolean> =>
    ipcRenderer.invoke(IPC_CHANNELS.WINDOW_IS_MAXIMIZED),
  windowClose: (): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.WINDOW_CLOSE),
  windowQuit: (): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.WINDOW_QUIT),

  // ---- Config ----
  configGet: <K extends keyof AppConfig>(key: K): Promise<AppConfig[K]> =>
    ipcRenderer.invoke(IPC_CHANNELS.CONFIG_GET, key),
  configSet: <K extends keyof AppConfig>(key: K, value: AppConfig[K]): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.CONFIG_SET, key, value),
  configGetAll: (): Promise<AppConfig> =>
    ipcRenderer.invoke(IPC_CHANNELS.CONFIG_GET_ALL),
  configGetDefaultStorageRoot: (): Promise<string> =>
    ipcRenderer.invoke(IPC_CHANNELS.CONFIG_GET_DEFAULT_STORAGE_ROOT),
  configPickDirectory: (initialPath?: string): Promise<string | null> =>
    ipcRenderer.invoke(IPC_CHANNELS.CONFIG_PICK_DIRECTORY, initialPath),
  configOpenDirectory: (dirPath?: string): Promise<{ success: boolean; path?: string; message?: string }> =>
    ipcRenderer.invoke(IPC_CHANNELS.CONFIG_OPEN_DIRECTORY, dirPath),

  // ---- Model Provider ----
  modelListProviders: (): Promise<ModelProviderConfig[]> =>
    ipcRenderer.invoke(IPC_CHANNELS.MODEL_LIST_PROVIDERS),
  modelAddProvider: (provider: Omit<ModelProviderConfig, 'id'>): Promise<ModelProviderConfig> =>
    ipcRenderer.invoke(IPC_CHANNELS.MODEL_ADD_PROVIDER, provider),
  modelUpdateProvider: (provider: ModelProviderConfig): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.MODEL_UPDATE_PROVIDER, provider),
  modelDeleteProvider: (id: string): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.MODEL_DELETE_PROVIDER, id),
  modelTestConnection: (id: string): Promise<{ success: boolean; message: string }> =>
    ipcRenderer.invoke(IPC_CHANNELS.MODEL_TEST_CONNECTION, id),
  modelListModels: (providerId: string): Promise<string[]> =>
    ipcRenderer.invoke(IPC_CHANNELS.MODEL_LIST_MODELS, providerId),

  // ---- Chat ----
  chatSendMessage: (conversationId: string, content: string, providerId?: string, model?: string, options?: ChatRequestOptions): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.CHAT_SEND_MESSAGE, conversationId, content, providerId, model, options),
  chatGenerateImage: (
    conversationId: string,
    prompt: string,
    providerId?: string,
    model?: string
  ): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.CHAT_GENERATE_IMAGE, conversationId, prompt, providerId, model),
  chatStopGeneration: (): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.CHAT_STOP_GENERATION),
  chatListConversations: (): Promise<Conversation[]> =>
    ipcRenderer.invoke(IPC_CHANNELS.CHAT_LIST_CONVERSATIONS),
  chatGetConversation: (id: string): Promise<Conversation | null> =>
    ipcRenderer.invoke(IPC_CHANNELS.CHAT_GET_CONVERSATION, id),
  chatCreateConversation: (title?: string, roleId?: string): Promise<Conversation> =>
    ipcRenderer.invoke(IPC_CHANNELS.CHAT_CREATE_CONVERSATION, title, roleId),
  chatDeleteConversation: (id: string): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.CHAT_DELETE_CONVERSATION, id),
  chatGetMessages: (conversationId: string): Promise<ChatMessage[]> =>
    ipcRenderer.invoke(IPC_CHANNELS.CHAT_GET_MESSAGES, conversationId),
  chatGetMessagesPage: (
    conversationId: string,
    options?: { limit?: number; beforeCreatedAt?: number; beforeId?: string }
  ): Promise<ChatMessagePage> =>
    ipcRenderer.invoke(IPC_CHANNELS.CHAT_GET_MESSAGES_PAGE, conversationId, options),
  chatUpdateConversationTitle: (id: string, title: string): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.CHAT_UPDATE_CONVERSATION_TITLE, id, title),
  chatDeleteMessage: (messageId: string): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.CHAT_DELETE_MESSAGE, messageId),
  chatSetAutoOperate: (conversationId: string, enabled: boolean): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.CHAT_SET_AUTO_OPERATE, conversationId, enabled),
  chatUploadFile: (): Promise<UploadedFile[]> =>
    ipcRenderer.invoke(IPC_CHANNELS.CHAT_UPLOAD_FILE),
  chatUploadClipboardFiles: (
    files: Array<{ name: string; mimeType: string; dataBase64: string }>
  ): Promise<UploadedFile[]> =>
    ipcRenderer.invoke(IPC_CHANNELS.CHAT_UPLOAD_CLIPBOARD_FILES, files),
  chatUploadDroppedFiles: (filePaths: string[]): Promise<UploadedFile[]> =>
    ipcRenderer.invoke(IPC_CHANNELS.CHAT_UPLOAD_DROPPED_FILES, filePaths),
  chatReadUploadedFilePreview: (
    filePath: string,
    options?: { offset?: number; limit?: number }
  ): Promise<UploadedFilePreview> =>
    ipcRenderer.invoke(IPC_CHANNELS.CHAT_READ_UPLOADED_FILE_PREVIEW, filePath, options),
  chatReadUploadedImageDataUrl: (filePath: string): Promise<string> =>
    ipcRenderer.invoke(IPC_CHANNELS.CHAT_READ_UPLOADED_IMAGE_DATA_URL, filePath),
  chatSaveUploadedFileAs: (filePath: string, suggestedName?: string): Promise<{ success: boolean; filePath?: string; canceled?: boolean }> =>
    ipcRenderer.invoke(IPC_CHANNELS.CHAT_SAVE_UPLOADED_FILE_AS, filePath, suggestedName),

  // Chat stream events (V2 with tool support)
  onStreamChunk: (callback: (chunk: StreamChunkV2) => void) => {
    const handler = (_: unknown, chunk: StreamChunkV2) => callback(chunk)
    ipcRenderer.on(IPC_CHANNELS.CHAT_STREAM_CHUNK, handler)
    return () => ipcRenderer.removeListener(IPC_CHANNELS.CHAT_STREAM_CHUNK, handler)
  },
  onStreamEnd: (callback: () => void) => {
    const handler = () => callback()
    ipcRenderer.on(IPC_CHANNELS.CHAT_STREAM_END, handler)
    return () => ipcRenderer.removeListener(IPC_CHANNELS.CHAT_STREAM_END, handler)
  },
  onStreamError: (callback: (error: string) => void) => {
    const handler = (_: unknown, error: string) => callback(error)
    ipcRenderer.on(IPC_CHANNELS.CHAT_STREAM_ERROR, handler)
    return () => ipcRenderer.removeListener(IPC_CHANNELS.CHAT_STREAM_ERROR, handler)
  },

  // Tool call events
  onToolCallEvent: (callback: (event: ToolCallEvent) => void) => {
    const handler = (_: unknown, event: ToolCallEvent) => callback(event)
    ipcRenderer.on(IPC_CHANNELS.TOOL_CALL_EVENT, handler)
    return () => ipcRenderer.removeListener(IPC_CHANNELS.TOOL_CALL_EVENT, handler)
  },

  // Task execution result events (background scheduled tasks)
  onTaskExecutionResult: (callback: (result: {
    taskId: string
    taskName: string
    output: string
    success: boolean
    timestamp: number
    conversationId?: string
  }) => void) => {
    const handler = (_: unknown, result: any) => callback(result)
    ipcRenderer.on(IPC_CHANNELS.TASK_EXECUTION_RESULT, handler)
    return () => ipcRenderer.removeListener(IPC_CHANNELS.TASK_EXECUTION_RESULT, handler)
  },

  // ---- Tool ----
  toolApprove: (toolCallId: string): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.TOOL_APPROVE, toolCallId),
  toolDeny: (toolCallId: string): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.TOOL_DENY, toolCallId),
  toolListAvailable: (): Promise<ToolDefinition[]> =>
    ipcRenderer.invoke(IPC_CHANNELS.TOOL_LIST_AVAILABLE),
  toolGetHistory: (conversationId?: string): Promise<ToolCallRecord[]> =>
    ipcRenderer.invoke(IPC_CHANNELS.TOOL_GET_HISTORY, conversationId),

  // ---- Skill ----
  skillList: (): Promise<Skill[]> =>
    ipcRenderer.invoke(IPC_CHANNELS.SKILL_LIST),
  skillEnable: (skillId: string): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.SKILL_ENABLE, skillId),
  skillDisable: (skillId: string): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.SKILL_DISABLE, skillId),
  skillReload: (): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.SKILL_RELOAD),
  skillGetDetails: (skillId: string): Promise<Skill | null> =>
    ipcRenderer.invoke(IPC_CHANNELS.SKILL_GET_DETAILS, skillId),
  skillImportFile: (): Promise<Skill | null> =>
    ipcRenderer.invoke(IPC_CHANNELS.SKILL_IMPORT_FILE),
  skillImportFolder: (): Promise<Skill | null> =>
    ipcRenderer.invoke(IPC_CHANNELS.SKILL_IMPORT_FOLDER),

  // Skill Hub
  skillHubList: (): Promise<any[]> =>
    ipcRenderer.invoke(IPC_CHANNELS.SKILL_HUB_LIST),
  skillHubListAll: (): Promise<any[]> =>
    ipcRenderer.invoke(IPC_CHANNELS.SKILL_HUB_LIST_ALL),
  skillHubInstall: (pkg: any): Promise<{ success: boolean; message: string }> =>
    ipcRenderer.invoke(IPC_CHANNELS.SKILL_HUB_INSTALL, pkg),
  skillHubInstallFromSource: (source: string): Promise<{ success: boolean; message: string }> =>
    ipcRenderer.invoke(IPC_CHANNELS.SKILL_HUB_INSTALL_FROM_SOURCE, source),
  skillHubUninstall: (pkgId: string): Promise<{ success: boolean; message: string }> =>
    ipcRenderer.invoke(IPC_CHANNELS.SKILL_HUB_UNINSTALL, pkgId),
  skillCreate: (name: string, description: string, systemPrompt: string, tools?: any[]): Promise<Skill | null> =>
    ipcRenderer.invoke(IPC_CHANNELS.SKILL_CREATE, name, description, systemPrompt, tools),

  // ---- Agent ----
  agentList: (): Promise<Agent[]> =>
    ipcRenderer.invoke(IPC_CHANNELS.AGENT_LIST),
  agentGet: (id: string): Promise<Agent | null> =>
    ipcRenderer.invoke(IPC_CHANNELS.AGENT_GET, id),
  agentEnable: (id: string): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.AGENT_ENABLE, id),
  agentDisable: (id: string): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.AGENT_DISABLE, id),
  agentReload: (): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.AGENT_RELOAD),
  agentCreate: (agent: Omit<Agent, 'id' | 'createdAt' | 'updatedAt'>): Promise<Agent> =>
    ipcRenderer.invoke(IPC_CHANNELS.AGENT_CREATE, agent),
  agentUpdate: (agent: Agent): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.AGENT_UPDATE, agent),
  agentDelete: (id: string): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.AGENT_DELETE, id),
  agentHubList: (): Promise<any[]> =>
    ipcRenderer.invoke(IPC_CHANNELS.AGENT_HUB_LIST),
  agentHubInstall: (pkg: any): Promise<boolean> =>
    ipcRenderer.invoke(IPC_CHANNELS.AGENT_HUB_INSTALL, pkg),
  agentHubInstallFromSource: (source: string): Promise<{ success: boolean; message: string }> =>
    ipcRenderer.invoke(IPC_CHANNELS.AGENT_HUB_INSTALL_FROM_SOURCE, source),
  agentHubUninstall: (pkgId: string): Promise<boolean> =>
    ipcRenderer.invoke(IPC_CHANNELS.AGENT_HUB_UNINSTALL, pkgId),

  // ---- MCP ----
  mcpList: (): Promise<McpServerConfig[]> =>
    ipcRenderer.invoke(IPC_CHANNELS.MCP_LIST),
  mcpInstall: (input: McpServerInstallInput): Promise<McpServerConfig> =>
    ipcRenderer.invoke(IPC_CHANNELS.MCP_INSTALL, input),
  mcpDelete: (id: string): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.MCP_DELETE, id),
  mcpRefresh: (id: string): Promise<McpServerConfig> =>
    ipcRenderer.invoke(IPC_CHANNELS.MCP_REFRESH, id),

  // Agent Dispatch events
  onDispatchPlanEvent: (callback: (event: TaskPlanEvent) => void) => {
    const handler = (_: unknown, event: TaskPlanEvent) => callback(event)
    ipcRenderer.on(IPC_CHANNELS.DISPATCH_PLAN_EVENT, handler)
    return () => ipcRenderer.removeListener(IPC_CHANNELS.DISPATCH_PLAN_EVENT, handler)
  },

  // Dispatch management
  dispatchList: (conversationId: string): Promise<TaskPlan[]> =>
    ipcRenderer.invoke(IPC_CHANNELS.DISPATCH_LIST, conversationId),
  dispatchListAll: (): Promise<TaskPlan[]> =>
    ipcRenderer.invoke(IPC_CHANNELS.DISPATCH_LIST_ALL),
  dispatchGet: (id: string): Promise<TaskPlan | null> =>
    ipcRenderer.invoke(IPC_CHANNELS.DISPATCH_GET, id),
  dispatchCancel: (planId: string): Promise<{ success: boolean }> =>
    ipcRenderer.invoke(IPC_CHANNELS.DISPATCH_CANCEL, planId),

  // Workflow
  workflowList: (): Promise<Workflow[]> =>
    ipcRenderer.invoke(IPC_CHANNELS.WORKFLOW_LIST),
  workflowGet: (id: string): Promise<Workflow | null> =>
    ipcRenderer.invoke(IPC_CHANNELS.WORKFLOW_GET, id),
  workflowCreate: (data: Omit<Workflow, 'id' | 'createdAt' | 'updatedAt'>): Promise<Workflow> =>
    ipcRenderer.invoke(IPC_CHANNELS.WORKFLOW_CREATE, data),
  workflowUpdate: (workflow: Workflow): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.WORKFLOW_UPDATE, workflow),
  workflowDelete: (id: string): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.WORKFLOW_DELETE, id),
  workflowTrigger: (id: string, inputs?: Record<string, string>): Promise<{ success: boolean; output: string }> =>
    ipcRenderer.invoke(IPC_CHANNELS.WORKFLOW_TRIGGER, id, inputs),
  workflowRunList: (workflowId?: string): Promise<any[]> =>
    ipcRenderer.invoke(IPC_CHANNELS.WORKFLOW_RUN_LIST, workflowId),
  workflowRunClear: (): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.WORKFLOW_RUN_CLEAR),
  onWorkflowStepEvent: (callback: (event: any) => void) => {
    const handler = (_: unknown, event: any) => callback(event)
    ipcRenderer.on(IPC_CHANNELS.WORKFLOW_STEP_EVENT, handler)
    return () => ipcRenderer.removeListener(IPC_CHANNELS.WORKFLOW_STEP_EVENT, handler)
  },

  // ---- Learning ----
  learningTrigger: (): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.LEARNING_TRIGGER),
  learningStatus: (): Promise<{ lastRun: number | null; isRunning: boolean }> =>
    ipcRenderer.invoke(IPC_CHANNELS.LEARNING_STATUS),

  // ---- Permission ----
  permissionGetConfig: (): Promise<{
    globalMode: PermissionMode
    categoryDefaults: Record<string, PermissionMode>
    toolOverrides: Record<string, PermissionMode>
  }> =>
    ipcRenderer.invoke(IPC_CHANNELS.PERMISSION_GET_CONFIG),
  permissionSetGlobalMode: (mode: PermissionMode): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.PERMISSION_SET_GLOBAL_MODE, mode),
  permissionSetRule: (rule: { toolName?: string; category?: string; mode: PermissionMode }): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.PERMISSION_SET_RULE, rule),
  permissionDeleteRule: (toolName: string): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.PERMISSION_DELETE_RULE, toolName),

  // ---- Memory ----
  memoryGetAll: (): Promise<Memory[]> =>
    ipcRenderer.invoke(IPC_CHANNELS.MEMORY_GET_ALL),
  memoryGetByLayer: (layer: MemoryLayer): Promise<Memory[]> =>
    ipcRenderer.invoke(IPC_CHANNELS.MEMORY_GET_BY_LAYER, layer),
  memorySearch: (query: string): Promise<Memory[]> =>
    ipcRenderer.invoke(IPC_CHANNELS.MEMORY_SEARCH, query),
  memoryAdd: (memory: Omit<Memory, 'id' | 'createdAt' | 'updatedAt'>): Promise<Memory> =>
    ipcRenderer.invoke(IPC_CHANNELS.MEMORY_ADD, memory),
  memoryDelete: (id: string): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.MEMORY_DELETE, id),
  memoryClearLayer: (layer: MemoryLayer): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.MEMORY_CLEAR_LAYER, layer),
  memoryGetContext: (conversationId: string): Promise<string> =>
    ipcRenderer.invoke(IPC_CHANNELS.MEMORY_GET_CONTEXT, conversationId),

  // ---- Role ----
  roleList: (): Promise<Role[]> =>
    ipcRenderer.invoke(IPC_CHANNELS.ROLE_LIST),
  roleGet: (id: string): Promise<Role | null> =>
    ipcRenderer.invoke(IPC_CHANNELS.ROLE_GET, id),
  roleCreate: (role: Omit<Role, 'id' | 'createdAt' | 'updatedAt'>): Promise<Role> =>
    ipcRenderer.invoke(IPC_CHANNELS.ROLE_CREATE, role),
  roleUpdate: (role: Role): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.ROLE_UPDATE, role),
  roleDelete: (id: string): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.ROLE_DELETE, id),
  roleImport: (filePath: string): Promise<Role> =>
    ipcRenderer.invoke(IPC_CHANNELS.ROLE_IMPORT, filePath),
  roleExport: (id: string, filePath: string): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.ROLE_EXPORT, id, filePath),
  roleGetBuiltins: (): Promise<Role[]> =>
    ipcRenderer.invoke(IPC_CHANNELS.ROLE_GET_BUILTINS),

  // ---- Environment ----
  envCheckAll: (): Promise<EnvCheckResult[]> =>
    ipcRenderer.invoke(IPC_CHANNELS.ENV_CHECK_ALL),
  envFixItem: (
    name: string,
    mode: 'auto' | 'manual' = 'auto'
  ): Promise<{ success: boolean; message: string; details?: string }> =>
    ipcRenderer.invoke(IPC_CHANNELS.ENV_FIX_ITEM, name, mode),
  envGetSystemInfo: (): Promise<Record<string, string>> =>
    ipcRenderer.invoke(IPC_CHANNELS.ENV_GET_SYSTEM_INFO),
  onEnvCheckProgress: (callback: (progress: { current: number; total: number; item: string }) => void) => {
    const handler = (_: unknown, progress: { current: number; total: number; item: string }) => callback(progress)
    ipcRenderer.on(IPC_CHANNELS.ENV_CHECK_PROGRESS, handler)
    return () => ipcRenderer.removeListener(IPC_CHANNELS.ENV_CHECK_PROGRESS, handler)
  },

  // ---- Integration ----
  integrationList: (): Promise<Integration[]> =>
    ipcRenderer.invoke(IPC_CHANNELS.INTEGRATION_LIST),
  integrationAdd: (integration: Omit<Integration, 'id' | 'createdAt' | 'updatedAt'>): Promise<Integration> =>
    ipcRenderer.invoke(IPC_CHANNELS.INTEGRATION_ADD, integration),
  integrationUpdate: (integration: Integration): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.INTEGRATION_UPDATE, integration),
  integrationDelete: (id: string): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.INTEGRATION_DELETE, id),
  integrationTest: (id: string): Promise<{ success: boolean; message: string }> =>
    ipcRenderer.invoke(IPC_CHANNELS.INTEGRATION_TEST, id),
  integrationSend: (id: string, payload: string | IntegrationMessagePayload): Promise<IntegrationSendResult> =>
    ipcRenderer.invoke(IPC_CHANNELS.INTEGRATION_SEND, id, payload),
  integrationBotStart: (id: string): Promise<{ success: boolean; message: string }> =>
    ipcRenderer.invoke(IPC_CHANNELS.INTEGRATION_BOT_START, id),
  integrationBotStop: (id: string): Promise<{ success: boolean }> =>
    ipcRenderer.invoke(IPC_CHANNELS.INTEGRATION_BOT_STOP, id),
  integrationBotStatus: (id: string): Promise<{ status: string; lastHeartbeat: number }> =>
    ipcRenderer.invoke(IPC_CHANNELS.INTEGRATION_BOT_STATUS, id),

  // ---- Knowledge ----
  knowledgeList: (): Promise<KnowledgeItem[]> =>
    ipcRenderer.invoke(IPC_CHANNELS.KNOWLEDGE_LIST),
  knowledgeGet: (id: string): Promise<KnowledgeItem | null> =>
    ipcRenderer.invoke(IPC_CHANNELS.KNOWLEDGE_GET, id),
  knowledgeAdd: (data: Pick<KnowledgeItem, 'title' | 'content' | 'tags' | 'source'>): Promise<KnowledgeItem> =>
    ipcRenderer.invoke(IPC_CHANNELS.KNOWLEDGE_ADD, data),
  knowledgeUpdate: (item: KnowledgeItem): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.KNOWLEDGE_UPDATE, item),
  knowledgeDelete: (id: string): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.KNOWLEDGE_DELETE, id),
  knowledgeSearch: (query: string): Promise<KnowledgeItem[]> =>
    ipcRenderer.invoke(IPC_CHANNELS.KNOWLEDGE_SEARCH, query),
  knowledgeSelectFiles: (): Promise<KnowledgeImportFile[]> =>
    ipcRenderer.invoke(IPC_CHANNELS.KNOWLEDGE_SELECT_FILES),
  knowledgeTrain: (filePaths: string[]): Promise<KnowledgeTrainingResult> =>
    ipcRenderer.invoke(IPC_CHANNELS.KNOWLEDGE_TRAIN, filePaths),

  // ---- Platform ----
  platformList: (): Promise<Platform[]> =>
    ipcRenderer.invoke(IPC_CHANNELS.PLATFORM_LIST),
  platformGet: (id: string): Promise<Platform | null> =>
    ipcRenderer.invoke(IPC_CHANNELS.PLATFORM_GET, id),
  platformInstall: (platformName: string): Promise<{ success: boolean; message: string }> =>
    ipcRenderer.invoke(IPC_CHANNELS.PLATFORM_INSTALL, platformName),
  platformUninstall: (id: string): Promise<{ success: boolean; message: string }> =>
    ipcRenderer.invoke(IPC_CHANNELS.PLATFORM_UNINSTALL, id),
  platformUpdateConfig: (id: string, config: Record<string, any>): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke(IPC_CHANNELS.PLATFORM_UPDATE_CONFIG, id, config),
  platformStart: (id: string): Promise<{ success: boolean; message?: string; url?: string }> =>
    ipcRenderer.invoke(IPC_CHANNELS.PLATFORM_START, id),
  platformStop: (id: string): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke(IPC_CHANNELS.PLATFORM_STOP, id),

  // ---- Data Backup ----
  dataExport: (): Promise<{ success: boolean; path: string; error?: string }> =>
    ipcRenderer.invoke(IPC_CHANNELS.DATA_EXPORT),
  dataImport: (): Promise<{ success: boolean; error?: string }> =>
    ipcRenderer.invoke(IPC_CHANNELS.DATA_IMPORT)
}

// Type declaration for renderer
export type GoRabbitAPI = typeof api
