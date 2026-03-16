// IPC Channel names
export const IPC_CHANNELS = {
  // Config
  CONFIG_GET: 'config:get',
  CONFIG_SET: 'config:set',
  CONFIG_GET_ALL: 'config:getAll',
  CONFIG_GET_DEFAULT_STORAGE_ROOT: 'config:getDefaultStorageRoot',
  CONFIG_PICK_DIRECTORY: 'config:pickDirectory',
  CONFIG_OPEN_DIRECTORY: 'config:openDirectory',

  // Model Provider
  MODEL_LIST_PROVIDERS: 'model:listProviders',
  MODEL_ADD_PROVIDER: 'model:addProvider',
  MODEL_UPDATE_PROVIDER: 'model:updateProvider',
  MODEL_DELETE_PROVIDER: 'model:deleteProvider',
  MODEL_TEST_CONNECTION: 'model:testConnection',
  MODEL_LIST_MODELS: 'model:listModels',

  // Chat
  CHAT_SEND_MESSAGE: 'chat:sendMessage',
  CHAT_GENERATE_IMAGE: 'chat:generateImage',
  CHAT_STREAM_CHUNK: 'chat:streamChunk',
  CHAT_STREAM_END: 'chat:streamEnd',
  CHAT_STREAM_ERROR: 'chat:streamError',
  CHAT_STOP_GENERATION: 'chat:stopGeneration',
  CHAT_LIST_CONVERSATIONS: 'chat:listConversations',
  CHAT_GET_CONVERSATION: 'chat:getConversation',
  CHAT_CREATE_CONVERSATION: 'chat:createConversation',
  CHAT_DELETE_CONVERSATION: 'chat:deleteConversation',
  CHAT_GET_MESSAGES: 'chat:getMessages',
  CHAT_GET_MESSAGES_PAGE: 'chat:getMessagesPage',
  CHAT_UPDATE_CONVERSATION_TITLE: 'chat:updateConversationTitle',
  CHAT_DELETE_MESSAGE: 'chat:deleteMessage',
  CHAT_SET_AUTO_OPERATE: 'chat:setAutoOperate',

  // Memory
  MEMORY_GET_ALL: 'memory:getAll',
  MEMORY_GET_BY_LAYER: 'memory:getByLayer',
  MEMORY_SEARCH: 'memory:search',
  MEMORY_ADD: 'memory:add',
  MEMORY_DELETE: 'memory:delete',
  MEMORY_CLEAR_LAYER: 'memory:clearLayer',
  MEMORY_GET_CONTEXT: 'memory:getContext',

  // Role
  ROLE_LIST: 'role:list',
  ROLE_GET: 'role:get',
  ROLE_CREATE: 'role:create',
  ROLE_UPDATE: 'role:update',
  ROLE_DELETE: 'role:delete',
  ROLE_IMPORT: 'role:import',
  ROLE_EXPORT: 'role:export',
  ROLE_GET_BUILTINS: 'role:getBuiltins',

  // Environment
  ENV_CHECK_ALL: 'env:checkAll',
  ENV_CHECK_PROGRESS: 'env:checkProgress',
  ENV_FIX_ITEM: 'env:fixItem',
  ENV_GET_SYSTEM_INFO: 'env:getSystemInfo',

  // Integration
  INTEGRATION_LIST: 'integration:list',
  INTEGRATION_ADD: 'integration:add',
  INTEGRATION_UPDATE: 'integration:update',
  INTEGRATION_DELETE: 'integration:delete',
  INTEGRATION_TEST: 'integration:test',
  INTEGRATION_SEND: 'integration:send',
  INTEGRATION_BOT_START: 'integration:bot:start',
  INTEGRATION_BOT_STOP: 'integration:bot:stop',
  INTEGRATION_BOT_STATUS: 'integration:bot:status',

  // Tool
  TOOL_CALL_EVENT: 'tool:callEvent',
  TOOL_APPROVE: 'tool:approve',
  TOOL_DENY: 'tool:deny',
  TOOL_GET_HISTORY: 'tool:getHistory',
  TOOL_LIST_AVAILABLE: 'tool:listAvailable',

  // Task (background task result push)
  TASK_EXECUTION_RESULT: 'task:executionResult',

  // Skill
  SKILL_LIST: 'skill:list',
  SKILL_ENABLE: 'skill:enable',
  SKILL_DISABLE: 'skill:disable',
  SKILL_RELOAD: 'skill:reload',
  SKILL_GET_DETAILS: 'skill:getDetails',
  SKILL_IMPORT_FILE: 'skill:importFile',
  SKILL_IMPORT_FOLDER: 'skill:importFolder',

  // Skill Hub
  SKILL_HUB_LIST: 'skill:hubList',
  SKILL_HUB_LIST_ALL: 'skill:hubListAll',
  SKILL_HUB_INSTALL: 'skill:hubInstall',
  SKILL_HUB_INSTALL_FROM_SOURCE: 'skill:hubInstallFromSource',
  SKILL_HUB_UNINSTALL: 'skill:hubUninstall',
  SKILL_CREATE: 'skill:create',

  // Agent
  AGENT_LIST: 'agent:list',
  AGENT_GET: 'agent:get',
  AGENT_ENABLE: 'agent:enable',
  AGENT_DISABLE: 'agent:disable',
  AGENT_RELOAD: 'agent:reload',
  AGENT_CREATE: 'agent:create',
  AGENT_UPDATE: 'agent:update',
  AGENT_DELETE: 'agent:delete',
  AGENT_HUB_LIST: 'agent:hubList',
  AGENT_HUB_INSTALL: 'agent:hubInstall',
  AGENT_HUB_INSTALL_FROM_SOURCE: 'agent:hubInstallFromSource',
  AGENT_HUB_UNINSTALL: 'agent:hubUninstall',

  // MCP
  MCP_LIST: 'mcp:list',
  MCP_INSTALL: 'mcp:install',
  MCP_DELETE: 'mcp:delete',
  MCP_REFRESH: 'mcp:refresh',

  // Agent Dispatch
  DISPATCH_PLAN_EVENT: 'dispatch:planEvent',
  DISPATCH_LIST: 'dispatch:list',
  DISPATCH_GET: 'dispatch:get',
  DISPATCH_CANCEL: 'dispatch:cancel',

  // Workflow
  WORKFLOW_LIST: 'workflow:list',
  WORKFLOW_GET: 'workflow:get',
  WORKFLOW_CREATE: 'workflow:create',
  WORKFLOW_UPDATE: 'workflow:update',
  WORKFLOW_DELETE: 'workflow:delete',
  WORKFLOW_TRIGGER: 'workflow:trigger',
  WORKFLOW_STEP_EVENT: 'workflow:stepEvent',
  WORKFLOW_RUN_LIST: 'workflow:runList',
  WORKFLOW_RUN_CLEAR: 'workflow:runClear',

  // Dispatch
  DISPATCH_LIST_ALL: 'dispatch:listAll',

  // Knowledge
  KNOWLEDGE_LIST: 'knowledge:list',
  KNOWLEDGE_GET: 'knowledge:get',
  KNOWLEDGE_ADD: 'knowledge:add',
  KNOWLEDGE_UPDATE: 'knowledge:update',
  KNOWLEDGE_DELETE: 'knowledge:delete',
  KNOWLEDGE_SEARCH: 'knowledge:search',
  KNOWLEDGE_SELECT_FILES: 'knowledge:selectFiles',
  KNOWLEDGE_TRAIN: 'knowledge:train',

  // Platform
  PLATFORM_LIST: 'platform:list',
  PLATFORM_GET: 'platform:get',
  PLATFORM_INSTALL: 'platform:install',
  PLATFORM_UNINSTALL: 'platform:uninstall',
  PLATFORM_UPDATE_CONFIG: 'platform:updateConfig',
  PLATFORM_START: 'platform:start',
  PLATFORM_STOP: 'platform:stop',

  // Learning
  LEARNING_TRIGGER: 'learning:trigger',
  LEARNING_STATUS: 'learning:status',

  // Permission
  PERMISSION_GET_CONFIG: 'permission:getConfig',
  PERMISSION_SET_RULE: 'permission:setRule',
  PERMISSION_DELETE_RULE: 'permission:deleteRule',
  PERMISSION_SET_GLOBAL_MODE: 'permission:setGlobalMode',

  // Data backup/restore
  DATA_EXPORT: 'data:export',
  DATA_IMPORT: 'data:import',

  // File upload
  CHAT_UPLOAD_FILE: 'chat:uploadFile',
  CHAT_UPLOAD_CLIPBOARD_FILES: 'chat:uploadClipboardFiles',
  CHAT_UPLOAD_DROPPED_FILES: 'chat:uploadDroppedFiles',
  CHAT_READ_UPLOADED_FILE_PREVIEW: 'chat:readUploadedFilePreview',
  CHAT_READ_UPLOADED_IMAGE_DATA_URL: 'chat:readUploadedImageDataUrl',
  CHAT_SAVE_UPLOADED_FILE_AS: 'chat:saveUploadedFileAs',
  SHELL_SAVE_FILE: 'shell:saveFile',

  // Window controls
  WINDOW_MINIMIZE: 'window:minimize',
  WINDOW_TOGGLE_MAXIMIZE: 'window:toggleMaximize',
  WINDOW_IS_MAXIMIZED: 'window:isMaximized',
  WINDOW_CLOSE: 'window:close',
  WINDOW_QUIT: 'window:quit'
} as const

export type IPCChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS]
