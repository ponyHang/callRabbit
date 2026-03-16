export interface KnowledgeItem {
  id: string
  title: string
  content: string
  tags: string
  source: string
  createdAt: number
  updatedAt: number
}

export interface KnowledgeImportFile {
  filePath: string
  name: string
  size: number
  extension: string
}

export interface KnowledgeChunk {
  id: string
  knowledgeId: string
  sourceFilePath?: string
  chunkIndex: number
  category: string
  content: string
  tokenCount: number
  vector: number[]
  createdAt: number
}

export interface KnowledgeTrainingSkippedFile {
  filePath: string
  reason: string
}

export interface KnowledgeTrainingResult {
  totalFiles: number
  processedFiles: number
  skippedFiles: number
  totalChunks: number
  categories: Record<string, number>
  items: KnowledgeItem[]
  skipped: KnowledgeTrainingSkippedFile[]
}

// AI Provider types
export interface AIProvider {
  id: string
  name: string
  type: 'openai' | 'claude' | 'deepseek' | 'ollama' | 'custom'
  baseUrl: string
  apiKey: string // encrypted
  models: string[]
  isActive: boolean
}

export interface ChatMessage {
  id: string
  conversationId: string
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: string
  tokenCount?: number
  model?: string
  toolCalls?: ToolCall[]
  toolCallId?: string
  toolName?: string
  createdAt: number
}

export interface ChatMessageCursor {
  createdAt: number
  id: string
}

export interface ChatMessagePage {
  items: ChatMessage[]
  hasMore: boolean
  total: number
  loaded: number
  nextCursor?: ChatMessageCursor
}

export interface Conversation {
  id: string
  title: string
  roleId?: string
  modelProvider?: string
  modelName?: string
  autoOperate?: boolean
  createdAt: number
  updatedAt: number
}

export type ChatAgentMode = 'single' | 'manual' | 'auto' | 'decade'

export interface ChatRequestOptions {
  orchestrationMode?: boolean
  roleId?: string
  agentMode?: ChatAgentMode
  selectedAgentIds?: string[]
}

export interface StreamChunk {
  content: string
  done: boolean
  error?: string
}

// ---- Tool System Types ----

export type ToolCategory = 'browser' | 'messaging' | 'file' | 'system' | 'memory' | 'custom'

export interface ToolDefinition {
  name: string
  description: string
  category: ToolCategory
  parameters: Record<string, unknown> // JSON Schema
}

export interface ToolCall {
  id: string
  name: string
  arguments: string // JSON string
}

export interface ToolResult {
  toolCallId: string
  success: boolean
  output: string
  error?: string
  durationMs: number
}

export type ToolCallStatus = 'pending' | 'running' | 'completed' | 'failed' | 'denied'

export interface ToolCallEvent {
  toolCallId: string
  toolName: string
  status: ToolCallStatus
  arguments?: string
  result?: ToolResult
}

export type StreamChunkV2 =
  | { type: 'text'; content: string }
  | { type: 'tool_call'; toolCall: ToolCall; status: ToolCallStatus }
  | { type: 'tool_result'; result: ToolResult }
  | { type: 'error'; error: string }

export interface APIMessage {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: string
  tool_calls?: ToolCall[]
  tool_call_id?: string
  name?: string
}

export interface StreamResult {
  finishReason: 'stop' | 'tool_calls'
  toolCalls?: ToolCall[]
  fullText: string
}

export type PermissionMode = 'allow_all' | 'deny_all' | 'ask'

export interface ToolPermissionRule {
  id: string
  toolName?: string
  category?: ToolCategory
  mode: PermissionMode
  createdAt: number
}

// ---- Skill Types ----

export interface SkillManifest {
  name: string
  version: string
  description: string
  tools: ToolDefinition[]
  systemPrompt?: string
}

export interface Skill {
  id: string
  dirName: string
  manifest: SkillManifest
  isEnabled: boolean
  isBuiltin: boolean
  loadedAt: number
  basePath?: string
  manifestPath?: string
}

// ---- Tool Call Record (for DB) ----

export interface ToolCallRecord {
  id: string
  conversationId: string
  messageId?: string
  toolName: string
  arguments: string
  status: ToolCallStatus
  output?: string
  error?: string
  durationMs?: number
  createdAt: number
}

// Memory types
export type MemoryLayer = 'conversation' | 'session' | 'semantic' | 'user_profile' | 'global'

export interface Memory {
  id: string
  layer: MemoryLayer
  key: string
  content: string
  source?: string
  conversationId?: string
  relevanceScore?: number
  createdAt: number
  updatedAt: number
  expiresAt?: number
}

// Role types
export interface Role {
  id: string
  name: string
  description: string
  systemPrompt: string
  icon?: string
  isBuiltin: boolean
  variables?: Record<string, string>
  createdAt: number
  updatedAt: number
}

// Integration types
export type IntegrationType = 'dingtalk' | 'feishu' | 'wecom' | 'telegram' | 'slack' | 'discord'

export interface Integration {
  id: string
  type: IntegrationType
  name: string
  webhookUrl: string
  secret?: string
  outboundUrl?: string
  robotCode?: string
  lastOpenConversationId?: string
  defaultTargetId?: string
  defaultTargetType?: IntegrationTargetType
  isActive: boolean
  agentId?: string
  lastTestedAt?: number
  lastStatus?: 'ok' | 'error'
  createdAt: number
  updatedAt: number
}

export type IntegrationMessageType = 'text' | 'markdown' | 'image' | 'file'
export type IntegrationTargetType =
  | 'chat_id'
  | 'thread_id'
  | 'open_id'
  | 'user_id'
  | 'union_id'
  | 'email'
  | 'open_conversation_id'
  | 'session_webhook'

export interface IntegrationMessagePayload {
  type: IntegrationMessageType
  content?: string
  title?: string
  url?: string
  filePath?: string
  dataBase64?: string
  fileName?: string
  mimeType?: string
  targetId?: string
  targetType?: IntegrationTargetType
  robotCode?: string
}

export interface IntegrationSendResult {
  success: boolean
  message: string
  payloadType: IntegrationMessageType
  platformMessageId?: string
}

export interface ExternalConversationContentItem {
  type: 'text' | 'image' | 'file'
  text?: string
  fileName?: string
  mimeType?: string
  key?: string
  url?: string
}

export interface ExternalConversationPayload {
  platform: 'dingtalk' | 'feishu'
  integrationId?: string
  remoteConversationId: string
  remoteUserId: string
  remoteUserName?: string
  contents: ExternalConversationContentItem[]
  raw: unknown
}

export interface ExternalConversationReply {
  replyText?: string
  replyMessages?: IntegrationMessagePayload[]
  conversationId?: string
}

// Environment types
export interface EnvCheckResult {
  name: string
  status: 'ok' | 'warning' | 'error'
  message: string
  details?: string
  fixable: boolean
}

export interface EnvCheckProgress {
  current: number
  total: number
  item: string
  results: EnvCheckResult[]
}

// File upload
export interface UploadedFile {
  id: string
  name: string
  size: number
  mimeType: string
  dataUrl?: string
  isImage: boolean
  filePath: string
  previewText?: string
  previewTruncated?: boolean
}

export interface UploadedFilePreview {
  filePath: string
  fileName: string
  mimeType: string
  size: number
  kind: 'text' | 'binary'
  content?: string
  nextOffset?: number
  hasMore?: boolean
}

export type ClockDisplayStyle = 'digital' | 'flip' | 'minimal' | 'card'
export type ClockHourFormat = 'system' | '24h' | '12h'

// Config types
export interface AppConfig {
  theme: 'light' | 'dark' | 'system'
  language: 'zh-CN' | 'en-US'
  defaultModel?: string
  defaultImageModel?: string
  defaultProvider?: string
  autoMemory: boolean
  memoryExtractionModel?: string
  botName?: string
  brandName?: string
  brandSubtitle?: string
  selfLearning?: boolean
  selfLearningInterval?: number
  themePreset?: string
  storageRootPath?: string
  clockEnabled?: boolean
  clockStyle?: ClockDisplayStyle
  clockHourFormat?: ClockHourFormat
  clockShowSeconds?: boolean
  clockShowDate?: boolean
  clockShowWeekday?: boolean
  agentTimeout?: number
  agentMaxIterations?: number
  minimizeToTray?: boolean
  maxPermissionMode?: boolean
}

// Model config for UI
export interface ModelProviderConfig {
  id: string
  name: string
  type: 'openai' | 'claude' | 'deepseek' | 'ollama' | 'custom'
  baseUrl: string
  apiKey: string
  models: string[] | ModelInfo[]
  isActive: boolean
}

export interface ModelInfo {
  id: string
  name: string
  maxTokens: number
  supportsStreaming: boolean
  supportsVision?: boolean
}

// ---- Agent Types ----

export interface AgentManifest {
  name: string
  version: string
  description: string
  systemPrompt: string
  icon?: string
  category?: string
  skills: string[]
  maxIterations?: number
  timeout?: number
}

export interface Agent {
  id: string
  dirName: string
  name: string
  description: string
  systemPrompt: string
  icon?: string
  category?: string
  skills: string[]
  maxIterations: number
  timeout: number
  isBuiltin: boolean
  isEnabled: boolean
  source: 'builtin' | 'user' | 'hub'
  createdAt: number
  updatedAt: number
}

export interface AgentPackage {
  id: string
  name: string
  version: string
  description: string
  author: string
  category: string
  tags: string[]
  downloadUrl: string
  installed?: boolean
}

// ---- MCP Types ----

export type McpServerSourceType = 'npm' | 'command'
export type McpServerTransport = 'stdio'
export type McpServerStatus = 'connecting' | 'ready' | 'stopped' | 'error'

export interface McpToolInfo {
  name: string
  description: string
  inputSchema: Record<string, unknown>
  registeredToolName: string
}

export interface McpServerConfig {
  id: string
  name: string
  description?: string
  sourceType: McpServerSourceType
  transport: McpServerTransport
  packageName?: string
  command?: string
  args: string[]
  env: Record<string, string>
  enabled: boolean
  status?: McpServerStatus
  lastError?: string
  toolCount?: number
  tools?: McpToolInfo[]
  createdAt: number
  updatedAt: number
}

export interface McpServerInstallInput {
  name: string
  description?: string
  sourceType: McpServerSourceType
  transport?: McpServerTransport
  packageName?: string
  command?: string
  args?: string[]
  env?: Record<string, string>
  enabled?: boolean
}

// ---- Task Plan Types (Agent Dispatch) ----

export interface TaskPlanStep {
  id: string
  agentId: string
  agentName: string
  description: string
  status: 'pending' | 'running' | 'completed' | 'failed' | 'cancelled'
  output?: string
  error?: string
  startedAt?: number
  completedAt?: number
}

export interface TaskPlan {
  id: string
  conversationId: string
  userRequest: string
  steps: TaskPlanStep[]
  status: 'planning' | 'executing' | 'completed' | 'failed' | 'cancelled'
  createdAt: number
  completedAt?: number
}

export type TaskPlanEvent =
  | { type: 'plan_created'; plan: TaskPlan }
  | { type: 'step_started'; planId: string; stepId: string }
  | { type: 'step_completed'; planId: string; stepId: string; output: string }
  | { type: 'step_failed'; planId: string; stepId: string; error: string }
  | { type: 'plan_completed'; planId: string }
  | { type: 'plan_cancelled'; planId: string }

// ---- Workflow Types ----

export interface WorkflowNode {
  id: string
  type: 'start' | 'agent' | 'skill' | 'condition' | 'end' | 'webhook'
  label: string
  config: {
    agentId?: string
    skillName?: string
    systemPrompt?: string
    prompt?: string
    condition?: string
    inputs?: Record<string, string>
    integrationId?: string
    eventType?: string
    roleId?: string
    providerId?: string
    model?: string
  }
  position: { x: number; y: number }
}

export interface WorkflowEdge {
  id: string
  source: string
  target: string
  sourceHandle?: string  // 'true' | 'false' for condition nodes
  label?: string
}

export interface WorkflowStepEvent {
  workflowId: string
  nodeId: string
  nodeLabel: string
  status: 'running' | 'completed' | 'failed' | 'skipped'
  output?: string
  error?: string
}

export interface Workflow {
  id: string
  name: string
  description: string
  nodes: WorkflowNode[]
  edges: WorkflowEdge[]
  isEnabled: boolean
  createdAt: number
  updatedAt: number
}

export interface Platform {
  id: string
  name: string
  displayName: string
  description?: string
  icon?: string
  website?: string
  apiEndpoint?: string
  apiKey?: string
  status: 'not_installed' | 'installed' | 'installing' | 'error'
  config: Record<string, any>
  installedAt?: number
  createdAt: number
  updatedAt: number
}
