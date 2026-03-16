<script setup lang="ts">
import { ref, onMounted, onUnmounted, onActivated, nextTick, computed, watch } from 'vue'
import { useToast } from '../composables/useToast'
import { useConfirm } from '../composables/useConfirm'
import { renderMarkdown } from '../composables/useMarkdown'
import ToolCallCard from '../components/chat/ToolCallCard.vue'
import ToolCallApproval from '../components/chat/ToolCallApproval.vue'
import TaskPlanCard from '../components/chat/TaskPlanCard.vue'
import WorkflowProgressCard from '../components/chat/WorkflowProgressCard.vue'
import { ElButton, ElMention } from 'element-plus'
import UiNativeSelect from '../components/common/UiNativeSelect.vue'
import UiSwitch from '../components/common/UiSwitch.vue'
import type { ChatAgentMode, ChatMessagePage, ChatRequestOptions, Role, StreamChunkV2, TaskPlan, TaskPlanEvent, ToolCall, ToolCallEvent, UploadedFile, UploadedFilePreview, WorkflowNode, WorkflowStepEvent } from '../../shared/types'
import { looksLikeImageModel } from '../../shared/utils/model-capability'

const toast = useToast()
const { confirm } = useConfirm()
interface Provider {
  id: string
  name: string
  type: string
  baseUrl: string
  models: string[]
  isActive: boolean
}

interface Conversation {
  id: string
  title: string
  updatedAt: string | number
  model?: string
  modelProvider?: string
  modelName?: string
  autoOperate?: boolean
}

interface Message {
  id: string
  role: 'user' | 'assistant' | 'system' | 'tool'
  content: string
  createdAt: string | number
  toolCalls?: ToolCall[]
  toolCallId?: string
  toolName?: string
}

interface ToolCallState {
  id: string
  name: string
  status: 'pending' | 'running' | 'completed' | 'failed' | 'denied'
  arguments?: string
  output?: string
  error?: string
  durationMs?: number
  needsApproval: boolean
}

interface ParsedMessagePayload {
  text: string
  attachments: UploadedFile[]
}

interface AttachmentTextPreviewState {
  loading: boolean
  content: string
  nextOffset: number
  hasMore: boolean
  error?: string
}

interface ClipboardUploadPayload {
  name: string
  mimeType: string
  dataBase64: string
}

const ATTACHMENT_BLOCK_START = '<gorabbit:attachments>'
const ATTACHMENT_BLOCK_END = '</gorabbit:attachments>'
const ATTACHMENT_HINT_LINE = '[ATTACHMENT_HINT] To forward an uploaded attachment, pass its filePath into send_message.file_path. Use file_read with filePath only when you need to inspect the file content first.'
const gorabbitLogo = new URL('../../../resources/assets/GoRabbitLogo.png', import.meta.url).href
const IMAGE_COMMAND_PREFIXES = ['/image ', '/img ', '/生图 '] as const

type GenerationMode = 'chat' | 'image'

const conversations = ref<Conversation[]>([])
const activeConversationId = ref<string | null>(null)
const messages = ref<Message[]>([])
const inputText = ref('')
const isStreaming = ref(false)
const generationMode = ref<GenerationMode | null>(null)
const pendingImagePrompt = ref('')
const streamingContent = ref('')
const messagesContainer = ref<HTMLElement | null>(null)
const composerMentionRef = ref<{
  input?: {
    textarea?: HTMLTextAreaElement
    focus?: () => void
    resizeTextarea?: () => void
  }
  dropdownVisible?: boolean
} | null>(null)
const textareaRef = computed(() => composerMentionRef.value?.input?.textarea ?? null)
const isLoadingConversations = ref(false)
const isLoadingMessages = ref(false)
const isLoadingOlderMessages = ref(false)
const hasMoreMessages = ref(false)
const totalMessageCount = ref(0)
const oldestMessageCursor = ref<{ createdAt: number; id: string } | null>(null)
const activeToolCalls = ref<ToolCallState[]>([])
const availableProviders = ref<Provider[]>([])
const selectedProviderId = ref<string | null>(null)
const selectedModel = ref<string | null>(null)
const configuredDefaultModel = ref('')
const configuredDefaultImageModel = ref('')
const debugInfo = ref('')
const imageModeEnabled = ref(false)
const debugInfoSummary = computed(() => {
  const normalized = debugInfo.value.replace(/\s+/g, ' ').trim()
  if (!normalized) return ''
  return normalized.length > 72 ? `${normalized.slice(0, 72)}…` : normalized
})
const shouldCollapseDebugInfo = computed(() => {
  const value = debugInfo.value.trim()
  return value.length > 72 || value.includes('\n')
})
const composerPlaceholder = computed(() => (
  imageModeEnabled.value
    ? '输入生图描述（Shift+Enter 换行，当前发送将直接生成图片）'
    : '输入消息（Shift+Enter 换行，@ 提及智能体，支持粘贴或拖拽图片/文件）'
))
const pendingUploads = ref<UploadedFile[]>([])
const expandedAttachmentKeys = ref(new Set<string>())
const collapsedImageMessageIds = ref(new Set<string>())
const attachmentPreviewStates = ref<Record<string, AttachmentTextPreviewState>>({})
const attachmentImageUrls = ref<Record<string, string>>({})
const speakingMessageId = ref<string | null>(null)
const isComposerCollapsed = ref(true)
const showUploadPanel = ref(false)
const showModelPanel = ref(false)
const isDragOverChat = ref(false)
const chatDragDepth = ref(0)
const CHAT_PAGE_SIZE = 60
const MESSAGE_RENDER_INITIAL_WINDOW = 80
const MESSAGE_RENDER_STEP = 60
const MESSAGE_RENDER_MAX = 360
const MAX_MESSAGE_CACHE_ENTRIES = 480
const STREAMING_RENDER_DELAY_MS = 60
const STREAMING_RENDER_DELAY_LONG_MS = 120
const STREAMING_LONG_TEXT_THRESHOLD = 12_000
const TOOL_LIVE_PREVIEW_MAX_CHARS = 16_000
const CHAT_CONTROL_STORAGE_KEY = 'gorabbit.chat.controls'

interface ChatControlState {
  roleId: string
  agentMode: ChatAgentMode
  selectedAgentIds: string[]
}

const roles = ref<Role[]>([])
const selectedRoleId = ref('')
const selectedAgentMode = ref<ChatAgentMode>('single')
const selectedChatAgentIds = ref<string[]>([])
const showMultiAgentPanel = ref(false)

const DEFAULT_ROLE_OPTION_VALUE = '__default_role__'

const agentModeOptions: Array<{ value: ChatAgentMode; label: string }> = [
  { value: 'single', label: '单 Agent' },
  { value: 'auto', label: '自动调度' },
  { value: 'decade', label: 'Decade 模式' }
]

const selectedRoleUiValue = computed({
  get: () => selectedRoleId.value || DEFAULT_ROLE_OPTION_VALUE,
  set: (value: string | null) => {
    selectedRoleId.value = !value || value === DEFAULT_ROLE_OPTION_VALUE ? '' : value
  }
})

const roleSelectOptions = computed(() => [
  { value: DEFAULT_ROLE_OPTION_VALUE, label: '默认助手角色' },
  ...roles.value.map(role => ({ value: role.id, label: role.name }))
])

const agentMentionOptions = computed(() =>
  mentionAgents.value.map(agent => ({
    value: agent.name,
    label: '@' + agent.name,
    description: agent.description || '可提及智能体',
    icon: agent.icon,
    agentId: agent.id
  }))
)

// Active task plan (agent dispatch)
const activeTaskPlan = ref<TaskPlan | null>(null)

// Active workflow runs (in-memory, keyed by workflowId)
interface WorkflowRun {
  workflowId: string
  workflowName: string
  nodes: WorkflowNode[]
  steps: Map<string, WorkflowStepEvent>
}
const workflowRuns = ref<Map<string, WorkflowRun>>(new Map())
const activeWorkflowRuns = computed(() => Array.from(workflowRuns.value.values()))
const workflowMetadataLoading = new Set<string>()

// Dispatch log lines (lines from stream text containing 鈻?or 鉁?or 鉁?
const dispatchLogLines = ref<string[]>([])
const showDispatchLog = ref(false)

// Smart auto-scroll
const userHasScrolledUp = ref(false)

// Tool call groups (collapsed by default; Set tracks which are expanded)
const expandedToolGroups = ref(new Set<string>())
const completedWorkflowHistorySyncIds = ref(new Set<string>())

interface MessageGroup {
  type: 'msg'
  id: string
  msg: Message
}
interface ToolGroup {
  type: 'toolGroup'
  id: string
  toolMsgs: Message[]
}
type GroupItem = MessageGroup | ToolGroup

const renderedGroupWindowSize = ref(MESSAGE_RENDER_INITIAL_WINDOW)

const allMessageGroups = computed((): GroupItem[] => {
  const groups: GroupItem[] = []
  for (const msg of messages.value) {
    if (msg.role === 'system') continue
    if (msg.role === 'tool') {
      const last = groups[groups.length - 1]
      if (last && last.type === 'toolGroup') {
        last.toolMsgs.push(msg)
      } else {
        groups.push({ type: 'toolGroup', id: `tg-${msg.id}`, toolMsgs: [msg] })
      }
    } else {
      groups.push({ type: 'msg', id: msg.id, msg })
    }
  }
  return groups
})

const hiddenMessageGroupCount = computed(() =>
  Math.max(0, allMessageGroups.value.length - renderedGroupWindowSize.value)
)
const renderedMessageGroups = computed(() =>
  allMessageGroups.value.slice(hiddenMessageGroupCount.value)
)
const renderedPayloadByMessageId = computed(() => {
  const map = new Map<string, ParsedMessagePayload>()
  for (const group of renderedMessageGroups.value) {
    if (group.type !== 'msg') continue
    map.set(group.msg.id, getParsedMessagePayload(group.msg))
  }
  return map
})
const renderedMarkdownByMessageId = computed(() => {
  const map = new Map<string, string>()
  for (const group of renderedMessageGroups.value) {
    if (group.type !== 'msg' || group.msg.role !== 'assistant') continue
    map.set(group.msg.id, getRenderedMarkdown(group.msg))
  }
  return map
})

function getPayloadForRenderedMessage(message: Message): ParsedMessagePayload {
  return renderedPayloadByMessageId.value.get(message.id) ?? getParsedMessagePayload(message)
}

function getRenderedHtmlForAssistantMessage(message: Message): string {
  return renderedMarkdownByMessageId.value.get(message.id) ?? getRenderedMarkdown(message)
}

function parseMessagePayload(raw: string): ParsedMessagePayload {
  const start = raw.indexOf(ATTACHMENT_BLOCK_START)
  const end = raw.indexOf(ATTACHMENT_BLOCK_END)
  if (start < 0 || end < 0 || end <= start) {
    return { text: raw, attachments: [] }
  }

  const jsonStart = start + ATTACHMENT_BLOCK_START.length
  const jsonText = raw.slice(jsonStart, end).trim()
  const stripped = `${raw.slice(0, start)}${raw.slice(end + ATTACHMENT_BLOCK_END.length)}`.trim()
  const text = stripped.startsWith(ATTACHMENT_HINT_LINE)
    ? stripped.slice(ATTACHMENT_HINT_LINE.length).trim()
    : stripped

  try {
    const parsed = JSON.parse(jsonText)
    if (!Array.isArray(parsed)) return { text, attachments: [] }
    const attachments = parsed
      .filter((a: any) => a && typeof (a.filePath ?? a.file_path) === 'string' && typeof a.name === 'string')
      .map((a: any) => ({
        id: String(a.id ?? a.filePath ?? a.file_path),
        name: String(a.name),
        size: Number(a.size ?? 0),
        mimeType: String(a.mimeType ?? a.mime_type ?? 'application/octet-stream'),
        isImage: Boolean(a.isImage),
        filePath: String(a.filePath ?? a.file_path),
        previewText: typeof a.previewText === 'string' ? a.previewText : undefined,
        previewTruncated: Boolean(a.previewTruncated)
      } satisfies UploadedFile))
    return { text, attachments }
  } catch {
    return { text: raw, attachments: [] }
  }
}

const parsedPayloadCache = new Map<string, ParsedMessagePayload>()
const renderedMarkdownCache = new Map<string, string>()
const streamingRenderedContent = ref('')
let streamingRenderTimer: ReturnType<typeof setTimeout> | null = null
let autoScrollFrame: number | null = null
let forceScrollTimer: ReturnType<typeof setTimeout> | null = null
let conversationBottomSyncTimer: ReturnType<typeof setTimeout> | null = null

function evictOldestCacheEntry<T>(cache: Map<string, T>): void {
  if (cache.size <= MAX_MESSAGE_CACHE_ENTRIES) return
  const oldestKey = cache.keys().next().value as string | undefined
  if (oldestKey) cache.delete(oldestKey)
}

function getParsedMessagePayload(message: Message): ParsedMessagePayload {
  const cacheKey = `${message.id}|${message.content}`
  const cached = parsedPayloadCache.get(cacheKey)
  if (cached) return cached

  const parsed = parseMessagePayload(message.content)
  parsedPayloadCache.set(cacheKey, parsed)
  evictOldestCacheEntry(parsedPayloadCache)
  return parsed
}

function getRenderedMarkdown(message: Message): string {
  const parsed = getParsedMessagePayload(message)
  const cacheKey = `${message.id}|${parsed.text}`
  const cached = renderedMarkdownCache.get(cacheKey)
  if (cached) return cached

  const html = renderMarkdown(parsed.text)
  renderedMarkdownCache.set(cacheKey, html)
  evictOldestCacheEntry(renderedMarkdownCache)
  return html
}

function resetRenderedWindow(count: number): void {
  renderedGroupWindowSize.value = Math.max(
    MESSAGE_RENDER_INITIAL_WINDOW,
    Math.min(MESSAGE_RENDER_MAX, count || MESSAGE_RENDER_INITIAL_WINDOW)
  )
}

function expandRenderedMessages(step: number = MESSAGE_RENDER_STEP): void {
  renderedGroupWindowSize.value = Math.min(
    MESSAGE_RENDER_MAX,
    renderedGroupWindowSize.value + Math.max(1, step)
  )
}

function scheduleStreamingMarkdownRender(): void {
  if (streamingRenderTimer) return
  const delay =
    streamingContent.value.length > STREAMING_LONG_TEXT_THRESHOLD
      ? STREAMING_RENDER_DELAY_LONG_MS
      : STREAMING_RENDER_DELAY_MS
  streamingRenderTimer = setTimeout(() => {
    streamingRenderedContent.value = renderMarkdown(streamingContent.value)
    streamingRenderTimer = null
  }, delay)
}

function capToolLiveText(text?: string): string | undefined {
  if (!text) return text
  if (text.length <= TOOL_LIVE_PREVIEW_MAX_CHARS) return text
  return (
    `${text.slice(0, TOOL_LIVE_PREVIEW_MAX_CHARS)}\n\n` +
    '[...tool output truncated in live panel to keep UI responsive...]'
  )
}

function toggleToolGroup(id: string) {
  if (expandedToolGroups.value.has(id)) {
    expandedToolGroups.value.delete(id)
  } else {
    expandedToolGroups.value.add(id)
  }
}

// Conversation rename
const editingConvId = ref<string | null>(null)
const editingTitle = ref('')

// Message action: copy feedback
const copiedMessageId = ref<string | null>(null)

// Auto-operate toggle
const autoOperate = ref(false)

// Show in-chat quick action cards after auto-greet
const showInChatActions = ref(false)

// Bot name from config
const botName = ref('GoRabbit')

const welcomeHeadline = computed(() => `把复杂任务交给 ${botName.value}`)
const welcomeSubline = '像聊天一样提出需求，让它继续执行。'
const typedWelcomeTitle = ref('')
const typedWelcomeHeadline = ref('')
const isWelcomeSublineVisible = ref(false)
const isWelcomeActionsVisible = ref(false)
const isWelcomeTitleTyping = ref(false)
const isWelcomeHeadlineTyping = ref(false)
let welcomeAnimationVersion = 0
let welcomeAnimationTimers: ReturnType<typeof setTimeout>[] = []

// Quick actions for welcome screen (using SVG icon names)
const quickActions = [
  {
    iconId: 'report',
    title: '写周报',
    subtitle: '生成本周工作总结',
    prompt: '请帮我生成本周工作周报，我本周完成的工作如下：\n\n'
  },
  {
    iconId: 'translate',
    title: '翻译',
    subtitle: '将内容翻译成英文',
    prompt: '请将以下内容翻译成英文：\n\n'
  },
  {
    iconId: 'code',
    title: '代码审查',
    subtitle: '检查代码质量与风险',
    prompt: '请审查以下代码，关注质量、安全与性能问题，并给出改进建议：\n\n```txt\n\n```'
  },
  {
    iconId: 'chart',
    title: '数据分析',
    subtitle: '提取趋势和洞察',
    prompt: '请帮我分析以下数据，找出关键趋势和洞察：\n\n'
  },
  {
    iconId: 'magic',
    title: 'AI 生图',
    subtitle: '生成海报、插画和视觉稿',
    prompt: '/image 一张未来感产品海报，蓝紫霓虹光效，极简高级感，电影级打光，4K'
  },
  {
    iconId: 'mail',
    title: '写邮件',
    subtitle: '生成商务邮件草稿',
    prompt: '请帮我写一封商务邮件，背景信息如下：\n\n'
  },
  {
    iconId: 'agent',
    title: '智能体',
    subtitle: '调用智能体完成任务',
    prompt: '请帮我完成以下任务：\n\n'
  },
  {
    iconId: 'workflow',
    title: '工作流',
    subtitle: '创建或触发自动化流程',
    prompt: '请帮我查看可用工作流，并根据我的需求创建或触发工作流：\n\n'
  },
  {
    iconId: 'book',
    title: '整理知识',
    subtitle: '沉淀资料和要点',
    prompt: '请帮我整理以下资料，提炼重点并生成知识卡片：\n\n'
  },
  {
    iconId: 'dispatch',
    title: '任务拆解',
    subtitle: '分步骤推进执行',
    prompt: '请把这个任务拆成可执行步骤，并直接开始推进：\n\n'
  }
]

function clearWelcomeAnimationTimers() {
  for (const timer of welcomeAnimationTimers) {
    clearTimeout(timer)
  }
  welcomeAnimationTimers = []
}

function queueWelcomeTimer(callback: () => void, delay: number) {
  const timer = setTimeout(callback, delay)
  welcomeAnimationTimers.push(timer)
}

function animateWelcomeTyping(
  text: string,
  target: typeof typedWelcomeTitle,
  options: {
    version: number
    startDelay?: number
    stepDelay?: number
    onStart?: () => void
    onDone?: () => void
  }
) {
  const startDelay = options.startDelay ?? 0
  const stepDelay = options.stepDelay ?? 56

  queueWelcomeTimer(() => {
    if (options.version !== welcomeAnimationVersion) return
    options.onStart?.()
    target.value = ''
    let index = 0

    const tick = () => {
      if (options.version !== welcomeAnimationVersion) return
      index += 1
      target.value = text.slice(0, index)
      if (index < text.length) {
        queueWelcomeTimer(tick, stepDelay)
      } else {
        options.onDone?.()
      }
    }

    tick()
  }, startDelay)
}

function startWelcomeAnimation() {
  clearWelcomeAnimationTimers()
  welcomeAnimationVersion += 1
  const version = welcomeAnimationVersion

  typedWelcomeTitle.value = ''
  typedWelcomeHeadline.value = ''
  isWelcomeSublineVisible.value = false
  isWelcomeActionsVisible.value = false
  isWelcomeTitleTyping.value = false
  isWelcomeHeadlineTyping.value = false

  if (activeConversationId.value) return

  animateWelcomeTyping(botName.value, typedWelcomeTitle, {
    version,
    startDelay: 90,
    stepDelay: 56,
    onStart: () => {
      isWelcomeTitleTyping.value = true
    },
    onDone: () => {
      isWelcomeTitleTyping.value = false
    }
  })

  animateWelcomeTyping(welcomeHeadline.value, typedWelcomeHeadline, {
    version,
    startDelay: 620,
    stepDelay: 34,
    onStart: () => {
      isWelcomeHeadlineTyping.value = true
    },
    onDone: () => {
      isWelcomeHeadlineTyping.value = false
      isWelcomeSublineVisible.value = true
      queueWelcomeTimer(() => {
        if (version !== welcomeAnimationVersion) return
        isWelcomeActionsVisible.value = true
      }, 160)
    }
  })
}

// @ Agent mention
interface MentionAgent {
  id: string
  name: string
  icon?: string
  description: string
}
const mentionAgents = ref<MentionAgent[]>([])

function filterMentionOption(pattern: string, option: { label?: string; value?: string; description?: string }) {
  const query = pattern.trim().toLowerCase()
  if (!query) return true
  return [option.label, option.value, option.description]
    .filter(Boolean)
    .some(field => String(field).toLowerCase().includes(query))
}

type AttachmentVisualKind =
  | 'image'
  | 'pdf'
  | 'document'
  | 'spreadsheet'
  | 'slides'
  | 'archive'
  | 'audio'
  | 'video'
  | 'code'
  | 'text'
  | 'file'

const attachmentIconSvgs: Record<Exclude<AttachmentVisualKind, 'image'>, string> = {
  pdf: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7z"/><path d="M14 2v5h5"/><path d="M8 16h8"/><path d="M8 12h5"/></svg>`,
  document: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7z"/><path d="M14 2v5h5"/><path d="M9 13h6"/><path d="M9 17h6"/><path d="M9 9h1"/></svg>`,
  spreadsheet: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7z"/><path d="M14 2v5h5"/><path d="M8 12h8"/><path d="M8 16h8"/><path d="M11 9v10"/></svg>`,
  slides: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h16v10H4z"/><path d="M8 19h8"/><path d="M12 15v4"/><path d="m9 8 6 2-6 2z"/></svg>`,
  archive: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="5" rx="1.5"/><path d="M5 8h14v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z"/><path d="M10 12h4"/><path d="M10 16h4"/></svg>`,
  audio: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 6a8.5 8.5 0 0 1 0 12"/></svg>`,
  video: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="14" height="14" rx="2"/><path d="m17 10 4-2v8l-4-2z"/><path d="m9 10 4 2-4 2z"/></svg>`,
  code: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 7 6 12l4 5"/><path d="m14 7 4 5-4 5"/><path d="m12 4-2 16"/></svg>`,
  text: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7z"/><path d="M14 2v5h5"/><path d="M9 13h6"/><path d="M9 17h6"/><path d="M9 9h6"/></svg>`,
  file: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7z"/><path d="M14 2v5h5"/></svg>`
}

const STREAMING_TIMEOUT_MIN_MS = 1_320_000
const STREAMING_TIMEOUT_BUFFER_MS = 120_000
const STREAMING_TIMEOUT_FALLBACK_MS = 1_920_000

let streamingTimer: ReturnType<typeof setTimeout> | null = null
let elapsedTimer: ReturnType<typeof setInterval> | null = null
let streamingTimeoutDurationMs = 0
let streamingTimeoutDurationPromise: Promise<number> | null = null
const loadingAttachmentImagePaths = new Set<string>()
const elapsedSeconds = ref(0)
const LONG_TASK_THRESHOLD_SECONDS = 10

const isLongTaskRunning = computed(() =>
  isStreaming.value && elapsedSeconds.value >= LONG_TASK_THRESHOLD_SECONDS
)

const toolCallSummary = computed(() => {
  const summary = {
    pending: 0,
    running: 0,
    completed: 0,
    failed: 0,
    denied: 0
  }
  for (const tc of activeToolCalls.value) {
    if (tc.needsApproval) {
      summary.pending += 1
      continue
    }
    if (tc.status === 'running') summary.running += 1
    else if (tc.status === 'completed') summary.completed += 1
    else if (tc.status === 'failed') summary.failed += 1
    else if (tc.status === 'denied') summary.denied += 1
    else if (tc.status === 'pending') summary.pending += 1
  }
  return summary
})

const recentDispatchPreview = computed(() => dispatchLogLines.value.slice(-6))

const progressHeadline = computed(() => {
  if (generationMode.value === 'image') return '图片正在生成中'
  if (activeTaskPlan.value?.status === 'executing') return '任务正在执行中'
  if (activeToolCalls.value.some(tc => tc.needsApproval)) return '等待工具审批'
  if (activeToolCalls.value.some(tc => tc.status === 'running')) return '工具正在执行'
  return '正在生成回复'
})

const progressDescription = computed(() => {
  if (generationMode.value === 'image') {
    return '完成后会直接在聊天中显示预览，并支持下载原图'
  }
  const totalTools = activeToolCalls.value.length
  const completed = toolCallSummary.value.completed
  if (totalTools > 0) {
    return `工具进度：${completed}/${totalTools} 已完成`
  }
  if (recentDispatchPreview.value.length > 0) {
    return '已进入长任务模式，正在持续处理，请稍候'
  }
  return '任务较长时会持续显示这里的进度信息'
})

const runtimeStatusPhase = computed<'thinking' | 'answering' | 'image'>(() => {
  if (generationMode.value === 'image') return 'image'
  if (streamingContent.value.trim().length > 0) return 'answering'
  return 'thinking'
})

const runtimeStatusText = computed(() => {
  if (runtimeStatusPhase.value === 'image') return '正在生成图片'
  if (runtimeStatusPhase.value === 'answering') return '正在回答'
  if (activeToolCalls.value.some(tc => tc.needsApproval)) return '等待工具审批'
  if (activeToolCalls.value.some(tc => tc.status === 'running')) return '正在调用工具'
  if (activeTaskPlan.value?.status === 'executing') return '正在规划任务步骤'
  return '正在思考'
})

function getSelectableProviders(preferImageModels = imageModeEnabled.value): Provider[] {
  void preferImageModels
  return availableProviders.value
}

const selectedProvider = computed(() =>
  getSelectableProviders(imageModeEnabled.value).find(p => p.id === selectedProviderId.value) ?? null
)

const modelOptions = computed(() => {
  if (selectedProvider.value) {
    return getProviderCandidateModels(selectedProvider.value, imageModeEnabled.value)
  }
  const active = getSelectableProviders(imageModeEnabled.value).find(p => p.isActive)
  return getProviderCandidateModels(active ?? null, imageModeEnabled.value)
})

const providerSelectOptions = computed(() =>
  getSelectableProviders(imageModeEnabled.value).map(provider => ({
    value: provider.id,
    label: provider.name
  }))
)

const modelSelectOptions = computed(() =>
  modelOptions.value.map(model => ({
    value: model,
    label: model
  }))
)

function parseConfiguredDefaultModel(value: string | null | undefined): { providerId: string | null; modelName: string | null } {
  const normalized = (value || '').trim()
  if (!normalized) {
    return { providerId: null, modelName: null }
  }

  const separatorIndex = normalized.indexOf(':')
  if (separatorIndex <= 0 || separatorIndex >= normalized.length - 1) {
    return { providerId: null, modelName: normalized }
  }

  return {
    providerId: normalized.slice(0, separatorIndex).trim() || null,
    modelName: normalized.slice(separatorIndex + 1).trim() || null
  }
}

function getFirstProviderModel(provider: Provider | null | undefined, preferImageModels = imageModeEnabled.value): string | null {
  if (!provider) return null
  return getProviderCandidateModels(provider, preferImageModels)
    .find(model => typeof model === 'string' && model.length > 0) || null
}

function getProviderCandidateModels(provider: Provider | null | undefined, preferImageModels = false): string[] {
  if (!provider) return []

  const normalizedModels = provider.models
    .map(model => String(model || '').trim())
    .filter(Boolean)

  if (!preferImageModels) {
    return normalizedModels
  }

  const imageModels = normalizedModels.filter(model => looksLikeImageModel(model))
  const otherModels = normalizedModels.filter(model => !looksLikeImageModel(model))
  return [...imageModels, ...otherModels]
}

function applyProviderSelection(
  provider: Provider | null | undefined,
  preferredModel?: string | null,
  preferImageModels = imageModeEnabled.value
): boolean {
  if (!provider) return false
  const candidateModels = getProviderCandidateModels(provider, preferImageModels)
  const normalizedModel = (preferredModel || '').trim()
  const modelName = normalizedModel && candidateModels.includes(normalizedModel)
    ? normalizedModel
    : getFirstProviderModel(provider, preferImageModels)

  selectedProviderId.value = provider.id
  selectedModel.value = modelName ?? null
  return true
}

function applyConversationModelSelection(conversation?: Conversation | null): boolean {
  if (!conversation?.modelProvider) return false
  const provider = availableProviders.value.find(
    item => item.id === conversation.modelProvider && item.isActive
  ) ?? null
  return applyProviderSelection(provider, conversation.modelName, false)
}

function applyConfiguredDefaultSelection(): boolean {
  const parsed = parseConfiguredDefaultModel(configuredDefaultModel.value)
  if (parsed.providerId) {
    const provider = availableProviders.value.find(
      item => item.id === parsed.providerId && item.isActive
    ) ?? null
    if (applyProviderSelection(provider, parsed.modelName, false)) {
      return true
    }
  }

  if (parsed.modelName) {
    const matchedProviders = availableProviders.value.filter(item => item.isActive && item.models.includes(parsed.modelName!))
    if (matchedProviders.length === 1) {
      return applyProviderSelection(matchedProviders[0], parsed.modelName, false)
    }
  }

  const activeProvider = availableProviders.value.find(item => item.isActive) ?? null
  return applyProviderSelection(activeProvider, parsed.modelName, false)
}

function applyConfiguredDefaultImageSelection(): boolean {
  const imageProviders = getSelectableProviders(true)
  const parsed = parseConfiguredDefaultModel(configuredDefaultImageModel.value)
  if (parsed.providerId) {
    const provider = imageProviders.find(
      item => item.id === parsed.providerId && item.isActive
    ) ?? null
    if (applyProviderSelection(provider, parsed.modelName, true)) {
      return true
    }
  }

  if (parsed.modelName) {
    const matchedProviders = imageProviders.filter(
      item => item.isActive && getProviderCandidateModels(item, true).includes(parsed.modelName!)
    )
    if (matchedProviders.length === 1) {
      return applyProviderSelection(matchedProviders[0], parsed.modelName, true)
    }
  }

  const activeProvider = imageProviders.find(item => item.isActive) ?? null
  return applyProviderSelection(activeProvider, parsed.modelName, true)
}

function syncSelectedModelForCurrentContext(preferImageModels = imageModeEnabled.value) {
  if (preferImageModels) {
    if (applyConfiguredDefaultImageSelection()) return
    selectedProviderId.value = null
    selectedModel.value = null
    return
  }

  const activeConversation = conversations.value.find(item => item.id === activeConversationId.value) ?? null
  if (applyConversationModelSelection(activeConversation)) return
  if (applyConfiguredDefaultSelection()) return
  selectedProviderId.value = null
  selectedModel.value = null
}

async function loadDefaultModelPreference() {
  try {
    configuredDefaultModel.value = (await window.api.configGet('defaultModel')) || ''
    configuredDefaultImageModel.value = (await window.api.configGet('defaultImageModel')) || ''
  } catch {
    configuredDefaultModel.value = ''
    configuredDefaultImageModel.value = ''
  }
}

async function loadProviders() {
  try {
    const result = await window.api.modelListProviders()
    availableProviders.value = (result ?? []).map((p: any) => ({
      ...p,
      models: Array.isArray(p.models)
        ? p.models.map((m: any) => (typeof m === 'string' ? m : String(m?.id ?? m?.name ?? '')))
            .filter((m: string) => m.length > 0)
        : []
    }))
    syncSelectedModelForCurrentContext()
  } catch (e) {
    console.error('Failed to load providers:', e)
  }
}

function onProviderChange() {
  const provider = selectedProvider.value
  const candidateModels = getProviderCandidateModels(provider, imageModeEnabled.value)
  if (provider && candidateModels.length > 0) {
    selectedModel.value = candidateModels[0]
  } else {
    selectedModel.value = null
  }
}

async function loadConversations() {
  isLoadingConversations.value = true
  try {
    const result = await window.api.chatListConversations()
    conversations.value = result ?? []
  } catch (e) {
    console.error('Failed to load conversations:', e)
    toast.error('加载对话列表失败')
  } finally {
    isLoadingConversations.value = false
  }
}

async function loadMessages(conversationId: string) {
  isLoadingMessages.value = true
  try {
    const page = await window.api.chatGetMessagesPage(conversationId, { limit: CHAT_PAGE_SIZE }) as ChatMessagePage
    messages.value = page.items ?? []
    preloadMessageImageAttachments(messages.value)
    resetRenderedWindow(messages.value.length)
    hasMoreMessages.value = page.hasMore
    totalMessageCount.value = page.total
    oldestMessageCursor.value = page.nextCursor ?? null
    attachmentPreviewStates.value = {}
    expandedAttachmentKeys.value = new Set()
    collapsedImageMessageIds.value = new Set()
    completedWorkflowHistorySyncIds.value = new Set()
    parsedPayloadCache.clear()
    renderedMarkdownCache.clear()
    await scrollToBottomAggressive()
    scheduleConversationBottomSync()
  } catch (e) {
    console.error('Failed to load messages:', e)
    hasMoreMessages.value = false
    totalMessageCount.value = 0
    oldestMessageCursor.value = null
    toast.error('加载消息失败')
  } finally {
    isLoadingMessages.value = false
  }
}

async function loadOlderMessages() {
  const conversationId = activeConversationId.value
  const cursor = oldestMessageCursor.value
  if (!conversationId || !cursor || !hasMoreMessages.value || isLoadingOlderMessages.value) return

  isLoadingOlderMessages.value = true
  const container = messagesContainer.value
  const prevHeight = container?.scrollHeight ?? 0
  const prevTop = container?.scrollTop ?? 0

  try {
    const page = await window.api.chatGetMessagesPage(conversationId, {
      limit: CHAT_PAGE_SIZE,
      beforeCreatedAt: cursor.createdAt,
      beforeId: cursor.id
    }) as ChatMessagePage

    if (activeConversationId.value !== conversationId) return

    const currentIds = new Set(messages.value.map(m => m.id))
    const olderItems = (page.items ?? []).filter(m => !currentIds.has(m.id))
    if (olderItems.length > 0) {
      messages.value = [...olderItems, ...messages.value]
      preloadMessageImageAttachments(olderItems)
      expandRenderedMessages(Math.max(MESSAGE_RENDER_STEP, olderItems.length))
    }

    hasMoreMessages.value = page.hasMore
    totalMessageCount.value = page.total
    oldestMessageCursor.value = page.nextCursor ?? null

    await nextTick()
    if (container) {
      container.scrollTop = Math.max(0, container.scrollHeight - prevHeight + prevTop)
    }
  } catch (e) {
    console.error('Failed to load older messages:', e)
  } finally {
    isLoadingOlderMessages.value = false
  }
}

async function selectConversation(id: string) {
  activeConversationId.value = id
  userHasScrolledUp.value = false
  const conv = conversations.value.find(c => c.id === id)
  autoOperate.value = conv?.autoOperate ?? false
  syncSelectedModelForCurrentContext()
  await loadMessages(id)
  scheduleConversationBottomSync()
}

async function createNewChat() {
  try {
    const conv = await window.api.chatCreateConversation('新对话')
    if (conv) {
      conversations.value.unshift(conv)
      await selectConversation(conv.id)
      // Auto-greet: inject a welcome message locally
      const greeting: Message = {
        id: `welcome-${Date.now()}`,
        role: 'assistant',
        content: `你好，我是 ${botName.value}，你的 AI 助手。\n\n你可以直接输入问题，或使用下方快捷卡片发起任务。`,
        createdAt: new Date().toISOString()
      }
      messages.value.push(greeting)
      showInChatActions.value = true
      await scrollToBottomAggressive()
    }
  } catch (e) {
    console.error('Failed to create conversation:', e)
    toast.error('创建对话失败')
  }
}

async function loadRoles() {
  try {
    roles.value = await window.api.roleList()
    if (selectedRoleId.value && !roles.value.some(role => role.id === selectedRoleId.value)) {
      selectedRoleId.value = ''
      persistChatControls()
    }
  } catch (e) {
    console.error('Failed to load roles:', e)
    roles.value = []
  }
}

function persistChatControls() {
  try {
    const payload: ChatControlState = {
      roleId: selectedRoleId.value,
      agentMode: selectedAgentMode.value,
      selectedAgentIds: [...selectedChatAgentIds.value]
    }
    window.localStorage.setItem(CHAT_CONTROL_STORAGE_KEY, JSON.stringify(payload))
  } catch {
    // ignore local persistence failures
  }
}

function loadChatControls() {
  try {
    const raw = window.localStorage.getItem(CHAT_CONTROL_STORAGE_KEY)
    if (!raw) return
    const parsed = JSON.parse(raw) as Partial<ChatControlState>
    if (parsed.roleId && typeof parsed.roleId === 'string') {
      selectedRoleId.value = parsed.roleId
    }
    if (parsed.agentMode === 'manual') {
      selectedAgentMode.value = 'auto'
    } else if (parsed.agentMode === 'single' || parsed.agentMode === 'auto' || parsed.agentMode === 'decade') {
      selectedAgentMode.value = parsed.agentMode
    }
    if (Array.isArray(parsed.selectedAgentIds)) {
      selectedChatAgentIds.value = parsed.selectedAgentIds.filter((id): id is string => typeof id === 'string')
    }
  } catch {
    // ignore malformed local state
  }
}

function handleAgentModeChange() {
  if (selectedAgentMode.value !== 'manual') {
    selectedChatAgentIds.value = []
    showMultiAgentPanel.value = false
  }
  persistChatControls()
}

async function deleteConversation(id: string) {
  const ok = await confirm({
    title: '删除对话',
    message: '确定要删除这个对话吗？此操作不可恢复。',
    type: 'danger',
    confirmText: '删除'
  })
  if (!ok) return

  const confirmedAgain = await confirm({
    title: '再次确认删除',
    message: '该对话及全部消息将被永久删除，请再次确认。',
    type: 'danger',
    confirmText: '确认删除'
  })
  if (!confirmedAgain) return

  try {
    await window.api.chatDeleteConversation(id)
    conversations.value = conversations.value.filter(c => c.id !== id)
    if (activeConversationId.value === id) {
      activeConversationId.value = null
      messages.value = []
    }
    toast.success('对话已删除')
  } catch (e) {
    console.error('Failed to delete conversation:', e)
    toast.error('删除对话失败')
  }
}

async function resolveStreamingTimeoutDuration(forceReload = false): Promise<number> {
  if (forceReload) {
    streamingTimeoutDurationMs = 0
    streamingTimeoutDurationPromise = null
  }
  if (streamingTimeoutDurationMs > 0) {
    return streamingTimeoutDurationMs
  }
  if (!streamingTimeoutDurationPromise) {
    streamingTimeoutDurationPromise = window.api.configGet('agentTimeout')
      .then((value) => {
        const timeoutSeconds = Number(value)
        const floorTimeoutMs = autoOperate.value ? STREAMING_TIMEOUT_FALLBACK_MS : STREAMING_TIMEOUT_MIN_MS
        if (!Number.isFinite(timeoutSeconds) || timeoutSeconds <= 0) {
          return floorTimeoutMs
        }
        return Math.max(
          floorTimeoutMs,
          timeoutSeconds * 1000 + STREAMING_TIMEOUT_BUFFER_MS
        )
      })
      .catch(() => STREAMING_TIMEOUT_FALLBACK_MS)
      .then((timeoutMs) => {
        streamingTimeoutDurationMs = timeoutMs
        return timeoutMs
      })
      .finally(() => {
        streamingTimeoutDurationPromise = null
      })
  }
  return await streamingTimeoutDurationPromise
}

async function startStreamingTimeout(forceReload = false) {
  const timeoutMs = await resolveStreamingTimeoutDuration(forceReload)
  if (!isStreaming.value) return
  clearStreamingTimeout()
  streamingTimer = setTimeout(() => {
    if (isStreaming.value) {
      console.warn(`Streaming watchdog timeout after ${Math.round(timeoutMs / 1000)}s`)
      void stopGeneration()
      toast.warning('响应等待超时，已自动停止当前任务')
    }
  }, timeoutMs)
}

function refreshStreamingTimeout(): void {
  if (!isStreaming.value) return
  void startStreamingTimeout()
}

function clearStreamingTimeout() {
  if (streamingTimer) {
    clearTimeout(streamingTimer)
    streamingTimer = null
  }
}

function startElapsedTimer() {
  elapsedSeconds.value = 0
  if (elapsedTimer) clearInterval(elapsedTimer)
  elapsedTimer = setInterval(() => { elapsedSeconds.value++ }, 1000)
}

function stopElapsedTimer() {
  if (elapsedTimer) {
    clearInterval(elapsedTimer)
    elapsedTimer = null
  }
  elapsedSeconds.value = 0
}

function formatFileSize(size: number): string {
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  return `${(size / 1024 / 1024).toFixed(1)} MB`
}

function getAttachmentKindLabel(file: UploadedFile): string {
  switch (getAttachmentVisualKind(file)) {
    case 'image':
      return '图片'
    case 'pdf':
      return 'PDF'
    case 'document':
      return '文档'
    case 'spreadsheet':
      return '表格'
    case 'slides':
      return '演示'
    case 'archive':
      return '压缩包'
    case 'audio':
      return '音频'
    case 'video':
      return '视频'
    case 'code':
      return '代码'
    case 'text':
      return '文本'
    default:
      return '文件'
  }
}

function getAttachmentExtension(file: UploadedFile): string {
  const source = file.name || file.filePath
  const normalized = source.replace(/\\/g, '/')
  const baseName = normalized.split('/').pop() || normalized
  const dotIndex = baseName.lastIndexOf('.')
  return dotIndex >= 0 ? baseName.slice(dotIndex + 1).toLowerCase() : ''
}

function getAttachmentFormatLabel(file: UploadedFile): string {
  const normalized = (getAttachmentExtension(file) || file.mimeType.split('/')[1] || '')
    .toLowerCase()
    .trim()

  switch (normalized) {
    case 'jpeg':
    case 'jpg':
    case 'jfif':
      return 'JPG'
    case 'svg':
    case 'svg+xml':
      return 'SVG'
    case 'x-icon':
    case 'vnd.microsoft.icon':
    case 'ico':
      return 'ICO'
    case 'apng':
      return 'APNG'
    case 'avif':
      return 'AVIF'
    default:
      return normalized ? normalized.toUpperCase() : ''
  }
}

function getAttachmentVisualKind(file: UploadedFile): AttachmentVisualKind {
  if (file.isImage) return 'image'
  const mime = file.mimeType.toLowerCase()
  const ext = getAttachmentExtension(file)

  if (mime.includes('pdf') || ext === 'pdf') return 'pdf'
  if (mime.includes('presentation') || ['ppt', 'pptx', 'key'].includes(ext)) return 'slides'
  if (mime.includes('sheet') || mime.includes('excel') || mime.includes('csv') || ['xls', 'xlsx', 'csv'].includes(ext)) return 'spreadsheet'
  if (mime.includes('word') || mime.includes('doc') || ['doc', 'docx', 'rtf'].includes(ext)) return 'document'
  if (mime.includes('zip') || mime.includes('rar') || mime.includes('compressed') || ['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) return 'archive'
  if (mime.startsWith('audio/')) return 'audio'
  if (mime.startsWith('video/')) return 'video'
  if (
    mime.includes('markdown')
    || mime.includes('json')
    || mime.includes('xml')
    || mime.includes('javascript')
    || mime.includes('typescript')
    || ['js', 'jsx', 'ts', 'tsx', 'py', 'go', 'java', 'rs', 'html', 'css', 'json', 'md', 'sql', 'xml', 'yaml', 'yml'].includes(ext)
  ) {
    return 'code'
  }
  if (mime.startsWith('text/') || mime.includes('text') || ['txt', 'log'].includes(ext)) return 'text'
  return 'file'
}

function getAttachmentIconSvg(file: UploadedFile): string {
  const kind = getAttachmentVisualKind(file)
  return attachmentIconSvgs[kind === 'image' ? 'file' : kind] || attachmentIconSvgs.file
}

function getAttachmentBadgeText(file: UploadedFile): string {
  const ext = getAttachmentExtension(file)
  if (ext) return ext.slice(0, 4).toUpperCase()
  return getAttachmentKindLabel(file).slice(0, 4).toUpperCase()
}

function getAttachmentToneClass(file: UploadedFile): string {
  return `attachment-tone--${getAttachmentVisualKind(file)}`
}

function buildImageRequestMessageContent(prompt: string): string {
  return `生图需求\n${prompt.trim()}`
}

function extractImagePrompt(text: string): string | null {
  const normalized = text.trim()
  if (!normalized) return null

  for (const prefix of IMAGE_COMMAND_PREFIXES) {
    if (normalized.toLowerCase().startsWith(prefix.toLowerCase())) {
      const prompt = normalized.slice(prefix.length).trim()
      return prompt || null
    }
  }

  return null
}

function openAttachment(file: UploadedFile): void {
  const url = filePathToUrl(file.filePath)
  window.open(url, '_blank', 'noopener')
}

async function downloadAttachment(file: UploadedFile): Promise<void> {
  try {
    const result = await window.api.chatSaveUploadedFileAs(file.filePath, file.name)
    if (!result?.canceled) {
      toast.success(`已保存：${file.name}`)
    }
  } catch (error: any) {
    toast.error(error?.message || '下载失败')
  }
}

async function ensureConversationReady(): Promise<string | null> {
  if (activeConversationId.value) return activeConversationId.value

  await createNewChat()
  if (!activeConversationId.value) {
    toast.error('无法创建对话，请重试')
    return null
  }

  return activeConversationId.value
}

function handleImageModeToggle(nextValue: boolean): void {
  if (isStreaming.value) return

  if (nextValue && pendingUploads.value.length > 0) {
    toast.warning('生图模式暂不支持与附件同时发送，请先发送或清空附件')
    return
  }

  imageModeEnabled.value = nextValue
  syncSelectedModelForCurrentContext(nextValue)

  if (nextValue && (!selectedProviderId.value || !selectedModel.value)) {
    toast.warning('当前未找到可用的生图模型，请在设置或模型配置中选择图片模型')
  }
}

function buildAbortLikeMessage(error: unknown): boolean {
  const message = String((error as { message?: string })?.message || error || '').toLowerCase()
  return message.includes('abort') || message.includes('cancel') || message.includes('stopped')
}

async function sendImageMessage(rawPrompt: string): Promise<void> {
  const prompt = extractImagePrompt(rawPrompt) ?? rawPrompt.trim()
  if (!prompt) {
    toast.warning('请输入生图描述')
    return
  }

  if (!selectedProviderId.value || !selectedModel.value) {
    syncSelectedModelForCurrentContext(true)
  }

  if (!selectedProviderId.value || !selectedModel.value) {
    toast.error('当前未找到可用的生图模型，请先在设置中选择支持生图的模型')
    return
  }

  if (selectedAgentMode.value === 'manual') {
    selectedAgentMode.value = 'auto'
    selectedChatAgentIds.value = []
    showMultiAgentPanel.value = false
    persistChatControls()
  }

  showInChatActions.value = false

  const conversationId = await ensureConversationReady()
  if (!conversationId) return

  const userMessage: Message = {
    id: Date.now().toString(),
    role: 'user',
    content: buildImageRequestMessageContent(prompt),
    createdAt: new Date().toISOString()
  }
  messages.value.push(userMessage)
  expandRenderedMessages(1)
  inputText.value = ''
  autoResizeTextarea()
  userHasScrolledUp.value = false
  await scrollToBottomAggressive()

  isStreaming.value = true
  generationMode.value = 'image'
  pendingImagePrompt.value = prompt
  streamingContent.value = ''
  streamingRenderedContent.value = ''
  activeToolCalls.value = []
  activeTaskPlan.value = null
  workflowRuns.value = new Map()
  dispatchLogLines.value = []
  debugInfo.value = `[生图中] 提供商=${selectedProviderId.value || '自动'}, 模型=${selectedModel.value || '自动'}`
  void startStreamingTimeout(true)
  startElapsedTimer()

  try {
    await window.api.chatGenerateImage(
      conversationId,
      prompt,
      selectedProviderId.value || undefined,
      selectedModel.value || undefined
    )

    clearStreamingVisualState()
    debugInfo.value = '[完成] 图片已生成'
    await loadConversations()
    if (activeConversationId.value) {
      await loadMessages(activeConversationId.value)
    }
    toast.success('图片已生成，已显示在聊天中')
  } catch (error: any) {
    console.error('Failed to generate image:', error)
    const aborted = buildAbortLikeMessage(error)
    clearStreamingVisualState()
    debugInfo.value = aborted ? '[已停止] 图片生成已取消' : `[错误] ${error?.message || error}`
    if (aborted) {
      toast.info('已停止图片生成')
    } else {
      toast.error(error?.message || '图片生成失败')
    }
    if (activeConversationId.value) {
      await loadMessages(activeConversationId.value)
    }
  }
}

function buildMessageContentWithAttachments(text: string, files: UploadedFile[]): string {
  if (files.length === 0) return text
  const lightweightAttachments = files.map(file => ({
    id: file.id,
    name: file.name,
    size: file.size,
    mimeType: file.mimeType,
    mime_type: file.mimeType,
    isImage: file.isImage,
    filePath: file.filePath,
    file_path: file.filePath,
    previewText: file.previewText,
    previewTruncated: file.previewTruncated
  }))
  const attachmentJson = JSON.stringify(lightweightAttachments)
  const messageText = text.trim()
  const usageHint = ATTACHMENT_HINT_LINE
  if (!messageText) {
    return `${ATTACHMENT_BLOCK_START}${attachmentJson}${ATTACHMENT_BLOCK_END}\n${usageHint}`
  }
  return `${ATTACHMENT_BLOCK_START}${attachmentJson}${ATTACHMENT_BLOCK_END}\n${usageHint}\n\n${messageText}`
}

async function ensureAttachmentImageUrl(file: UploadedFile): Promise<void> {
  if (!file.isImage || !file.filePath) return

  const key = file.filePath
  if (file.dataUrl) {
    attachmentImageUrls.value = { ...attachmentImageUrls.value, [key]: file.dataUrl }
    return
  }
  if (attachmentImageUrls.value[key] || loadingAttachmentImagePaths.has(key)) return

  loadingAttachmentImagePaths.add(key)
  try {
    const dataUrl = await window.api.chatReadUploadedImageDataUrl(key)
    if (!dataUrl) return
    attachmentImageUrls.value = { ...attachmentImageUrls.value, [key]: dataUrl }
  } catch (error) {
    console.warn('Failed to load image attachment preview:', error)
  } finally {
    loadingAttachmentImagePaths.delete(key)
  }
}

function preloadUploadedImages(files: UploadedFile[]): void {
  for (const file of files) {
    if (!file.isImage) continue
    void ensureAttachmentImageUrl(file)
  }
}

function preloadMessageImageAttachments(messageList: Message[]): void {
  for (const message of messageList) {
    const payload = getParsedMessagePayload(message)
    for (const attachment of payload.attachments) {
      if (!attachment.isImage) continue
      void ensureAttachmentImageUrl(attachment)
    }
  }
}

function getAttachmentImageSrc(file: UploadedFile): string {
  return file.dataUrl || attachmentImageUrls.value[file.filePath] || ''
}

function getImageAttachments(message: Message): UploadedFile[] {
  return getPayloadForRenderedMessage(message).attachments.filter(file => file.isImage)
}

function getNonImageAttachments(message: Message): UploadedFile[] {
  return getPayloadForRenderedMessage(message).attachments.filter(file => !file.isImage)
}

function isImageGalleryCollapsed(messageId: string): boolean {
  return collapsedImageMessageIds.value.has(messageId)
}

function toggleImageGallery(messageId: string): void {
  const next = new Set(collapsedImageMessageIds.value)
  if (next.has(messageId)) next.delete(messageId)
  else next.add(messageId)
  collapsedImageMessageIds.value = next
}

function getImageFormatSummary(files: UploadedFile[]): string {
  const formats = Array.from(new Set(
    files
      .map(getAttachmentFormatLabel)
      .filter(Boolean)
  ))

  if (formats.length === 0) return ''
  if (formats.length <= 3) return formats.join(' / ')
  return `${formats.slice(0, 3).join(' / ')} +${formats.length - 3}`
}

function revealUploadPanel() {
  if (isComposerCollapsed.value) {
    isComposerCollapsed.value = false
  }
  showUploadPanel.value = true
}

function mergePendingUploads(uploadedFiles: UploadedFile[]) {
  if (uploadedFiles.length === 0) return

  const existing = new Set(pendingUploads.value.map(file => file.filePath))
  const merged = [...pendingUploads.value]

  for (const file of uploadedFiles) {
    if (existing.has(file.filePath)) continue
    merged.push(file)
    existing.add(file.filePath)
  }

  pendingUploads.value = merged
  preloadUploadedImages(merged)
  revealUploadPanel()
}

async function pickAndUploadFiles() {
  try {
    const files = await window.api.chatUploadFile()
    if (!files || files.length === 0) return
    mergePendingUploads(files)
  } catch (e: any) {
    toast.error(e?.message || '上传文件失败')
  }
}

function isBlobUrl(url?: string): boolean {
  return typeof url === 'string' && url.startsWith('blob:')
}

function releaseUploadPreview(file?: UploadedFile): void {
  if (!file) return
  if (isBlobUrl(file.dataUrl)) {
    try {
      URL.revokeObjectURL(file.dataUrl!)
    } catch {
      // ignore
    }
  }
}

function clearAllPendingUploads() {
  pendingUploads.value.forEach(file => releaseUploadPreview(file))
  pendingUploads.value = []
}

function removePendingUpload(filePath: string) {
  const target = pendingUploads.value.find(file => file.filePath === filePath)
  releaseUploadPreview(target)
  pendingUploads.value = pendingUploads.value.filter(file => file.filePath !== filePath)
}

function getPendingUploadPreviewUrl(file: UploadedFile): string {
  if (file.dataUrl) return file.dataUrl
  if (file.isImage) return attachmentImageUrls.value[file.filePath] || ''
  return ''
}

async function fileToBase64(file: File): Promise<string> {
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : ''
      const base64 = result.includes(',') ? result.split(',')[1] : ''
      resolve(base64)
    }
    reader.onerror = () => reject(reader.error || new Error('读取粘贴文件失败'))
    reader.readAsDataURL(file)
  })
}

async function uploadClipboardFiles(files: File[]) {
  if (files.length === 0) return

  const payloads: ClipboardUploadPayload[] = []
  const localPreviewUrls: string[] = []

  for (const file of files) {
    const dataBase64 = await fileToBase64(file)
    if (!dataBase64) continue

    payloads.push({
      name: file.name || `粘贴文件-${Date.now()}`,
      mimeType: file.type || 'application/octet-stream',
      dataBase64
    })
    localPreviewUrls.push(file.type.startsWith('image/') ? URL.createObjectURL(file) : '')
  }

  if (payloads.length === 0) return

  try {
    const uploaded = await window.api.chatUploadClipboardFiles(payloads)
    const existing = new Set(pendingUploads.value.map(file => file.filePath))
    const newlyUploaded: UploadedFile[] = []

    for (let i = 0; i < uploaded.length; i++) {
      const file = uploaded[i]
      if (existing.has(file.filePath)) {
        const preview = localPreviewUrls[i]
        if (preview) URL.revokeObjectURL(preview)
        continue
      }
      if (file.isImage && localPreviewUrls[i]) {
        file.dataUrl = localPreviewUrls[i]
      }
      newlyUploaded.push(file)
      existing.add(file.filePath)
    }

    mergePendingUploads(newlyUploaded)
  } catch (e: any) {
    localPreviewUrls.forEach(url => {
      if (!url) return
      try { URL.revokeObjectURL(url) } catch { /* ignore */ }
    })
    toast.error(e?.message || '粘贴上传失败')
  }
}

async function handleInputPaste(event: ClipboardEvent) {
  const clipboard = event.clipboardData
  if (!clipboard) return
  const files = Array.from(clipboard.files || [])
  if (files.length === 0) return
  event.preventDefault()
  await uploadClipboardFiles(files)
}

function hasDraggedFiles(event: DragEvent): boolean {
  const types = event.dataTransfer?.types
  if (!types) return false
  return Array.from(types).includes('Files')
}

function clearDragState() {
  chatDragDepth.value = 0
  isDragOverChat.value = false
}

async function uploadDroppedFiles(files: File[]) {
  if (files.length === 0) return

  const droppedPaths = files
    .map(file => String((file as File & { path?: string }).path || '').trim())
    .filter(Boolean)

  if (droppedPaths.length === files.length) {
    const uploaded = await window.api.chatUploadDroppedFiles(droppedPaths)
    if (uploaded.length === 0) {
      toast.error('未识别到可上传的文件')
      return
    }
    mergePendingUploads(uploaded)
    return
  }

  await uploadClipboardFiles(files)
}

function handleChatDragEnter(event: DragEvent) {
  if (!hasDraggedFiles(event)) return
  event.preventDefault()
  chatDragDepth.value += 1
  isDragOverChat.value = true
}

function handleChatDragOver(event: DragEvent) {
  if (!hasDraggedFiles(event)) return
  event.preventDefault()
  if (event.dataTransfer) {
    event.dataTransfer.dropEffect = 'copy'
  }
  isDragOverChat.value = true
}

function handleChatDragLeave(event: DragEvent) {
  if (!hasDraggedFiles(event)) return
  event.preventDefault()
  chatDragDepth.value = Math.max(0, chatDragDepth.value - 1)
  if (chatDragDepth.value === 0) {
    isDragOverChat.value = false
  }
}

async function handleChatDrop(event: DragEvent) {
  if (!hasDraggedFiles(event)) return
  event.preventDefault()
  clearDragState()

  const files = Array.from(event.dataTransfer?.files || [])
  if (files.length === 0) return

  try {
    await uploadDroppedFiles(files)
  } catch (error: any) {
    toast.error(error?.message || '拖拽上传失败')
  }
}

function getAttachmentKey(messageId: string, filePath: string): string {
  return `${messageId}|${filePath}`
}

function isAttachmentExpanded(messageId: string, filePath: string): boolean {
  return expandedAttachmentKeys.value.has(getAttachmentKey(messageId, filePath))
}

function filePathToUrl(filePath: string): string {
  const normalized = filePath.replace(/\\/g, '/')
  const segments = normalized.split('/').filter((segment, index) => !(index === 0 && segment === ''))

  if (segments.length > 0 && /^[A-Za-z]:$/.test(segments[0])) {
    const [drive, ...rest] = segments
    return `file:///${drive}/${rest.map(segment => encodeURIComponent(segment)).join('/')}`
  }

  return `file:///${segments.map(segment => encodeURIComponent(segment)).join('/')}`
}

function buildWorkflowFallbackNode(event: WorkflowStepEvent): WorkflowNode {
  return {
    id: event.nodeId,
    type: 'agent',
    label: event.nodeLabel,
    config: {},
    position: { x: 0, y: 0 }
  }
}

function isWorkflowRunCompleted(run: WorkflowRun): boolean {
  const execNodes = run.nodes.filter(node => node.type !== 'start' && node.type !== 'end')
  if (execNodes.length === 0) return false
  return execNodes.every((node) => {
    const status = run.steps.get(node.id)?.status
    return status === 'completed' || status === 'failed' || status === 'skipped'
  })
}

function scheduleWorkflowHistorySync(workflowId: string): void {
  if (!activeConversationId.value) return
  if (completedWorkflowHistorySyncIds.value.has(workflowId)) return
  completedWorkflowHistorySyncIds.value.add(workflowId)

  window.setTimeout(() => {
    if (!activeConversationId.value) return
    void loadMessages(activeConversationId.value)
  }, 260)
}

function handleWorkflowStepEvent(event: WorkflowStepEvent) {
  refreshStreamingTimeout()
  const nextMap = new Map(workflowRuns.value)
  const existing = nextMap.get(event.workflowId)
  const fallbackNode = buildWorkflowFallbackNode(event)
  const existingNodes = existing?.nodes ?? []
  const nodes = existingNodes.some(node => node.id === event.nodeId)
    ? existingNodes
    : [...existingNodes, fallbackNode]
  const steps = new Map(existing?.steps ?? [])
  steps.set(event.nodeId, event)

  nextMap.set(event.workflowId, {
    workflowId: event.workflowId,
    workflowName: existing?.workflowName || `工作流 ${event.workflowId.slice(0, 8)}`,
    nodes: nodes.length > 0 ? nodes : [fallbackNode],
    steps
  })

  workflowRuns.value = nextMap
  void hydrateWorkflowRunMetadata(event.workflowId)
  const updatedRun = nextMap.get(event.workflowId)
  if (updatedRun && isWorkflowRunCompleted(updatedRun)) {
    scheduleWorkflowHistorySync(event.workflowId)
  }
  scheduleAutoScroll()
}

async function hydrateWorkflowRunMetadata(workflowId: string) {
  if (workflowMetadataLoading.has(workflowId)) return
  workflowMetadataLoading.add(workflowId)

  try {
    const workflow = await window.api.workflowGet(workflowId)
    if (!workflow) return

    const current = workflowRuns.value.get(workflowId)
    if (!current) return

    const nextMap = new Map(workflowRuns.value)
    nextMap.set(workflowId, {
      ...current,
      workflowName: workflow.name || current.workflowName,
      nodes: Array.isArray(workflow.nodes) && workflow.nodes.length > 0
        ? workflow.nodes
        : current.nodes
    })
    workflowRuns.value = nextMap
  } catch (error) {
    console.warn('Failed to load workflow metadata:', error)
  } finally {
    workflowMetadataLoading.delete(workflowId)
  }
}

async function toggleAttachmentPreview(messageId: string, attachment: UploadedFile) {
  const key = getAttachmentKey(messageId, attachment.filePath)
  if (expandedAttachmentKeys.value.has(key)) {
    expandedAttachmentKeys.value.delete(key)
    return
  }
  expandedAttachmentKeys.value.add(key)

  if (attachment.isImage) return
  await loadAttachmentTextPreview(attachment, false)
}

async function loadAttachmentTextPreview(attachment: UploadedFile, append: boolean) {
  const stateKey = attachment.filePath
  const current = attachmentPreviewStates.value[stateKey] ?? {
    loading: false,
    content: attachment.previewText ?? '',
    nextOffset: attachment.previewText ? attachment.previewText.length : 0,
    hasMore: Boolean(attachment.previewTruncated),
    error: undefined
  }
  if (current.loading) return
  if (append && !current.hasMore) return

  attachmentPreviewStates.value[stateKey] = { ...current, loading: true, error: undefined }
  try {
    const preview = await window.api.chatReadUploadedFilePreview(attachment.filePath, {
      offset: append ? current.nextOffset : 0,
      limit: 24 * 1024
    }) as UploadedFilePreview

    if (preview.kind !== 'text') {
      attachmentPreviewStates.value[stateKey] = {
        loading: false,
        content: '',
        nextOffset: 0,
        hasMore: false,
        error: '该文件暂不支持文本预览'
      }
      return
    }

    const incoming = preview.content ?? ''
    attachmentPreviewStates.value[stateKey] = {
      loading: false,
      content: append ? `${current.content}${incoming}` : incoming,
      nextOffset: preview.nextOffset ?? incoming.length,
      hasMore: Boolean(preview.hasMore)
    }
  } catch (e: any) {
    attachmentPreviewStates.value[stateKey] = {
      ...current,
      loading: false,
      error: e?.message || '读取文件内容失败'
    }
  }
}

async function sendMessage() {
  const content = inputText.value.trim()
  if (isStreaming.value) return

  if (imageModeEnabled.value) {
    if (pendingUploads.value.length > 0) {
      toast.warning('生图模式暂不支持与附件同时发送，请先发送或清空附件')
      return
    }
    if (!content) {
      toast.warning('请输入生图描述')
      return
    }
    await sendImageMessage(content)
    return
  }

  if (content.length === 0 && pendingUploads.value.length === 0) return

  const imagePrompt = pendingUploads.value.length === 0 ? extractImagePrompt(content) : null
  if (imagePrompt) {
    await sendImageMessage(content)
    return
  }

  if (selectedAgentMode.value === 'manual') {
    selectedAgentMode.value = 'auto'
    selectedChatAgentIds.value = []
    showMultiAgentPanel.value = false
    persistChatControls()
  }

  showInChatActions.value = false

  const conversationId = await ensureConversationReady()
  if (!conversationId) return

  const uploadingFiles = pendingUploads.value.map(file => ({ ...file }))
  const finalContent = buildMessageContentWithAttachments(content, uploadingFiles)
  const userMessage: Message = {
    id: Date.now().toString(),
    role: 'user',
    content: finalContent,
    createdAt: new Date().toISOString()
  }
  messages.value.push(userMessage)
  preloadMessageImageAttachments([userMessage])
  expandRenderedMessages(1)
  inputText.value = ''
  pendingUploads.value = []
  autoResizeTextarea()
  userHasScrolledUp.value = false
  await scrollToBottomAggressive()

  isStreaming.value = true
  generationMode.value = 'chat'
  pendingImagePrompt.value = ''
  streamingContent.value = ''
  streamingRenderedContent.value = ''
  activeToolCalls.value = []
  activeTaskPlan.value = null
  workflowRuns.value = new Map()
  dispatchLogLines.value = []
  debugInfo.value = `[发送中] 提供商=${selectedProviderId.value || '自动'}, 模型=${selectedModel.value || '自动'}`
  void startStreamingTimeout(true)
  startElapsedTimer()

  try {
    const chatOptions: ChatRequestOptions = {
      orchestrationMode: selectedAgentMode.value !== 'single',
      roleId: selectedRoleId.value || undefined,
      agentMode: selectedAgentMode.value,
      selectedAgentIds: undefined
    }

    await window.api.chatSendMessage(
      conversationId,
      finalContent,
      selectedProviderId.value || undefined,
      selectedModel.value || undefined,
      chatOptions
    )
    uploadingFiles.forEach(file => releaseUploadPreview(file))
  } catch (e: any) {
    console.error('Failed to send message:', e)
    debugInfo.value = `[IPC错误] ${e.message || e}`
    toast.error(e.message || '发送消息失败，请检查模型配置')
    isStreaming.value = false
    generationMode.value = null
    pendingImagePrompt.value = ''
    clearStreamingTimeout()
    stopElapsedTimer()
    messages.value = messages.value.filter(m => m.id !== userMessage.id)
    pendingUploads.value = uploadingFiles
  }
}

async function stopGeneration() {
  try {
    await window.api.chatStopGeneration()
  } catch (e) {
    console.error('Failed to stop generation:', e)
  }
  // Force reset streaming state
  handleStreamEnd()
}

function scheduleAutoScroll(force = false): void {
  if (force) {
    void scrollToBottomAggressive()
    return
  }
  if (autoScrollFrame !== null) return

  autoScrollFrame = window.requestAnimationFrame(() => {
    autoScrollFrame = null
    void scrollToBottom()
  })
}

function handleStreamChunk(chunk: StreamChunkV2) {
  refreshStreamingTimeout()
  debugInfo.value = `[接收中] type=${chunk.type}`
  switch (chunk.type) {
    case 'text':
      streamingContent.value += chunk.content
      scheduleStreamingMarkdownRender()
      debugInfo.value = `[流式接收] 已收到 ${streamingContent.value.length} 字符`
      // Collect dispatch log lines (lines with progress markers)
      if (chunk.content.includes('●') || chunk.content.includes('✓') || chunk.content.includes('✗')) {
        for (const line of chunk.content.split('\n')) {
          if ((line.includes('●') || line.includes('✓') || line.includes('✗')) && line.trim()) {
            dispatchLogLines.value.push(line.trim())
            if (dispatchLogLines.value.length > 100) dispatchLogLines.value.shift()
            showDispatchLog.value = true
          }
        }
      }
      scheduleAutoScroll()
      break

    case 'tool_call': {
      const existing = activeToolCalls.value.find(tc => tc.id === chunk.toolCall.id)
      if (existing) {
        existing.status = chunk.status
      } else {
        activeToolCalls.value.push({
          id: chunk.toolCall.id,
          name: chunk.toolCall.name,
          status: chunk.status,
          arguments: chunk.toolCall.arguments,
          needsApproval: false
        })
      }
      scheduleAutoScroll()
      break
    }

    case 'tool_result': {
      const tc = activeToolCalls.value.find(t => t.id === chunk.result.toolCallId)
      if (tc) {
        tc.status = chunk.result.success ? 'completed' : 'failed'
        tc.output = capToolLiveText(chunk.result.output)
        tc.error = capToolLiveText(chunk.result.error)
        tc.durationMs = chunk.result.durationMs
      }
      scheduleAutoScroll()
      break
    }

    case 'error':
      console.error('Stream error chunk:', chunk.error)
      toast.error(chunk.error || '工具执行异常')
      break
  }
}

function handleToolCallEvent(event: ToolCallEvent) {
  refreshStreamingTimeout()
  if (event.status === 'pending') {
    // This is an approval request
    const existing = activeToolCalls.value.find(tc => tc.id === event.toolCallId)
    if (existing) {
      existing.needsApproval = true
    } else {
      activeToolCalls.value.push({
        id: event.toolCallId,
        name: event.toolName,
        status: 'pending',
        arguments: event.arguments,
        needsApproval: true
      })
    }
    scheduleAutoScroll()
  }
}

async function approveToolCall(toolCallId: string) {
  const tc = activeToolCalls.value.find(t => t.id === toolCallId)
  if (tc) {
    tc.needsApproval = false
    tc.status = 'running'
  }
  await window.api.toolApprove(toolCallId)
}

async function denyToolCall(toolCallId: string) {
  const tc = activeToolCalls.value.find(t => t.id === toolCallId)
  if (tc) {
    tc.needsApproval = false
    tc.status = 'denied'
  }
  await window.api.toolDeny(toolCallId)
}

function clearStreamingVisualState(): void {
  clearStreamingTimeout()
  stopElapsedTimer()
  if (streamingRenderTimer) {
    clearTimeout(streamingRenderTimer)
    streamingRenderTimer = null
  }
  streamingContent.value = ''
  streamingRenderedContent.value = ''
  activeToolCalls.value = []
  activeTaskPlan.value = null
  isStreaming.value = false
  generationMode.value = null
  pendingImagePrompt.value = ''
}

function handleStreamEnd() {
  const completedMode = generationMode.value
  const receivedLength = streamingContent.value.length
  clearStreamingVisualState()
  debugInfo.value = completedMode === 'image'
    ? '[完成] 图片生成流程已结束'
    : `[完成] 收到 ${receivedLength} 字符`
  loadConversations()
  // Reload messages from DB to get the full history including tool messages
  // (agent loop already saves all messages to DB, no need to push locally)
  if (activeConversationId.value) {
    loadMessages(activeConversationId.value)
  }
}

function handleStreamError(error: string) {
  const failedMode = generationMode.value
  console.error('Stream error:', error)
  clearStreamingVisualState()
  debugInfo.value = `[错误] ${error}`
  toast.error(error || (failedMode === 'image' ? '图片生成失败' : '生成回复失败'))

  // Reload from DB in case partial messages were saved
  if (activeConversationId.value) {
    loadMessages(activeConversationId.value)
  }
}

function handleDispatchPlanEvent(event: TaskPlanEvent) {
  refreshStreamingTimeout()
  switch (event.type) {
    case 'plan_created':
      activeTaskPlan.value = { ...event.plan }
      scheduleAutoScroll()
      break

    case 'step_started':
      if (activeTaskPlan.value && activeTaskPlan.value.id === event.planId) {
        const step = activeTaskPlan.value.steps.find(s => s.id === event.stepId)
        if (step) {
          step.status = 'running'
          step.startedAt = Date.now()
        }
        activeTaskPlan.value.status = 'executing'
      }
      scheduleAutoScroll()
      break

    case 'step_completed':
      if (activeTaskPlan.value && activeTaskPlan.value.id === event.planId) {
        const step = activeTaskPlan.value.steps.find(s => s.id === event.stepId)
        if (step) {
          step.status = 'completed'
          step.output = event.output
          step.completedAt = Date.now()
        }
      }
      scheduleAutoScroll()
      break

    case 'step_failed':
      if (activeTaskPlan.value && activeTaskPlan.value.id === event.planId) {
        const step = activeTaskPlan.value.steps.find(s => s.id === event.stepId)
        if (step) {
          step.status = 'failed'
          step.error = event.error
          step.completedAt = Date.now()
        }
      }
      scrollToBottom()
      break

    case 'plan_completed':
      if (activeTaskPlan.value && activeTaskPlan.value.id === event.planId) {
        const allCompleted = activeTaskPlan.value.steps.every(s => s.status === 'completed')
        activeTaskPlan.value.status = allCompleted ? 'completed' : 'failed'
        activeTaskPlan.value.completedAt = Date.now()
        toast.success('智能体任务已完成')
      }
      scrollToBottom()
      break
  }
}

async function scrollToBottom(force?: boolean) {
  const container = messagesContainer.value
  if (!container) return
  await nextTick()
  if (force || !userHasScrolledUp.value) {
    container.scrollTop = container.scrollHeight
  }
}

function scheduleConversationBottomSync() {
  if (conversationBottomSyncTimer) {
    clearTimeout(conversationBottomSyncTimer)
    conversationBottomSyncTimer = null
  }
  conversationBottomSyncTimer = setTimeout(() => {
    conversationBottomSyncTimer = null
    void scrollToBottomAggressive()
  }, 140)
}

async function scrollToBottomAggressive() {
  userHasScrolledUp.value = false
  await scrollToBottom(true)
  await nextTick()
  await new Promise<void>((resolve) => {
    window.requestAnimationFrame(() => resolve())
  })
  await scrollToBottom(true)

  if (forceScrollTimer) {
    clearTimeout(forceScrollTimer)
    forceScrollTimer = null
  }
  forceScrollTimer = setTimeout(() => {
    forceScrollTimer = null
    void scrollToBottom(true)
  }, 80)
}

function handleScrollToBottomClick() {
  void scrollToBottomAggressive()
}

function onMessagesScroll() {
  if (!messagesContainer.value) return
  const { scrollTop, scrollHeight, clientHeight } = messagesContainer.value
  userHasScrolledUp.value = scrollHeight - scrollTop - clientHeight > 50
}

function autoResizeTextarea() {
  nextTick(() => {
    composerMentionRef.value?.input?.resizeTextarea?.()
    const el = textareaRef.value
    if (el) {
      el.style.height = 'auto'
      el.style.height = Math.min(el.scrollHeight, 220) + 'px'
    }
  })
}

async function copyMessage(msg: Message) {
  try {
    const payload = getPayloadForRenderedMessage(msg)
    await navigator.clipboard.writeText(payload.text || msg.content)
    copiedMessageId.value = msg.id
    setTimeout(() => { copiedMessageId.value = null }, 2000)
    toast.success('已复制到剪贴板')
  } catch {
    toast.error('复制失败')
  }
}

function stopSpeaking() {
  if (!window.speechSynthesis) return
  window.speechSynthesis.cancel()
  speakingMessageId.value = null
}

function toggleSpeakMessage(msg: Message) {
  if (!window.speechSynthesis || typeof SpeechSynthesisUtterance === 'undefined') {
    toast.warning('当前环境不支持语音朗读')
    return
  }

  if (speakingMessageId.value === msg.id) {
    stopSpeaking()
    return
  }

  window.speechSynthesis.cancel()
  const payload = getPayloadForRenderedMessage(msg)
  const text = payload.text.trim()
  if (!text) {
    toast.warning('该消息没有可朗读内容')
    return
  }

  const utterance = new SpeechSynthesisUtterance(text)
  utterance.lang = 'zh-CN'
  utterance.rate = 1
  utterance.onend = () => {
    if (speakingMessageId.value === msg.id) speakingMessageId.value = null
  }
  utterance.onerror = () => {
    if (speakingMessageId.value === msg.id) speakingMessageId.value = null
  }

  speakingMessageId.value = msg.id
  window.speechSynthesis.speak(utterance)
}

async function regenerateMessage(msg: Message) {
  if (isStreaming.value || !activeConversationId.value) return
  const idx = messages.value.findIndex(m => m.id === msg.id)
  if (idx < 0) return

  let userContent = ''
  for (let i = idx - 1; i >= 0; i--) {
    if (messages.value[i].role === 'user') {
      userContent = messages.value[i].content
      break
    }
  }
  if (!userContent) return

  const toDelete = messages.value.slice(idx)
  for (const m of toDelete) {
    try { await window.api.chatDeleteMessage(m.id) } catch { /* ignore */ }
  }
  messages.value = messages.value.slice(0, idx)

  isStreaming.value = true
  streamingContent.value = ''
  activeToolCalls.value = []
  void startStreamingTimeout(true)

  try {
    await window.api.chatSendMessage(
      activeConversationId.value,
      userContent,
      selectedProviderId.value || undefined,
      selectedModel.value || undefined
    )
  } catch (e: any) {
    toast.error(e.message || '重新生成失败')
    isStreaming.value = false
    clearStreamingTimeout()
  }
}

function startRenameConversation(conv: Conversation) {
  editingConvId.value = conv.id
  editingTitle.value = conv.title || ''
}

async function finishRenameConversation() {
  if (!editingConvId.value) return
  const newTitle = editingTitle.value.trim()
  if (newTitle) {
    try {
      await window.api.chatUpdateConversationTitle(editingConvId.value, newTitle)
      const conv = conversations.value.find(c => c.id === editingConvId.value)
      if (conv) conv.title = newTitle
    } catch {
      toast.error('重命名失败')
    }
  }
  editingConvId.value = null
  editingTitle.value = ''
}

function toggleComposerVisibility(force?: boolean) {
  if (typeof force === 'boolean') {
    isComposerCollapsed.value = !force
  } else {
    isComposerCollapsed.value = !isComposerCollapsed.value
  }

  if (!isComposerCollapsed.value) {
    nextTick(() => textareaRef.value?.focus())
  } else {
    showUploadPanel.value = false
    showModelPanel.value = false
    showMultiAgentPanel.value = false
  }
}

function toggleUploadPanel(force?: boolean) {
  if (isComposerCollapsed.value) {
    isComposerCollapsed.value = false
  }
  if (typeof force === 'boolean') {
    showUploadPanel.value = force
  } else {
    showUploadPanel.value = !showUploadPanel.value
  }
  if (showUploadPanel.value) {
    showModelPanel.value = false
  }
}

function toggleModelPanel(force?: boolean) {
  if (isComposerCollapsed.value) {
    isComposerCollapsed.value = false
  }
  if (typeof force === 'boolean') {
    showModelPanel.value = force
  } else {
    showModelPanel.value = !showModelPanel.value
  }
  if (showModelPanel.value) {
    showUploadPanel.value = false
  }
}

function handleGlobalShortcut(event: KeyboardEvent) {
  const isModifier = event.ctrlKey || event.metaKey
  const key = event.key.toLowerCase()

  if (isModifier && key === 'j') {
    event.preventDefault()
    showUploadPanel.value = false
    showModelPanel.value = false
    nextTick(() => textareaRef.value?.focus())
    return
  }

  if (isModifier && key === 'k') {
    event.preventDefault()
    toggleComposerVisibility()
    return
  }

  if (isModifier && key === 'u') {
    event.preventDefault()
    toggleUploadPanel()
    return
  }

  if (event.key === 'Escape' && showUploadPanel.value) {
    showUploadPanel.value = false
  }
}

function handleKeydown(e: KeyboardEvent) {
  if (composerMentionRef.value?.dropdownVisible) {
    if (e.key === 'Escape' || e.key === 'Enter' || e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      return
    }
  }

  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    void sendMessage()
  }
}

function handleInputBlur() {
  window.setTimeout(() => closeMentionPopup(), 200)
}

function formatTime(dateStr: string | number): string {
  try {
    const d = typeof dateStr === 'number' ? new Date(dateStr) : new Date(dateStr)
    if (isNaN(d.getTime())) return ''
    return d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
  } catch {
    return ''
  }
}

function handlePageRefresh() {
  void (async () => {
    await loadConversations()
    await loadDefaultModelPreference()
    await loadProviders()
    await loadRoles()
    await loadMentionAgents()
    if (activeConversationId.value) {
      await loadMessages(activeConversationId.value)
    }
  })()
}

async function toggleAutoOperate() {
  if (!activeConversationId.value) return
  autoOperate.value = !autoOperate.value
  try {
    await window.api.chatSetAutoOperate(activeConversationId.value, autoOperate.value)
    const conv = conversations.value.find(c => c.id === activeConversationId.value)
    if (conv) conv.autoOperate = autoOperate.value
    toast.success(autoOperate.value ? '自主操作已开启' : '自主操作已关闭')
  } catch {
    autoOperate.value = !autoOperate.value
    toast.error('切换失败')
  }
}

async function handleQuickAction(prompt: string) {
  showInChatActions.value = false
  if (!activeConversationId.value) {
    await createNewChat()
    if (!activeConversationId.value) return
    showInChatActions.value = false
  }
  inputText.value = prompt
  autoResizeTextarea()
  // Focus the textarea so user can edit before sending
  await nextTick()
  textareaRef.value?.focus()
}

async function loadMentionAgents() {
  try {
    const agents = await window.api.agentList()
    mentionAgents.value = (agents || [])
      .filter((a: any) => a.isEnabled)
      .map((a: any) => ({
        id: a.id,
        name: a.name,
        icon: a.icon,
        description: a.description || ''
      }))
    selectedChatAgentIds.value = selectedChatAgentIds.value.filter(id => mentionAgents.value.some(agent => agent.id === id))
    persistChatControls()
  } catch {
    mentionAgents.value = []
    selectedChatAgentIds.value = []
  }
}

function onInputForMention() {
  autoResizeTextarea()
}

function closeMentionPopup() {
}

let removeChunkListener: (() => void) | null = null
let removeEndListener: (() => void) | null = null
let removeErrorListener: (() => void) | null = null
let removeToolEventListener: (() => void) | null = null
let removeTaskResultListener: (() => void) | null = null
let removeDispatchPlanListener: (() => void) | null = null
let removeWorkflowStepListener: (() => void) | null = null

onMounted(async () => {
  loadChatControls()
  await loadConversations()
  await loadDefaultModelPreference()
  await loadProviders()
  await loadRoles()

  // Load bot name
  try {
    const name = await window.api.configGet('botName')
    if (name) botName.value = name
  } catch { /* use default */ }

  // Load mention agents
  await loadMentionAgents()

  removeChunkListener = window.api.onStreamChunk(handleStreamChunk)
  removeEndListener = window.api.onStreamEnd(handleStreamEnd)
  removeErrorListener = window.api.onStreamError(handleStreamError)
  removeToolEventListener = window.api.onToolCallEvent(handleToolCallEvent)
  removeTaskResultListener = window.api.onTaskExecutionResult((result) => {
    if (result.success) {
      toast.success(`[${result.taskName}] ${result.output.slice(0, 100)}`)
    } else {
      toast.error(`[${result.taskName}] ${result.output.slice(0, 100)}`)
    }
    if (result.conversationId && result.conversationId === activeConversationId.value) {
      void loadMessages(result.conversationId)
    }
  })

  removeDispatchPlanListener = window.api.onDispatchPlanEvent(handleDispatchPlanEvent)
  removeWorkflowStepListener = window.api.onWorkflowStepEvent(handleWorkflowStepEvent)

  window.addEventListener('page-refresh', handlePageRefresh)
  window.addEventListener('keydown', handleGlobalShortcut)
  startWelcomeAnimation()
})

watch([activeConversationId, botName], ([conversationId]) => {
  if (conversationId) {
    clearWelcomeAnimationTimers()
    return
  }
  startWelcomeAnimation()
})

onActivated(() => {
  void (async () => {
    await loadDefaultModelPreference()
    await loadProviders()
  })()
})

onUnmounted(() => {
  removeChunkListener?.()
  removeEndListener?.()
  removeErrorListener?.()
  removeToolEventListener?.()
  removeTaskResultListener?.()
  removeDispatchPlanListener?.()
  removeWorkflowStepListener?.()
  clearStreamingTimeout()
  if (streamingRenderTimer) clearTimeout(streamingRenderTimer)
  if (autoScrollFrame !== null) window.cancelAnimationFrame(autoScrollFrame)
  if (forceScrollTimer) clearTimeout(forceScrollTimer)
  if (conversationBottomSyncTimer) clearTimeout(conversationBottomSyncTimer)
  clearWelcomeAnimationTimers()
  stopSpeaking()
  clearDragState()
  clearAllPendingUploads()
  window.removeEventListener('page-refresh', handlePageRefresh)
  window.removeEventListener('keydown', handleGlobalShortcut)
})
</script>

<template>
  <div
    class="chat-view"
    @dragenter.prevent="handleChatDragEnter"
    @dragover.prevent="handleChatDragOver"
    @dragleave.prevent="handleChatDragLeave"
    @drop.prevent="handleChatDrop"
  >
    <aside class="conversation-sidebar">
      <div class="sidebar-header">
        <button class="btn-new-chat" @click="createNewChat">
          <span class="icon">+</span>
          <span>新对话</span>
        </button>
      </div>

      <div class="conversation-list">
        <div v-if="isLoadingConversations" class="loading-hint">
          加载中...
        </div>
        <div v-else-if="conversations.length === 0" class="empty-hint">
          暂无对话
        </div>
        <template v-else>
          <div
            v-for="(conv, convIndex) in conversations"
            :key="conv.id"
            class="conversation-item"
            :class="{ active: conv.id === activeConversationId }"
            :style="{ '--conv-index': Math.min(convIndex, 7) }"
            @click="selectConversation(conv.id)"
          >
            <input
              v-if="editingConvId === conv.id"
              v-model="editingTitle"
              class="conv-title-input"
              @click.stop
              @keydown.enter="finishRenameConversation"
              @blur="finishRenameConversation"
              @vue:mounted="($event: any) => { $event.el?.focus(); $event.el?.select() }"
            />
            <div
              v-else
              class="conv-title"
              @dblclick.stop="startRenameConversation(conv)"
            >
              {{ conv.title || '新对话' }}
            </div>
            <div class="conv-meta">
              <span class="conv-time">{{ formatTime(conv.updatedAt) }}</span>
              <button
                class="btn-edit-conv"
                title="重命名"
                @click.stop="startRenameConversation(conv)"
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>
              </button>
              <button
                class="btn-delete-conv"
                title="删除"
                @click.stop="deleteConversation(conv.id)"
              >
                &times;
              </button>
            </div>
          </div>
        </template>
      </div>
    </aside>

    <main class="message-area">
        <div v-if="isDragOverChat" class="chat-drop-overlay">
          <div class="chat-drop-card">
            <strong>松开即可上传文件</strong>
            <span>支持直接拖拽图片或文档到聊天窗口</span>
          </div>
        </div>
        <div v-if="!activeConversationId" class="welcome-screen">
          <div class="welcome-stage welcome-stage--minimal">
            <section class="welcome-hero-minimal">
              <div class="welcome-brand-lockup">
                <div class="welcome-icon welcome-icon--hero" style="background: #fff">
                  <img :src="gorabbitLogo" alt="GoRabbit" class="welcome-logo-img" />
                </div>
                <div class="welcome-brand-text">
                  <span class="welcome-overline">跨平台本地 AI Agent 工作台</span>
                  <h2 class="welcome-title">
                    <span class="welcome-typed-line" :class="{ 'is-typing': isWelcomeTitleTyping }">{{ typedWelcomeTitle }}</span>
                  </h2>
                </div>
              </div>

              <p class="welcome-type-line">
                <span class="welcome-typed-line welcome-typed-line--headline" :class="{ 'is-typing': isWelcomeHeadlineTyping }">{{ typedWelcomeHeadline }}</span>
              </p>
              <p class="welcome-subtext welcome-subtext--minimal">{{ welcomeSubline }}</p>

              <div class="welcome-inline-actions">
                <button
                  v-for="(action, idx) in quickActions.slice(0, 6)"
                  :key="`${action.iconId}-${idx}`"
                  type="button"
                  class="welcome-inline-action"
                  :style="{ '--welcome-index': idx }"
                  @click="handleQuickAction(action.prompt)"
                >
                  {{ action.title }}
                </button>
              </div>
            </section>
          </div>
        </div>

      <template v-else>
        <div ref="messagesContainer" class="messages-container" @scroll="onMessagesScroll">
          <button
            v-if="hasMoreMessages && !isLoadingOlderMessages"
            class="btn-load-older"
            @click="loadOlderMessages"
          >
            加载更早消息
          </button>
          <div v-else-if="isLoadingOlderMessages" class="loading-hint">正在加载更早消息...</div>
          <div v-if="hiddenMessageGroupCount > 0" class="render-window-hint">
            为提升性能，已折叠 {{ hiddenMessageGroupCount }} 条较早消息
          </div>

          <div class="messages-stack">
          <Transition name="chat-status-reveal" appear>
            <div v-if="isLongTaskRunning" class="long-task-panel">
              <div class="long-task-header">
                <span class="long-task-title">{{ progressHeadline }}</span>
                <span class="long-task-time">已运行 {{ elapsedSeconds }} 秒</span>
              </div>
              <div class="long-task-desc">{{ progressDescription }}</div>
              <div class="long-task-stats">
                <span>待审批 {{ toolCallSummary.pending }}</span>
                <span>执行中 {{ toolCallSummary.running }}</span>
                <span>已完成 {{ toolCallSummary.completed }}</span>
                <span v-if="toolCallSummary.failed > 0">失败 {{ toolCallSummary.failed }}</span>
                <span v-if="toolCallSummary.denied > 0">已拒绝 {{ toolCallSummary.denied }}</span>
              </div>
              <div v-if="recentDispatchPreview.length > 0" class="long-task-logs">
                <div v-for="(line, idx) in recentDispatchPreview" :key="`${idx}-${line}`" class="long-task-log-line">
                  {{ line }}
                </div>
              </div>
            </div>
          </Transition>

          <template v-for="(group, groupIndex) in renderedMessageGroups" :key="group.id">
            <div
              v-if="group.type === 'toolGroup'"
              class="tool-message-wrapper"
              :style="{ '--message-index': Math.min(groupIndex, 6) }"
            >
              <button class="tool-group-header" @click="toggleToolGroup(group.id)">
                工具消息（{{ group.toolMsgs.length }}）{{ expandedToolGroups.has(group.id) ? '收起' : '展开' }}
              </button>
              <div v-if="expandedToolGroups.has(group.id)">
                <ToolCallCard
                  v-for="toolMsg in group.toolMsgs"
                  :key="toolMsg.id"
                  :tool-name="toolMsg.toolName || '未知工具'"
                  status="completed"
                  :output="toolMsg.content"
                />
              </div>
            </div>

            <div
              v-else-if="group.msg.role !== 'system'"
              class="message-wrapper"
              :class="group.msg.role"
              :style="{ '--message-index': Math.min(groupIndex, 6) }"
            >
              <div class="message-avatar">
                <span v-if="group.msg.role === 'user'">我</span>
                <img v-else :src="gorabbitLogo" alt="GoRabbit" class="avatar-logo" />
              </div>
              <div class="message-main">
                <div class="message-bubble">
                  <div
                    v-if="group.msg.role === 'assistant'"
                    class="message-content"
                    v-html="getRenderedHtmlForAssistantMessage(group.msg)"
                  />
                  <div v-else class="message-content">
                    {{ getPayloadForRenderedMessage(group.msg).text }}
                  </div>

                  <div
                    v-if="getPayloadForRenderedMessage(group.msg).attachments.length > 0"
                    class="message-attachments"
                  >
                    <div
                      v-if="getImageAttachments(group.msg).length > 0"
                      class="message-image-gallery"
                    >
                      <div class="message-image-gallery-head">
                        <div class="message-image-gallery-meta">
                          <span class="message-image-gallery-title">图片回显</span>
                          <span class="message-image-gallery-summary">
                            {{ getImageAttachments(group.msg).length }} 张
                            <template v-if="getImageFormatSummary(getImageAttachments(group.msg))">
                              · {{ getImageFormatSummary(getImageAttachments(group.msg)) }}
                            </template>
                          </span>
                        </div>
                        <button
                          class="btn-msg-action"
                          @click="toggleImageGallery(group.msg.id)"
                        >
                          {{ isImageGalleryCollapsed(group.msg.id) ? '展开图片' : '收起图片' }}
                        </button>
                      </div>

                      <div
                        v-if="!isImageGalleryCollapsed(group.msg.id)"
                        class="message-image-grid"
                      >
                        <figure
                          v-for="file in getImageAttachments(group.msg)"
                          :key="file.filePath"
                          class="message-image-card"
                        >
                          <img
                            v-if="getAttachmentImageSrc(file)"
                            :src="getAttachmentImageSrc(file)"
                            :alt="file.name"
                            class="message-image-card-preview"
                            @click="openAttachment(file)"
                          />
                          <div v-else class="attachment-image-loading">图片加载中...</div>
                          <figcaption class="message-image-card-caption">
                            <span class="message-image-card-name">{{ file.name }}</span>
                            <span class="message-image-card-size">{{ formatFileSize(file.size) }}</span>
                          </figcaption>
                          <div class="message-image-card-actions">
                            <button class="btn-msg-action" @click="openAttachment(file)">查看大图</button>
                            <button class="btn-msg-action" @click="downloadAttachment(file)">下载</button>
                          </div>
                        </figure>
                      </div>
                    </div>

                    <div
                      v-for="file in getNonImageAttachments(group.msg)"
                      :key="file.filePath"
                      class="attachment-item"
                    >
                      <div class="attachment-meta">
                        <div class="attachment-meta-left">
                          <div :class="['attachment-file-icon', getAttachmentToneClass(file)]">
                            <span class="attachment-file-icon-svg" v-html="getAttachmentIconSvg(file)" />
                            <span class="attachment-file-icon-badge">{{ getAttachmentBadgeText(file) }}</span>
                          </div>
                          <span class="attachment-kind">{{ getAttachmentKindLabel(file) }}</span>
                          <span class="attachment-name">{{ file.name }}</span>
                        </div>
                        <span class="attachment-size">{{ formatFileSize(file.size) }}</span>
                      </div>
                      <div class="attachment-actions">
                        <button
                          class="btn-msg-action"
                          @click="openAttachment(file)"
                        >
                          打开文件
                        </button>
                        <button
                          class="btn-msg-action"
                          @click="downloadAttachment(file)"
                        >
                          下载
                        </button>
                        <button
                          v-if="!file.isImage"
                          class="btn-msg-action"
                          @click="toggleAttachmentPreview(group.msg.id, file)"
                        >
                          {{ isAttachmentExpanded(group.msg.id, file.filePath) ? '收起内容' : '预览内容' }}
                        </button>
                      </div>
                      <div
                        v-if="isAttachmentExpanded(group.msg.id, file.filePath)"
                        class="attachment-preview"
                      >
                        <div class="attachment-text-preview">
                          <pre>{{
                            attachmentPreviewStates[file.filePath]?.content
                              || file.previewText
                              || ''
                          }}</pre>
                          <div class="attachment-preview-footer">
                            <span v-if="attachmentPreviewStates[file.filePath]?.error" class="attachment-error">
                              {{ attachmentPreviewStates[file.filePath]?.error }}
                            </span>
                            <button
                              v-if="attachmentPreviewStates[file.filePath]?.hasMore"
                              class="btn-msg-action"
                              :disabled="attachmentPreviewStates[file.filePath]?.loading"
                              @click="loadAttachmentTextPreview(file, true)"
                            >
                              {{ attachmentPreviewStates[file.filePath]?.loading ? '加载中...' : '加载更多' }}
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div class="message-bubble-footer">
                  <div class="message-time">{{ formatTime(group.msg.createdAt) }}</div>
                  <div class="message-actions">
                    <button
                      class="btn-msg-action"
                      :title="copiedMessageId === group.msg.id ? '已复制' : '复制'"
                      @click.stop="copyMessage(group.msg)"
                    >
                      {{ copiedMessageId === group.msg.id ? '已复制' : '复制' }}
                    </button>
                    <button
                      v-if="group.msg.role === 'assistant'"
                      class="btn-msg-action"
                      @click.stop="toggleSpeakMessage(group.msg)"
                    >
                      {{ speakingMessageId === group.msg.id ? '停止朗读' : '朗读' }}
                    </button>
                    <button
                      v-if="group.msg.role === 'assistant'"
                      class="btn-msg-action"
                      title="重新生成"
                      @click.stop="regenerateMessage(group.msg)"
                    >
                      重新生成
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </template>

          <div
            v-if="activeTaskPlan"
            class="tool-message-wrapper"
            :style="{ '--message-index': 2 }"
          >
            <TaskPlanCard :plan="activeTaskPlan" />
          </div>

          <div
            v-for="(run, runIndex) in activeWorkflowRuns"
            :key="`wf-${run.workflowId}`"
            class="tool-message-wrapper"
            :style="{ '--message-index': Math.min(runIndex + 2, 6) }"
          >
            <WorkflowProgressCard
              :workflow-id="run.workflowId"
              :workflow-name="run.workflowName"
              :nodes="run.nodes"
              :steps="run.steps"
            />
          </div>

          <div
            v-for="(tc, toolIndex) in activeToolCalls"
            :key="tc.id"
            class="tool-message-wrapper"
            :style="{ '--message-index': Math.min(toolIndex + 3, 6) }"
          >
            <ToolCallApproval
              v-if="tc.needsApproval"
              :tool-call-id="tc.id"
              :tool-name="tc.name"
              :arguments="tc.arguments"
              @approve="approveToolCall"
              @deny="denyToolCall"
            />
            <ToolCallCard
              v-else
              :tool-name="tc.name"
              :status="tc.status"
              :arguments="tc.arguments"
              :output="tc.output"
              :error="tc.error"
              :duration-ms="tc.durationMs"
            />
          </div>

          <div
            v-if="isStreaming && streamingContent"
            class="message-wrapper assistant"
            :style="{ '--message-index': 1 }"
          >
            <div class="message-avatar">
              <img :src="gorabbitLogo" alt="GoRabbit" class="avatar-logo" />
            </div>
            <div class="message-main">
              <div class="message-bubble streaming">
                <div class="message-content" v-html="streamingRenderedContent || renderMarkdown(streamingContent)" />
                <span class="streaming-cursor" />
              </div>
            </div>
          </div>

          <div
            v-if="isStreaming && !streamingContent && activeToolCalls.length === 0"
            class="message-wrapper assistant"
            :style="{ '--message-index': 1 }"
          >
            <div class="message-avatar">
              <img :src="gorabbitLogo" alt="GoRabbit" class="avatar-logo" />
            </div>
            <div class="message-main">
              <div class="message-bubble" :class="{ 'is-image-generating': generationMode === 'image' }">
                <template v-if="generationMode === 'image'">
                  <div class="image-generation-placeholder">
                    <div class="typing-indicator"><span /><span /><span /></div>
                    <div class="image-generation-placeholder__title">正在生成图片</div>
                    <div class="image-generation-placeholder__desc">
                      {{ pendingImagePrompt || '正在根据你的描述绘制图像，完成后会直接显示在聊天中。' }}
                    </div>
                  </div>
                </template>
                <div v-else class="typing-indicator"><span /><span /><span /></div>
              </div>
            </div>
          </div>

          <Transition name="chat-actions-reveal" appear>
            <div v-if="showInChatActions" class="in-chat-actions">
              <div
                v-for="(action, idx) in quickActions"
                :key="idx"
                class="in-chat-action-card"
                :style="{ '--action-index': Math.min(idx, 7) }"
                @click="handleQuickAction(action.prompt)"
              >
                <span class="in-chat-action-label">{{ action.title }}</span>
              </div>
            </div>
          </Transition>
          </div>
        </div>

        <button
          v-if="userHasScrolledUp"
          class="btn-scroll-bottom"
          title="回到底部"
          @click="handleScrollToBottomClick"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
        </button>

        <div v-if="isStreaming" class="chat-runtime-status" :class="`phase-${runtimeStatusPhase}`">
          <span class="status-breath-dot" />
          <span class="status-text">{{ runtimeStatusText }}</span>
          <span class="status-elapsed">已运行 {{ elapsedSeconds }} 秒</span>
        </div>

        <div class="input-area">
          <Transition name="composer-panel-reveal" appear>
            <div v-if="!isComposerCollapsed" class="composer-control-panel">
              <div class="composer-toolbar">
                <div class="composer-toolbar__group composer-toolbar__group--primary">
                  <UiNativeSelect
                    v-model="selectedRoleUiValue"
                    class="chat-scene-select is-role"
                    :options="roleSelectOptions"
                    :disabled="isStreaming"
                    min-width="172px"
                    @change="persistChatControls"
                  />

                  <UiNativeSelect
                    v-model="selectedAgentMode"
                    class="chat-scene-select is-mode"
                    :options="agentModeOptions"
                    :disabled="isStreaming"
                    min-width="164px"
                    @change="handleAgentModeChange"
                  />
                </div>

                <div class="composer-toolbar__group composer-toolbar__group--secondary">
                  <button class="btn-msg-action btn-toolbar-action" :disabled="isStreaming" @click="pickAndUploadFiles">文件</button>
                  <label class="image-mode-toggle" :class="{ 'is-active': imageModeEnabled }" title="开启后发送内容将按生图处理">
                    <UiSwitch :model-value="imageModeEnabled" :disabled="isStreaming" @change="handleImageModeToggle" />
                    <span class="toggle-label-sm">生图</span>
                  </label>
                  <button class="btn-msg-action btn-toolbar-action" :disabled="isStreaming" @click="toggleUploadPanel()">
                    {{ showUploadPanel ? '收起附件' : '附件' }}
                  </button>
                  <button class="btn-msg-action btn-toolbar-action" :disabled="isStreaming" @click="toggleModelPanel()">
                    {{ showModelPanel ? '收起模型' : '模型' }}
                  </button>
                </div>
              </div>

              <Transition name="chat-panel-reveal">
                <div v-if="showModelPanel" class="model-selector">
                  <UiNativeSelect
                    v-model="selectedProviderId"
                    class="chat-scene-select is-mode"
                    :options="providerSelectOptions"
                    :disabled="isStreaming"
                    width="188px"
                    min-width="188px"
                    placeholder="选择提供商"
                    @change="onProviderChange"
                  />
                  <UiNativeSelect
                    v-model="selectedModel"
                    class="chat-scene-select is-mode"
                    :options="modelSelectOptions"
                    :disabled="isStreaming || modelOptions.length === 0"
                    width="188px"
                    min-width="188px"
                    placeholder="选择模型"
                  />
                  <span v-if="providerSelectOptions.length === 0" class="no-provider-hint">
                    {{ imageModeEnabled ? '当前未配置可生图的提供商，请先在设置或模型配置中添加图片模型' : '尚未配置提供商，请先在模型配置中添加' }}
                  </span>
                  <details v-if="debugInfo && shouldCollapseDebugInfo" :key="debugInfo" class="debug-info-details">
                    <summary class="debug-info-summary" :title="debugInfo">
                      <span class="debug-info-label">详情信息</span>
                      <span class="debug-info-text">{{ debugInfoSummary }}</span>
                    </summary>
                    <pre class="debug-info-panel">{{ debugInfo }}</pre>
                  </details>
                  <span v-else-if="debugInfo" class="debug-info" :title="debugInfo">{{ debugInfo }}</span>
                  <label class="auto-operate-toggle" :class="{ 'is-active': autoOperate }" title="开启后工具执行不需要审批">
                    <UiSwitch :model-value="autoOperate" :disabled="isStreaming" @change="toggleAutoOperate" />
                    <span class="toggle-label-sm">自主操作</span>
                  </label>
                </div>
              </Transition>

              <Transition name="chat-panel-reveal">
                <div v-if="showUploadPanel" class="upload-panel">
                  <div class="upload-panel-actions">
                    <button class="btn-msg-action" :disabled="isStreaming" @click="pickAndUploadFiles">选择文件上传</button>
                    <button
                      v-if="pendingUploads.length > 0"
                      class="btn-msg-action"
                      :disabled="isStreaming"
                      @click="clearAllPendingUploads"
                    >
                      清空附件
                    </button>
                  </div>
                  <p class="upload-panel-hint">支持选择、粘贴、拖拽上传图片或文件，图片会本地预览</p>
                  <div v-if="pendingUploads.length > 0" class="pending-upload-list">
                    <div v-for="file in pendingUploads" :key="file.filePath" class="pending-upload-item">
                      <img
                        v-if="file.isImage && getPendingUploadPreviewUrl(file)"
                        :src="getPendingUploadPreviewUrl(file)"
                        :alt="file.name"
                        class="pending-upload-image"
                      />
                      <div v-else-if="file.isImage" class="pending-upload-image pending-upload-image--loading">图片加载中...</div>
                      <div
                        v-else
                        :class="['pending-upload-file-icon', getAttachmentToneClass(file)]"
                      >
                        <span class="attachment-file-icon-svg" v-html="getAttachmentIconSvg(file)" />
                        <span class="attachment-file-icon-badge">{{ getAttachmentBadgeText(file) }}</span>
                      </div>
                      <div class="pending-upload-meta">
                        <span class="pending-upload-kind">{{ getAttachmentKindLabel(file) }}</span>
                        <span class="pending-upload-name">{{ file.name }}</span>
                        <span class="pending-upload-size">{{ formatFileSize(file.size) }}</span>
                      </div>
                      <button class="btn-msg-action" :disabled="isStreaming" @click="removePendingUpload(file.filePath)">
                        移除
                      </button>
                    </div>
                  </div>
                </div>
              </Transition>
            </div>
          </Transition>
          <div class="input-wrapper chat-composer-shell">
            <div class="composer-shell__content">
              <ElMention
                ref="composerMentionRef"
                v-model="inputText"
                class="chat-mention-input"
                popper-class="ui-surface-popper chat-mention-popper"
                type="textarea"
                :rows="1"
                :autosize="{ minRows: 2, maxRows: 5 }"
                :disabled="isStreaming"
                :options="agentMentionOptions"
                :filter-option="filterMentionOption"
                :show-arrow="false"
                :placeholder="composerPlaceholder"
                @input="onInputForMention"
                @keydown="handleKeydown"
                @blur="handleInputBlur"
                @paste="handleInputPaste"
              >
                <template #header>
                  <div class="mention-panel-head">@ 可提及的智能体</div>
                </template>
                <template #label="{ item }">
                  <div class="mention-option">
                    <!-- <span class="mention-option__icon" v-html="getAgentIcon(item.icon)" /> -->
                    <div class="mention-option__body" style="opacity:1;">
                      <div
                        class="mention-option__name"
                        style="color: var(--color-text, #1f2937); -webkit-text-fill-color: var(--color-text, #1f2937); opacity:1;"
                      >
                        {{ item.label || item.value }}
                      </div>
                      <div
                        class="mention-option__desc"
                        style="color: var(--color-text-secondary, #475569); -webkit-text-fill-color: var(--color-text-secondary, #475569); opacity:1;"
                      >
                        {{ item.description || '可提及智能体' }}
                      </div>
                    </div>
                  </div>
                </template>
                <template #footer>
                  <div class="mention-panel-foot">↑↓ 选择 · Enter 插入 · Shift+Enter 换行</div>
                </template>
              </ElMention>

              <div class="composer-footer-bar">
                <div class="composer-footer-meta">
                  <span class="composer-chip">@ 智能体</span>
                  <span class="composer-chip">Shift+Enter 换行</span>
                  <span class="composer-chip">拖拽 / 粘贴上传</span>
                  <span class="composer-chip" :class="{ 'is-accent': imageModeEnabled }">{{ imageModeEnabled ? '当前为生图模式' : '输入 /image 可直接生图' }}</span>
                  <span v-if="pendingUploads.length > 0" class="composer-chip is-accent">{{ pendingUploads.length }} 个附件待发送</span>
                </div>

                <div class="composer-footer-actions">
                  <ElButton
                    v-if="isStreaming"
                    class="composer-circle-btn is-stop"
                    circle
                    title="停止生成"
                    @click="stopGeneration"
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                      <rect x="6" y="6" width="12" height="12" rx="2" />
                    </svg>
                  </ElButton>
                  <ElButton
                    v-else
                    class="composer-circle-btn"
                    type="primary"
                    circle
                    :disabled="!inputText.trim() && pendingUploads.length === 0"
                    @click="sendMessage"
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <path d="M22 2L11 13" />
                      <path d="M22 2L15 22L11 13L2 9L22 2Z" />
                    </svg>
                  </ElButton>
                </div>
              </div>
            </div>
          </div>
        </div>
      </template>
    </main>
  </div>
</template>

<style scoped>
.chat-view {
  display: flex;
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  overflow: hidden;
}

/* ===== Conversation Sidebar ===== */
.conversation-sidebar {
  width: 260px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  background: var(--color-bg-secondary);
  border-right: 1px solid var(--color-border);
}

.sidebar-header {
  padding: 12px;
  border-bottom: 1px solid var(--color-border);
}

.btn-new-chat {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: 100%;
  padding: 10px;
  border-radius: 12px;
  background: var(--color-primary);
  color: #fff;
  font-size: 14px;
  font-weight: 500;
  transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
}

.btn-new-chat:hover {
  background: var(--color-primary-hover);
  transform: translateY(-1px);
  box-shadow: 0 4px 12px color-mix(in srgb, var(--color-primary) 35%, transparent);
}

.btn-new-chat:active {
  transform: translateY(0) scale(0.98);
}

.btn-new-chat .icon {
  font-size: 18px;
  line-height: 1;
}

.conversation-list {
  flex: 1;
  overflow-y: auto;
  padding: 8px;
}

.conversation-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px;
  border-radius: 10px;
  cursor: pointer;
  transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
  margin-bottom: 2px;
}

.conversation-item:hover {
  background: var(--color-bg-tertiary);
}

.conversation-item.active {
  background: var(--color-primary-light);
}

.conv-title {
  flex: 1;
  font-size: 13px;
  color: var(--color-text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  margin-right: 8px;
}

.conversation-item.active .conv-title {
  color: var(--color-primary);
  font-weight: 500;
}

.conv-meta {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.conv-time {
  font-size: 11px;
  color: var(--color-text-muted);
}

.btn-delete-conv {
  width: 20px;
  height: 20px;
  border-radius: 4px;
  background: transparent;
  color: var(--color-text-muted);
  font-size: 16px;
  line-height: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  opacity: 0;
  transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
}

.conversation-item:hover .btn-delete-conv {
  opacity: 1;
}

.btn-delete-conv:hover {
  background: var(--color-danger);
  color: var(--color-danger);
}

/* ===== Message Area ===== */
.message-area {
  flex: 1;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  min-width: 0;
  position: relative;
}

.chat-drop-overlay {
  position: absolute;
  inset: 16px;
  z-index: 30;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
  border: 2px dashed color-mix(in srgb, var(--color-primary) 55%, #ffffff 10%);
  border-radius: 24px;
  background:
    linear-gradient(135deg, color-mix(in srgb, var(--color-primary) 10%, transparent), color-mix(in srgb, var(--color-bg-elevated, #fff) 88%, transparent)),
    color-mix(in srgb, var(--color-bg) 82%, rgba(255, 255, 255, 0.5));
  backdrop-filter: blur(10px);
}

.chat-drop-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 20px 28px;
  border-radius: 20px;
  background: color-mix(in srgb, var(--color-surface, #fff) 86%, transparent);
  color: var(--color-text);
  box-shadow: 0 18px 48px rgba(15, 23, 42, 0.14);
}

.chat-drop-card strong {
  font-size: 18px;
  font-weight: 700;
}

.chat-drop-card span {
  font-size: 13px;
  color: var(--color-text-secondary);
}

.welcome-screen {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  padding: 42px 28px 48px;
  text-align: center;
  animation: fadeInUp 0.5s cubic-bezier(0.4, 0, 0.2, 1);
}

@keyframes fadeInUp {
  from { opacity: 0; transform: translateY(16px); }
  to { opacity: 1; transform: translateY(0); }
}

.welcome-icon {
  width: 72px;
  height: 72px;
  border-radius: 20px;
  overflow: hidden;
  box-shadow: 0 4px 20px color-mix(in srgb, var(--color-primary) 25%, transparent);
}

.welcome-logo-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  box-shadow: 0 4px 20px color-mix(in srgb, var(--color-primary) 25%, transparent);
}

.welcome-title {
  font-size: 26px;
  font-weight: 700;
  color: var(--color-text);
  opacity: 0.8;
  letter-spacing: -0.5px;
}

.welcome-text {
  font-size: 15px;
  color: var(--color-text-muted);
}

.welcome-subtext {
  max-width: 520px;
  font-size: 13px;
  color: var(--color-text-secondary);
  opacity: 0.82;
  font-weight: 500;
  line-height: 1.6;
}

.messages-container {
  flex: 1;
  overflow-y: auto;
  padding: 16px 18px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.message-wrapper {
  display: flex;
  gap: 12px;
  max-width: 86%;
  animation: msgFadeIn 0.3s cubic-bezier(0.4, 0, 0.2, 1);
}

@keyframes msgFadeIn {
  from { opacity: 0; transform: translateY(8px); }
  to { opacity: 1; transform: translateY(0); }
}

.message-wrapper.user {
  align-self: flex-end;
  flex-direction: row-reverse;
}

.message-wrapper.assistant {
  align-self: flex-start;
}

.tool-message-wrapper {
  align-self: flex-start;
  max-width: 70%;
  padding-left: 44px;
  animation: msgFadeIn 0.3s cubic-bezier(0.4, 0, 0.2, 1);
}

.message-avatar {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 13px;
  font-weight: 600;
  flex-shrink: 0;
  overflow: hidden;
}

.avatar-logo {
  width: 100%;
  height: 100%;
  object-fit: cover;
  border-radius: 50%;
}

.message-wrapper.user .message-avatar {
  background: var(--color-primary);
  color: #fff;
}

.message-wrapper.assistant .message-avatar {
  background: var(--color-bg-tertiary);
  color: var(--color-text);
}

.message-bubble {
  padding: 12px 16px;
  border-radius: 16px;
  line-height: 1.6;
  font-size: 14px;
  transition: box-shadow 0.2s ease;
}

.message-wrapper.user .message-bubble {
  background: var(--color-primary);
  color: #fff;
  border-bottom-right-radius: 6px;
  box-shadow: 0 2px 8px color-mix(in srgb, var(--color-primary) 25%, transparent);
}

.message-wrapper.assistant .message-bubble {
  background: var(--color-bg-secondary);
  color: var(--color-text);
  border-bottom-left-radius: 6px;
  border: 1px solid var(--color-border);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.04);
}

.message-content {
  word-break: break-word;
}

.message-wrapper.user .message-content {
  white-space: pre-wrap;
}

.message-content :deep(code) {
  background: rgba(0, 0, 0, 0.1);
  padding: 2px 5px;
  border-radius: 4px;
  font-size: 13px;
  font-family: 'Fira Code', 'Consolas', monospace;
}

/* Markdown rendered content */
.message-content :deep(.code-block) {
  margin: 8px 0;
  border-radius: 10px;
  overflow: hidden;
  border: 1px solid var(--color-border);
}

.message-content :deep(.code-header) {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 12px;
  background: rgba(0, 0, 0, 0.25);
  font-size: 12px;
}

.message-content :deep(.code-lang) {
  color: rgba(255, 255, 255, 0.6);
  font-weight: 500;
  text-transform: lowercase;
}

.message-content :deep(.btn-copy-code) {
  padding: 2px 10px;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.1);
  color: rgba(255, 255, 255, 0.7);
  font-size: 11px;
  cursor: pointer;
  border: none;
  transition: all 0.2s;
}

.message-content :deep(.btn-copy-code:hover) {
  background: rgba(255, 255, 255, 0.2);
  color: #fff;
}

.message-content :deep(.btn-copy-code.copied) {
  background: rgba(34, 197, 94, 0.3);
  color: #4ade80;
}

.message-content :deep(.code-block pre) {
  margin: 0;
  padding: 12px 16px;
  overflow-x: auto;
  background: #22272e;
}

.message-content :deep(.code-block code) {
  background: transparent;
  padding: 0;
  font-size: 13px;
  line-height: 1.5;
  font-family: 'Fira Code', 'Consolas', monospace;
}

.message-content :deep(p) {
  margin: 0 0 8px;
}

.message-content :deep(p:last-child) {
  margin-bottom: 0;
}

.message-content :deep(ul),
.message-content :deep(ol) {
  margin: 4px 0 8px;
  padding-left: 20px;
}

.message-content :deep(li) {
  margin-bottom: 2px;
}

.message-content :deep(blockquote) {
  margin: 8px 0;
  padding: 4px 12px;
  border-left: 3px solid var(--color-primary);
  background: rgba(99, 102, 241, 0.05);
  border-radius: 0 6px 6px 0;
}

.message-content :deep(blockquote p) {
  margin: 0;
}

.message-content :deep(table) {
  border-collapse: collapse;
  margin: 8px 0;
  font-size: 13px;
  width: 100%;
}

.message-content :deep(th),
.message-content :deep(td) {
  border: 1px solid var(--color-border);
  padding: 6px 10px;
  text-align: left;
}

.message-content :deep(th) {
  background: var(--color-bg-tertiary);
  font-weight: 600;
}

.message-content :deep(hr) {
  border: none;
  border-top: 1px solid var(--color-border);
  margin: 12px 0;
}

.message-content :deep(a) {
  color: var(--color-primary);
  text-decoration: none;
}

.message-content :deep(a:hover) {
  text-decoration: underline;
}

.message-content :deep(img) {
  display: block;
  max-width: min(360px, 100%);
  max-height: 280px;
  margin: 8px 0;
  border-radius: 12px;
  border: 1px solid var(--color-border);
  object-fit: cover;
}

.message-content :deep(details) {
  margin: 10px 0;
  border: 1px solid color-mix(in srgb, var(--color-border) 88%, transparent);
  border-radius: 14px;
  background: color-mix(in srgb, var(--color-bg-secondary) 94%, transparent);
  overflow: hidden;
}

.message-content :deep(summary) {
  list-style: none;
  cursor: pointer;
  padding: 12px 14px;
  font-size: 13px;
  font-weight: 650;
  color: var(--color-text);
  user-select: none;
}

.message-content :deep(summary::-webkit-details-marker) {
  display: none;
}

.message-content :deep(details > :not(summary)) {
  padding-left: 14px;
  padding-right: 14px;
}

.message-content :deep(h1),
.message-content :deep(h2),
.message-content :deep(h3),
.message-content :deep(h4) {
  margin: 12px 0 6px;
  font-weight: 600;
}

.message-content :deep(h1) { font-size: 1.3em; }
.message-content :deep(h2) { font-size: 1.15em; }
.message-content :deep(h3) { font-size: 1.05em; }

.message-time {
  font-size: 11px;
  margin-top: 4px;
  opacity: 0.6;
}

.message-bubble.streaming {
  position: relative;
}

.streaming-cursor {
  display: inline-block;
  width: 2px;
  height: 14px;
  background: var(--color-primary);
  margin-left: 2px;
  vertical-align: middle;
  animation: blink 1s step-end infinite;
}

@keyframes blink {
  50% { opacity: 0; }
}

.typing-indicator {
  display: flex;
  gap: 4px;
  padding: 4px 0;
}

.typing-indicator span {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--color-text-muted);
  animation: bounce 1.4s infinite ease-in-out both;
}

.typing-indicator span:nth-child(1) { animation-delay: 0s; }
.typing-indicator span:nth-child(2) { animation-delay: 0.16s; }
.typing-indicator span:nth-child(3) { animation-delay: 0.32s; }

@keyframes bounce {
  0%, 80%, 100% { transform: scale(0.6); opacity: 0.4; }
  40% { transform: scale(1); opacity: 1; }
}

/* ===== In-Chat Quick Action Cards ===== */
.in-chat-actions {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(156px, 1fr));
  gap: 10px;
  padding: 4px 0 8px 44px;
  animation: fadeInUp 0.4s cubic-bezier(0.4, 0, 0.2, 1);
}

.in-chat-action-card {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 50px;
  padding: 12px 14px;
  border-radius: 18px;
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border);
  cursor: pointer;
  transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
}

.in-chat-action-card:hover {
  border-color: var(--color-primary);
  background: var(--color-primary-light);
  transform: translateY(-2px);
  box-shadow: 0 4px 12px color-mix(in srgb, var(--color-primary) 15%, transparent);
}

.in-chat-action-card:active {
  transform: translateY(0) scale(0.97);
}

.in-chat-action-icon {
  color: var(--color-primary);
  display: flex;
  align-items: center;
  flex-shrink: 0;
  opacity: 0.8;
}

.in-chat-action-label {
  font-size: 13px;
  font-weight: 500;
  color: var(--color-text);
  white-space: nowrap;
}

/* ===== Input Area ===== */
.input-area {
  padding: 12px 18px 16px;
  border-top: 1px solid var(--border-float);
  background: color-mix(in srgb, var(--surface-card-muted) 94%, transparent);
  flex-shrink: 0;
  backdrop-filter: blur(18px);
}

.chat-scene-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-bottom: 12px;
}

.scene-select {
  min-width: 140px;
  padding: 6px 10px;
  border: 1px solid var(--color-border);
  border-radius: 8px;
  background: var(--color-bg-secondary);
  color: var(--color-text);
  font-size: 12px;
}


.scene-pill {
  display: inline-flex;
  align-items: center;
  padding: 5px 10px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--color-primary) 10%, transparent);
  color: var(--color-primary);
  font-size: 11px;
  line-height: 1.2;
}

.scene-pill.decade {
  background: color-mix(in srgb, #8b5cf6 12%, transparent);
  color: #8b5cf6;
}

.composer-quick-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}

.model-selector {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}

.model-select {
  padding: 5px 10px;
  border: 1px solid var(--color-border);
  border-radius: 8px;
  background: var(--color-bg-secondary);
  color: var(--color-text);
  font-size: 12px;
  max-width: 200px;
  cursor: pointer;
  transition: all 0.2s ease;
  -webkit-appearance: none;
  appearance: none;
  background-image: url("data:image/svg+xml,%3Csvg width='10' height='6' viewBox='0 0 10 6' fill='none' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='M1 1L5 5L9 1' stroke='%23999' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 8px center;
  padding-right: 24px;
}

.model-select:hover:not(:disabled) {
  border-color: var(--color-primary);
}

.model-select:focus {
  border-color: var(--color-primary);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-primary) 15%, transparent);
  outline: none;
}

.model-select:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.no-provider-hint {
  font-size: 12px;
  color: var(--color-danger);
}

.debug-info {
  font-size: 11px;
  color: var(--color-text-muted);
  font-family: 'Fira Code', 'Consolas', monospace;
  margin-left: auto;
  max-width: min(100%, 360px);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.debug-info-details {
  flex: 1 1 100%;
  width: 100%;
  margin: 2px 0 0;
}

.debug-info-summary {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 38px;
  padding: 0 12px;
  border-radius: 12px;
  border: 1px solid color-mix(in srgb, var(--color-warning) 28%, var(--color-border));
  background: color-mix(in srgb, var(--color-warning) 10%, var(--color-bg-secondary));
  color: var(--color-text-secondary);
  cursor: pointer;
  list-style: none;
}

.debug-info-summary::-webkit-details-marker {
  display: none;
}

.debug-info-label {
  flex-shrink: 0;
  font-size: 11px;
  font-weight: 700;
  color: var(--color-warning);
}

.debug-info-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 11px;
  font-family: 'Fira Code', 'Consolas', monospace;
}

.debug-info-panel {
  margin: 8px 0 0;
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid var(--color-border);
  background: color-mix(in srgb, var(--color-bg-tertiary) 92%, transparent);
  color: var(--color-text-secondary);
  font-size: 11px;
  line-height: 1.6;
  font-family: 'Fira Code', 'Consolas', monospace;
  white-space: pre-wrap;
  word-break: break-word;
  max-height: 180px;
  overflow: auto;
}

.input-wrapper {
  display: flex;
  align-items: flex-end;
  gap: 8px;
  background: var(--color-bg-secondary);
  border: 1.5px solid var(--color-border);
  border-radius: 16px;
  padding: 10px 14px;
  transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
  position: relative;
}

.input-wrapper:focus-within {
  border-color: var(--color-primary);
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--color-primary) 12%, transparent);
}

.message-input {
  flex: 1;
  border: none;
  background: transparent;
  color: var(--color-text);
  font-size: 15px;
  line-height: 1.72;
  resize: none;
  max-height: 220px;
  min-height: 118px;
  padding-top: 2px;
}

.message-input::placeholder {
  color: var(--color-text-muted);
}

.message-input:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.btn-send {
  width: 36px;
  height: 36px;
  border-radius: 12px;
  background: var(--color-primary);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
}

.btn-send:hover:not(:disabled) {
  background: var(--color-primary-hover);
  transform: scale(1.05);
  box-shadow: 0 2px 8px color-mix(in srgb, var(--color-primary) 35%, transparent);
}

.btn-send:active:not(:disabled) {
  transform: scale(0.95);
}

.btn-send:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.btn-stop {
  width: 36px;
  height: 36px;
  border-radius: 12px;
  background: var(--color-danger);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
  animation: pulse-stop 1.5s ease-in-out infinite;
}

.btn-stop:hover {
  opacity: 0.85;
  transform: scale(1.05);
}

.btn-stop:active {
  transform: scale(0.95);
}

@keyframes pulse-stop {
  0%, 100% { box-shadow: 0 0 0 0 rgba(239, 68, 68, 0.3); }
  50% { box-shadow: 0 0 0 6px rgba(239, 68, 68, 0); }
}

/* ===== Utilities ===== */
.loading-hint,
.empty-hint {
  padding: 24px;
  text-align: center;
  color: var(--color-text-muted);
  font-size: 13px;
}

/* ===== Conversation Rename ===== */
.conv-title-input {
  flex: 1;
  min-width: 0;
  padding: 2px 6px;
  border: 1px solid var(--color-primary);
  border-radius: 6px;
  background: var(--color-bg);
  color: var(--color-text);
  font-size: 13px;
  outline: none;
}

.btn-edit-conv {
  width: 20px;
  height: 20px;
  border-radius: 4px;
  background: transparent;
  color: var(--color-text-muted);
  display: flex;
  align-items: center;
  justify-content: center;
  opacity: 0;
  transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
}

.conversation-item:hover .btn-edit-conv {
  opacity: 1;
}

.btn-edit-conv:hover {
  background: var(--color-primary);
  color: var(--color-primary);
}

/* ===== Message Actions ===== */
.message-actions {
  display: flex;
  gap: 4px;
  margin-top: 4px;
  opacity: 0;
  transition: opacity 0.2s ease;
}

.message-wrapper:hover .message-actions {
  opacity: 1;
}

.btn-msg-action {
  padding: 2px 8px;
  border-radius: 6px;
  background: transparent;
  color: var(--color-text-muted);
  font-size: 11px;
  border: 1px solid var(--color-border);
  cursor: pointer;
  transition: all 0.2s ease;
}

.btn-msg-action:hover {
  background: var(--color-bg-tertiary);
  color: var(--color-text);
  border-color: var(--color-text-muted);
}

/* ===== Scroll to Bottom ===== */
.btn-scroll-bottom {
  position: absolute;
  bottom: 2%;
  left: 50%;
  /* transform: translateX(-50%); */
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border);
  color: var(--color-text-muted);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.12);
  z-index: 10;
  transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
  backdrop-filter: blur(8px);
}

.btn-scroll-bottom:hover {
  background: var(--color-primary);
  color: var(--color-primary);
  border-color: var(--color-primary);
  /* transform: scale(1.1); */
}

/* ===== Auto-operate Toggle ===== */
.auto-operate-toggle {
  display: flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  margin-left: auto;
  flex-shrink: 0;
}

.auto-operate-toggle input {
  display: none;
}

.toggle-slider-sm {
  position: relative;
  width: 32px;
  height: 18px;
  border-radius: 9px;
  background: var(--color-bg-tertiary);
  transition: background 0.3s cubic-bezier(0.4, 0, 0.2, 1);
}

.toggle-slider-sm::before {
  content: '';
  position: absolute;
  width: 14px;
  height: 14px;
  left: 2px;
  top: 2px;
  background: #fff;
  border-radius: 50%;
  transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.15);
}

.auto-operate-toggle input:checked + .toggle-slider-sm {
  background: var(--color-primary);
}

.auto-operate-toggle input:checked + .toggle-slider-sm::before {
  transform: translateX(14px);
}

.toggle-label-sm {
  font-size: 11px;
  color: var(--color-text-muted);
  white-space: nowrap;
}

/* ===== Quick Actions ===== */
.quick-actions {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
  margin-top: 24px;
  max-width: 760px;
  width: 100%;
  padding: 0;
}

.quick-action-card {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  min-height: 104px;
  padding: 18px 16px;
  border-radius: 22px;
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border);
  cursor: pointer;
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
}

.quick-action-card:hover {
  border-color: var(--color-primary);
  box-shadow: 0 14px 28px color-mix(in srgb, var(--color-primary) 14%, transparent);
  transform: translateY(-2px);
}

.quick-action-card:active {
  transform: translateY(0) scale(0.98);
}

.quick-action-icon-wrap {
  color: var(--color-primary);
  opacity: 0.8;
  flex-shrink: 0;
  width: 32px;
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: color-mix(in srgb, var(--color-primary) 8%, transparent);
  border-radius: 10px;
  transition: all 0.25s ease;
}

.quick-action-card:hover .quick-action-icon-wrap {
  background: color-mix(in srgb, var(--color-primary) 15%, transparent);
  opacity: 1;
}

.quick-action-text {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.quick-action-title {
  font-size: 15px;
  font-weight: 700;
  color: var(--color-text);
}

.quick-action-subtitle {
  font-size: 12px;
  color: var(--color-text-muted);
  line-height: 1.55;
  white-space: normal;
}

/* ===== Agent Mention Popup ===== */
.agent-mention-popup {
  position: absolute;
  bottom: 100%;
  left: 0;
  right: 0;
  margin-bottom: 4px;
  background: var(--color-bg);
  border: 1px solid var(--color-border);
  border-radius: 14px;
  box-shadow: 0 -4px 24px rgba(0, 0, 0, 0.12);
  max-height: 240px;
  overflow-y: auto;
  z-index: 50;
  backdrop-filter: blur(12px);
}

.mention-header {
  padding: 8px 12px;
  font-size: 11px;
  font-weight: 600;
  color: var(--color-text-muted);
  text-transform: uppercase;
  letter-spacing: 0.5px;
  border-bottom: 1px solid var(--color-border);
}

.mention-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 12px;
  cursor: pointer;
  transition: background 0.15s ease;
}

.mention-item:hover {
  background: var(--color-bg-secondary);
}

.mention-icon {
  font-size: 18px;
  flex-shrink: 0;
  width: 28px;
  height: 28px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--color-bg-tertiary);
  border-radius: 8px;
}

.mention-info {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.mention-name {
  font-size: 13px;
  font-weight: 500;
  color: var(--color-text);
}

.mention-desc {
  font-size: 11px;
  color: var(--color-text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.btn-load-older {
  align-self: center;
  margin: 8px 0 12px;
  padding: 6px 12px;
  border-radius: 999px;
  border: 1px solid var(--color-border);
  background: var(--color-bg-secondary);
  color: var(--color-text-muted);
  font-size: 12px;
}

.btn-load-older:hover {
  color: var(--color-text);
  border-color: var(--color-primary);
}

.render-window-hint {
  margin: 0 auto 10px;
  padding: 5px 10px;
  border-radius: 999px;
  font-size: 11px;
  color: var(--color-text-muted);
  background: color-mix(in srgb, var(--color-primary) 8%, transparent);
}

.long-task-panel {
  margin: 0 auto 12px;
  width: min(680px, 100%);
  border: 1px solid color-mix(in srgb, var(--color-primary) 22%, var(--color-border));
  background: color-mix(in srgb, var(--color-primary) 8%, var(--color-bg-secondary));
  border-radius: 12px;
  padding: 10px 12px;
}

.long-task-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.long-task-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--color-primary);
}

.long-task-time {
  font-size: 12px;
  color: var(--color-text-muted);
}

.long-task-desc {
  margin-top: 4px;
  font-size: 12px;
  color: var(--color-text-secondary);
}

.long-task-stats {
  margin-top: 8px;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.long-task-stats span {
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid var(--color-border);
  background: var(--color-bg);
  font-size: 11px;
  color: var(--color-text-muted);
}

.long-task-logs {
  margin-top: 8px;
  max-height: 96px;
  overflow: auto;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.long-task-log-line {
  font-size: 11px;
  color: var(--color-text-secondary);
  line-height: 1.4;
  padding-left: 8px;
  border-left: 2px solid color-mix(in srgb, var(--color-primary) 30%, transparent);
}

.chat-runtime-status {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 16px;
  border-top: 1px solid var(--color-border);
  background: color-mix(in srgb, var(--color-bg-secondary) 94%, transparent);
}

.status-breath-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  color: #f59e0b;
  background: #f59e0b;
  box-shadow: 0 0 0 0 color-mix(in srgb, #f59e0b 45%, transparent);
  animation: statusBreath 1.5s ease-in-out infinite;
}

.chat-runtime-status.phase-answering .status-breath-dot {
  color: var(--color-primary);
  background: var(--color-primary);
  box-shadow: 0 0 0 0 color-mix(in srgb, var(--color-primary) 38%, transparent);
}

.chat-runtime-status.phase-image .status-breath-dot {
  color: #a855f7;
  background: #a855f7;
  box-shadow: 0 0 0 0 color-mix(in srgb, #a855f7 42%, transparent);
}

.status-text {
  font-size: 12px;
  font-weight: 600;
  color: var(--color-text);
}

.status-elapsed {
  margin-left: auto;
  font-size: 11px;
  color: var(--color-text-muted);
}

@keyframes statusBreath {
  0% { transform: scale(1); box-shadow: 0 0 0 0 currentColor; opacity: 0.9; }
  70% { transform: scale(1.05); box-shadow: 0 0 0 8px transparent; opacity: 1; }
  100% { transform: scale(1); box-shadow: 0 0 0 0 transparent; opacity: 0.9; }
}

.tool-group-header {
  margin-bottom: 8px;
  padding: 6px 10px;
  border-radius: 8px;
  border: 1px solid var(--color-border);
  background: var(--color-bg-secondary);
  font-size: 12px;
  color: var(--color-text-muted);
}

.message-attachments {
  margin-top: 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.message-image-gallery {
  border: 1px solid var(--color-border);
  border-radius: 14px;
  padding: 12px;
  background: color-mix(in srgb, var(--color-bg-secondary) 96%, transparent);
}

.message-image-gallery-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 10px;
}

.message-image-gallery-meta {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.message-image-gallery-title {
  font-size: 13px;
  font-weight: 700;
  color: var(--color-text);
}

.message-image-gallery-summary {
  font-size: 11px;
  color: var(--color-text-muted);
}

.message-image-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 10px;
}

.message-image-card {
  margin: 0;
  border: 1px solid var(--color-border);
  border-radius: 12px;
  overflow: hidden;
  background: var(--color-bg);
  display: flex;
  flex-direction: column;
}

.message-image-card-preview {
  width: 100%;
  aspect-ratio: 1 / 1;
  object-fit: cover;
  cursor: pointer;
  display: block;
  background: color-mix(in srgb, var(--color-bg-secondary) 92%, transparent);
}

.message-image-card-caption {
  padding: 10px 10px 6px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.message-image-card-name {
  min-width: 0;
  font-size: 12px;
  font-weight: 600;
  color: var(--color-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.message-image-card-size {
  font-size: 11px;
  color: var(--color-text-muted);
  flex-shrink: 0;
}

.message-image-card-actions {
  padding: 0 10px 10px;
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.attachment-item {
  border: 1px solid var(--color-border);
  border-radius: 10px;
  padding: 8px;
  background: color-mix(in srgb, var(--color-bg-secondary) 95%, transparent);
}

.attachment-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.attachment-meta-left {
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 8px;
}

.attachment-file-icon,
.pending-upload-file-icon {
  position: relative;
  width: 42px;
  height: 42px;
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 12px;
  border: 1px solid var(--color-border);
  background: var(--color-bg);
}

.attachment-file-icon-svg {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  line-height: 0;
}

.attachment-file-icon svg,
.pending-upload-file-icon svg {
  width: 20px;
  height: 20px;
}

.attachment-file-icon-badge {
  position: absolute;
  right: 4px;
  bottom: 4px;
  max-width: 28px;
  padding: 1px 4px;
  border-radius: 999px;
  border: 1px solid currentColor;
  background: color-mix(in srgb, var(--color-bg) 92%, transparent);
  font-size: 8px;
  line-height: 1.15;
  font-weight: 700;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.attachment-tone--pdf {
  color: #ef4444;
  border-color: rgba(239, 68, 68, 0.24);
  background: rgba(239, 68, 68, 0.12);
}

.attachment-tone--document {
  color: #3b82f6;
  border-color: rgba(59, 130, 246, 0.24);
  background: rgba(59, 130, 246, 0.12);
}

.attachment-tone--spreadsheet {
  color: #22c55e;
  border-color: rgba(34, 197, 94, 0.24);
  background: rgba(34, 197, 94, 0.12);
}

.attachment-tone--slides {
  color: #f97316;
  border-color: rgba(249, 115, 22, 0.24);
  background: rgba(249, 115, 22, 0.12);
}

.attachment-tone--archive {
  color: #eab308;
  border-color: rgba(234, 179, 8, 0.24);
  background: rgba(234, 179, 8, 0.12);
}

.attachment-tone--audio {
  color: #8b5cf6;
  border-color: rgba(139, 92, 246, 0.24);
  background: rgba(139, 92, 246, 0.12);
}

.attachment-tone--video {
  color: #ec4899;
  border-color: rgba(236, 72, 153, 0.24);
  background: rgba(236, 72, 153, 0.12);
}

.attachment-tone--code {
  color: #14b8a6;
  border-color: rgba(20, 184, 166, 0.24);
  background: rgba(20, 184, 166, 0.12);
}

.attachment-tone--text {
  color: #64748b;
  border-color: rgba(100, 116, 139, 0.24);
  background: rgba(100, 116, 139, 0.12);
}

.attachment-tone--file {
  color: #6b7280;
  border-color: rgba(107, 114, 128, 0.24);
  background: rgba(107, 114, 128, 0.12);
}

.attachment-kind {
  flex-shrink: 0;
  padding: 1px 6px;
  border-radius: 999px;
  border: 1px solid var(--color-border);
  font-size: 10px;
  color: var(--color-text-muted);
  background: var(--color-bg);
}

.attachment-name {
  font-size: 12px;
  font-weight: 500;
  color: var(--color-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.attachment-size {
  font-size: 11px;
  color: var(--color-text-muted);
  flex-shrink: 0;
}

.attachment-actions {
  margin-top: 6px;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.attachment-preview {
  margin-top: 8px;
}

.attachment-image {
  width: min(320px, 100%);
  max-height: 220px;
  border-radius: 8px;
  object-fit: cover;
  border: 1px solid var(--color-border);
  display: block;
  cursor: pointer;
}

.attachment-image-loading,
.pending-upload-image--loading {
  display: flex;
  align-items: center;
  justify-content: center;
  width: min(320px, 100%);
  min-height: 96px;
  border-radius: 10px;
  border: 1px dashed var(--color-border);
  background: color-mix(in srgb, var(--color-bg) 92%, transparent);
  color: var(--color-text-muted);
  font-size: 12px;
}

.attachment-text-preview pre {
  margin: 0;
  padding: 8px;
  border-radius: 8px;
  background: var(--color-bg);
  border: 1px solid var(--color-border);
  max-height: 220px;
  overflow: auto;
  white-space: pre-wrap;
  word-break: break-word;
  font-size: 12px;
  line-height: 1.45;
}

.attachment-preview-footer {
  margin-top: 8px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.image-generation-placeholder {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.image-generation-placeholder__title {
  font-size: 14px;
  font-weight: 700;
  color: var(--color-text);
}

.image-generation-placeholder__desc {
  color: var(--color-text-secondary);
  font-size: 13px;
  line-height: 1.65;
  white-space: pre-wrap;
  word-break: break-word;
}

.attachment-error {
  font-size: 11px;
  color: var(--color-danger);
}

.composer-hint {
  margin-left: auto;
  font-size: 11px;
  color: var(--color-text-muted);
}

.upload-panel {
  margin-bottom: 8px;
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid var(--color-border);
  background: var(--color-bg-secondary);
}

.upload-panel-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.upload-panel-hint {
  margin: 8px 0 0;
  font-size: 12px;
  color: var(--color-text-muted);
}

.pending-upload-list {
  margin-top: 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.pending-upload-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px;
  border-radius: 8px;
  border: 1px solid var(--color-border);
  background: var(--color-bg);
}

.pending-upload-image {
  width: 48px;
  height: 48px;
  object-fit: cover;
  border-radius: 8px;
  border: 1px solid var(--color-border);
  flex-shrink: 0;
}

.pending-upload-image--loading {
  width: 48px;
  height: 48px;
  min-height: 48px;
  font-size: 10px;
  text-align: center;
  padding: 4px;
}

.pending-upload-meta {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.pending-upload-kind {
  font-size: 10px;
  color: var(--color-text-muted);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.pending-upload-name {
  font-size: 12px;
  color: var(--color-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pending-upload-size {
  font-size: 11px;
  color: var(--color-text-muted);
}


/* === PREMIUM_CHAT_OVERRIDE_START === */
.chat-view {
  border-radius: 18px;
  background:
    radial-gradient(circle at 100% 0%, color-mix(in srgb, var(--color-primary) 8%, transparent) 0%, transparent 28%),
    linear-gradient(180deg, color-mix(in srgb, var(--surface-base) 98%, transparent) 0%, transparent 100%);
}

.conversation-sidebar {
  background:
    linear-gradient(180deg, color-mix(in srgb, var(--surface-elevated) 96%, white 4%) 0%, color-mix(in srgb, var(--surface-base) 98%, transparent) 100%);
  border-right: 1px solid color-mix(in srgb, var(--border-soft) 90%, transparent);
}

.sidebar-header {
  padding: 14px;
  border-bottom: 1px solid color-mix(in srgb, var(--border-soft) 90%, transparent);
  background: linear-gradient(180deg, color-mix(in srgb, var(--surface-elevated) 96%, transparent) 0%, transparent 100%);
}

.btn-new-chat {
  position: relative;
  padding: 12px 14px;
  border-radius: 16px;
  border: 1px solid color-mix(in srgb, var(--color-primary) 18%, rgba(255, 255, 255, 0.2));
  background:
    linear-gradient(135deg, color-mix(in srgb, var(--color-primary) 92%, white 8%) 0%, color-mix(in srgb, var(--color-primary) 74%, #6f8bff 26%) 54%, color-mix(in srgb, var(--color-primary) 68%, #4f46e5 32%) 100%);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.26),
    0 12px 26px color-mix(in srgb, var(--color-primary) 18%, transparent);
  overflow: hidden;
}

.btn-new-chat::before {
  content: '';
  position: absolute;
  inset: 1px;
  border-radius: inherit;
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.16) 0%, rgba(255, 255, 255, 0.02) 42%, transparent 100%);
  pointer-events: none;
}

.btn-new-chat:hover {
  transform: translateY(-1px);
  box-shadow: 0 14px 28px color-mix(in srgb, var(--color-primary) 22%, transparent);
}

.conversation-list {
  padding: 10px;
}

.conversation-item {
  margin-bottom: 4px;
  border: 1px solid transparent;
  border-radius: 12px;
}

.conversation-item:hover {
  border-color: color-mix(in srgb, var(--color-primary) 10%, var(--border-soft));
  background: color-mix(in srgb, var(--color-primary) 5%, var(--surface-elevated));
}

.conversation-item.active {
  border-color: color-mix(in srgb, var(--color-primary) 16%, var(--border-soft));
  background: linear-gradient(180deg, color-mix(in srgb, var(--color-primary) 9%, var(--surface-elevated)) 0%, color-mix(in srgb, var(--surface-elevated) 96%, transparent) 100%);
  box-shadow: var(--shadow-sm);
}

.conversation-item.active .conv-title {
  color: color-mix(in srgb, var(--color-primary) 86%, var(--color-text) 14%);
  font-weight: 600;
}

.btn-delete-conv,
.btn-edit-conv {
  border-radius: 8px;
}

.message-area {
  position: relative;
  background:
    linear-gradient(180deg, color-mix(in srgb, var(--surface-base) 98%, transparent) 0%, color-mix(in srgb, var(--color-bg) 96%, transparent) 100%);
}

.message-area::before {
  content: '';
  position: absolute;
  top: -80px;
  right: -48px;
  width: 260px;
  height: 260px;
  border-radius: 50%;
  background: radial-gradient(circle, color-mix(in srgb, var(--color-primary) 12%, transparent) 0%, transparent 68%);
  pointer-events: none;
  opacity: 0.95;
}

.welcome-screen {
  gap: 14px;
  padding: 28px 18px;
}

.welcome-icon {
  border-radius: 24px;
  border: 1px solid color-mix(in srgb, var(--color-primary) 10%, var(--border-soft));
  background: linear-gradient(180deg, color-mix(in srgb, var(--surface-elevated) 98%, white 2%) 0%, color-mix(in srgb, var(--color-primary) 5%, var(--surface-base)) 100%);
  box-shadow: 0 14px 28px color-mix(in srgb, var(--color-primary) 14%, transparent);
}

.welcome-title {
  opacity: 1;
}

.quick-action-card,
.in-chat-action-card {
  border-radius: 14px;
  border: 1px solid color-mix(in srgb, var(--color-primary) 8%, var(--border-soft));
  background: color-mix(in srgb, var(--surface-elevated) 96%, transparent);
  box-shadow: var(--shadow-sm);
}

.quick-action-card:hover,
.in-chat-action-card:hover {
  border-color: color-mix(in srgb, var(--color-primary) 16%, var(--border-soft));
  background: color-mix(in srgb, var(--color-primary) 6%, var(--surface-elevated));
  box-shadow: 0 12px 24px rgba(var(--color-shadow-rgb), 0.06);
}

.messages-container {
  padding: 18px 22px 16px;
  gap: 18px;
}

.message-wrapper {
  gap: 10px;
  max-width: min(78%, 900px);
}

.message-avatar {
  width: 34px;
  height: 34px;
  border-radius: 12px;
  border: 1px solid color-mix(in srgb, var(--color-primary) 8%, var(--border-soft));
  box-shadow: var(--shadow-sm);
}

.message-wrapper.user .message-avatar {
  background: linear-gradient(180deg, color-mix(in srgb, var(--color-primary) 96%, white 4%) 0%, color-mix(in srgb, var(--color-primary) 82%, black 18%) 100%);
}

.message-wrapper.assistant .message-avatar {
  background: linear-gradient(180deg, color-mix(in srgb, var(--surface-elevated) 98%, white 2%) 0%, color-mix(in srgb, var(--color-primary) 4%, var(--surface-base)) 100%);
}

.message-bubble {
  padding: 13px 16px;
  border-radius: 18px;
  border: 1px solid transparent;
  line-height: 1.65;
  box-shadow: 0 12px 28px rgba(var(--color-shadow-rgb), 0.06);
  backdrop-filter: blur(14px);
}

.message-wrapper.user .message-bubble {
  background: linear-gradient(
    135deg,
    color-mix(in srgb, var(--color-primary) 12%, white 88%) 0%,
    color-mix(in srgb, var(--color-primary) 20%, white 80%) 100%
  );
  color: color-mix(in srgb, var(--color-text) 96%, black 4%);
  border-color: color-mix(in srgb, var(--color-primary) 14%, var(--border-soft));
  border-bottom-right-radius: 10px;
  box-shadow: 0 12px 26px color-mix(in srgb, var(--color-primary) 12%, transparent);
}

.message-wrapper.assistant .message-bubble {
  background: linear-gradient(180deg, color-mix(in srgb, var(--surface-elevated) 98%, white 2%) 0%, color-mix(in srgb, var(--surface-base) 100%, transparent) 100%);
  color: var(--color-text);
  border-color: color-mix(in srgb, var(--color-primary) 8%, var(--border-soft));
  border-bottom-left-radius: 10px;
}

[data-theme='dark'] .message-wrapper.user .message-bubble {
  background: linear-gradient(
    135deg,
    color-mix(in srgb, var(--color-primary) 24%, #17241e) 0%,
    color-mix(in srgb, var(--color-primary) 18%, #101815) 100%
  );
  color: #edf7f1;
  border-color: color-mix(in srgb, var(--color-primary) 18%, var(--border-soft));
}

[data-theme='dark'] .message-wrapper.assistant .message-bubble {
  background: linear-gradient(180deg, color-mix(in srgb, var(--surface-elevated) 96%, white 4%) 0%, color-mix(in srgb, var(--surface-base) 96%, transparent) 100%);
}

.message-content {
  color: inherit;
}

.message-content :deep(code) {
  padding: 2px 6px;
  border-radius: 6px;
  border: 1px solid color-mix(in srgb, var(--color-primary) 10%, var(--border-soft));
  background: color-mix(in srgb, var(--color-primary) 7%, var(--surface-elevated));
  color: inherit;
}

.message-wrapper.user .message-content :deep(code) {
  background: rgba(255, 255, 255, 0.48);
  border-color: rgba(255, 255, 255, 0.32);
}

.message-content :deep(.code-block) {
  border-radius: 14px;
  border-color: color-mix(in srgb, var(--color-primary) 10%, var(--border-soft));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08);
}

.message-content :deep(.code-header) {
  background: linear-gradient(180deg, rgba(20, 27, 34, 0.98) 0%, rgba(28, 37, 47, 0.94) 100%);
}

.message-content :deep(.code-block pre) {
  background: #192129;
}

[data-theme='dark'] .message-content :deep(.code-block pre) {
  background: #12181e;
}

.message-content :deep(blockquote) {
  padding: 8px 12px;
  border-left: 3px solid color-mix(in srgb, var(--color-primary) 48%, transparent);
  background: color-mix(in srgb, var(--color-primary) 5%, var(--surface-elevated));
  border-radius: 0 10px 10px 0;
}

.message-wrapper.user .message-content :deep(blockquote) {
  background: rgba(255, 255, 255, 0.34);
}

.message-content :deep(th) {
  background: color-mix(in srgb, var(--color-primary) 6%, var(--surface-elevated));
}

.message-content :deep(img) {
  border-radius: 14px;
  box-shadow: var(--shadow-sm);
}

.message-time {
  margin-top: 6px;
  color: var(--color-text-muted);
  opacity: 0.78;
  font-weight: 500;
}

.message-actions {
  gap: 6px;
}

.btn-msg-action {
  padding: 4px 10px;
  border-radius: 10px;
  background: color-mix(in srgb, var(--surface-elevated) 94%, transparent);
  color: var(--color-text-secondary);
  border: 1px solid var(--border-soft);
}

.btn-msg-action:hover {
  background: color-mix(in srgb, var(--color-primary) 6%, var(--surface-elevated));
  color: var(--color-text);
  border-color: color-mix(in srgb, var(--color-primary) 14%, var(--border-soft));
}

.message-wrapper.user .btn-msg-action {
  background: color-mix(in srgb, var(--color-primary) 8%, white 92%);
}

.btn-scroll-bottom {
  background: color-mix(in srgb, var(--surface-elevated) 96%, transparent);
  border-color: var(--border-soft);
  box-shadow: var(--shadow);
}

.btn-scroll-bottom:hover {
  background: linear-gradient(180deg, color-mix(in srgb, var(--color-primary) 96%, white 4%) 0%, color-mix(in srgb, var(--color-primary) 82%, black 18%) 100%);
  border-color: color-mix(in srgb, var(--color-primary) 18%, var(--border-soft));
}

.input-area {
  padding: 12px 16px 14px;
  border-top: 1px solid color-mix(in srgb, var(--border-soft) 90%, transparent);
  background: linear-gradient(180deg, color-mix(in srgb, var(--surface-elevated) 94%, transparent) 0%, color-mix(in srgb, var(--surface-base) 98%, transparent) 100%);
  backdrop-filter: blur(16px);
}

.scene-select,
.model-select {
  --ui-select-radius: 12px;
  --ui-select-border: var(--border-soft);
  --ui-select-bg: color-mix(in srgb, var(--surface-elevated) 96%, transparent);
  --ui-select-bg-hover: color-mix(in srgb, var(--surface-elevated) 90%, rgba(255, 255, 255, 0.1) 10%);
  --ui-select-bg-active: color-mix(in srgb, var(--surface-elevated) 88%, rgba(255, 255, 255, 0.12) 12%);
  --ui-select-menu-border: var(--border-soft);
}

.input-wrapper {
  align-items: stretch;
  min-height: 142px;
  padding: 12px 14px 12px 16px;
  border: 1px solid var(--control-border) !important;
  border-radius: 28px;
  background: linear-gradient(180deg, color-mix(in srgb, var(--surface-card-strong) 98%, rgba(255, 255, 255, 0.18) 2%) 0%, color-mix(in srgb, var(--surface-card-muted) 94%, transparent) 100%) !important;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.44), 0 14px 30px rgba(var(--color-shadow-rgb), 0.06) !important;
  overflow: hidden;
  isolation: isolate;
}

.input-wrapper:focus-within {
  transform: none !important;
  border-color: var(--control-border-active) !important;
  background: linear-gradient(180deg, color-mix(in srgb, var(--surface-card-strong) 99%, rgba(255, 255, 255, 0.16) 1%) 0%, color-mix(in srgb, var(--color-primary) 5%, var(--surface-card-muted)) 100%) !important;
  box-shadow: var(--control-ring-primary), inset 0 1px 0 rgba(255, 255, 255, 0.5), 0 18px 34px rgba(var(--color-shadow-rgb), 0.08) !important;
}

.btn-send {
  border-radius: 14px;
  background: linear-gradient(180deg, color-mix(in srgb, var(--color-primary) 96%, white 4%) 0%, color-mix(in srgb, var(--color-primary) 82%, black 18%) 100%);
  box-shadow: 0 10px 24px color-mix(in srgb, var(--color-primary) 18%, transparent);
}

.btn-stop {
  border-radius: 14px;
  box-shadow: 0 10px 22px color-mix(in srgb, var(--color-danger) 16%, transparent);
}

.upload-panel {
  border-radius: 16px;
  border: 1px solid var(--border-soft);
  background: color-mix(in srgb, var(--surface-elevated) 96%, transparent);
  box-shadow: var(--shadow-sm);
}

.pending-upload-item,
.attachment-item {
  border-radius: 14px;
  border-color: var(--border-soft);
  background: color-mix(in srgb, var(--surface-elevated) 96%, transparent);
}

.message-wrapper.user .attachment-item {
  border-color: color-mix(in srgb, var(--color-primary) 14%, rgba(255, 255, 255, 0.18));
  background: color-mix(in srgb, var(--color-primary) 8%, white 92%);
}

.attachment-file-icon,
.pending-upload-file-icon {
  border-radius: 14px;
  border-color: color-mix(in srgb, currentColor 12%, var(--border-soft));
  background: linear-gradient(180deg, color-mix(in srgb, var(--surface-elevated) 96%, transparent) 0%, color-mix(in srgb, var(--color-primary) 3%, var(--surface-base)) 100%);
}

.attachment-kind {
  border-color: var(--border-soft);
  background: color-mix(in srgb, var(--surface-elevated) 96%, transparent);
}

.attachment-image,
.pending-upload-image {
  border-radius: 14px;
}


.chat-view .messages-container {
  position: relative;
  padding: 22px 24px 18px;
  gap: 20px;
}

.chat-view .messages-container::before {
  content: '';
  position: absolute;
  inset: 0 0 auto 0;
  height: 180px;
  pointer-events: none;
  background: radial-gradient(circle at top center, color-mix(in srgb, var(--color-primary) 5%, transparent) 0%, transparent 70%);
  opacity: 0.9;
}

.chat-view .message-wrapper {
  gap: 12px;
  max-width: min(82%, 920px);
}

.chat-view .message-bubble {
  padding: 16px 18px;
  border-radius: 22px;
  border: 1px solid var(--border-float);
  background: linear-gradient(180deg, color-mix(in srgb, var(--surface-card-strong) 84%, rgba(255, 255, 255, 0.16) 16%) 0%, color-mix(in srgb, var(--surface-card-muted) 72%, transparent) 100%);
  color: var(--color-text);
  box-shadow: var(--shadow-card-soft);
  backdrop-filter: blur(18px) saturate(112%);
}

.chat-view .message-wrapper.assistant .message-bubble {
  border-bottom-left-radius: 10px;
  background: linear-gradient(180deg, color-mix(in srgb, var(--surface-card-strong) 80%, rgba(255, 255, 255, 0.2) 20%) 0%, color-mix(in srgb, var(--surface-card-muted) 68%, transparent) 100%);
}

.chat-view .message-wrapper.assistant .message-bubble.is-image-generating {
  min-width: min(420px, 100%);
  border-color: color-mix(in srgb, #a855f7 24%, var(--border-float));
  background: linear-gradient(180deg, color-mix(in srgb, #a855f7 12%, var(--surface-card-strong)) 0%, color-mix(in srgb, #a855f7 4%, var(--surface-card-muted)) 100%);
}

.chat-view .message-wrapper.user .message-bubble {
  border-bottom-right-radius: 10px;
  border-color: color-mix(in srgb, var(--color-primary) 28%, rgba(255, 255, 255, 0.42));
  background: linear-gradient(135deg, color-mix(in srgb, var(--color-primary) 28%, rgba(255, 255, 255, 0.9) 72%) 0%, color-mix(in srgb, var(--color-primary) 20%, rgba(255, 255, 255, 0.72) 80%) 55%, color-mix(in srgb, var(--color-primary) 14%, rgba(255, 255, 255, 0.54) 86%) 100%) !important;
  color: color-mix(in srgb, var(--color-text) 88%, #122033 12%);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.5),
    0 18px 34px color-mix(in srgb, var(--color-primary) 10%, transparent) !important;
}

[data-theme='dark'] .chat-view .message-wrapper.user .message-bubble {
  background: linear-gradient(135deg, color-mix(in srgb, var(--color-primary) 30%, rgba(17, 32, 48, 0.92) 70%) 0%, color-mix(in srgb, var(--color-primary) 20%, rgba(12, 23, 36, 0.82) 80%) 55%, color-mix(in srgb, var(--color-primary) 12%, rgba(8, 16, 26, 0.72) 88%) 100%) !important;
  color: #f5fbff;
  border-color: color-mix(in srgb, var(--color-primary) 26%, rgba(255, 255, 255, 0.12));
}

[data-theme='dark'] .chat-view .message-wrapper.assistant .message-bubble {
  background: linear-gradient(180deg, color-mix(in srgb, var(--surface-card-strong) 78%, rgba(255, 255, 255, 0.08) 22%) 0%, color-mix(in srgb, var(--surface-card-muted) 72%, transparent) 100%);
}

.chat-view .message-content {
  color: inherit;
  font-size: 15px;
  line-height: 1.78;
}

.chat-view .message-content :deep(p),
.chat-view .message-content :deep(ul),
.chat-view .message-content :deep(ol),
.chat-view .message-content :deep(li),
.chat-view .message-content :deep(td),
.chat-view .message-content :deep(th),
.chat-view .message-content :deep(h1),
.chat-view .message-content :deep(h2),
.chat-view .message-content :deep(h3),
.chat-view .message-content :deep(h4) {
  color: inherit;
}

.chat-view .message-content :deep(code) {
  padding: 3px 7px;
  border-radius: 8px;
  border: 1px solid color-mix(in srgb, var(--color-primary) 12%, var(--border-float));
  background: color-mix(in srgb, var(--color-primary) 8%, var(--surface-card));
  color: inherit;
}

.chat-view .message-wrapper.user .message-content :deep(code) {
  background: rgba(255, 255, 255, 0.14);
  border-color: rgba(255, 255, 255, 0.18);
  color: #fff;
}

.chat-view .message-content :deep(.code-block) {
  border-radius: 16px;
  border: 1px solid color-mix(in srgb, var(--color-primary) 10%, var(--border-float));
  overflow: hidden;
}

.chat-view .message-content :deep(.code-header) {
  background: #0f1720;
}

.chat-view .message-content :deep(.code-block pre) {
  background: #0b1218;
}

.chat-view .message-content :deep(blockquote) {
  padding: 10px 14px;
  border-left: 3px solid color-mix(in srgb, var(--color-primary) 54%, transparent);
  background: color-mix(in srgb, var(--color-primary) 7%, var(--surface-card));
  border-radius: 0 12px 12px 0;
}

.chat-view .message-wrapper.user .message-content :deep(blockquote) {
  background: rgba(255, 255, 255, 0.12);
}

.chat-view .message-content :deep(table) {
  width: 100%;
  border-collapse: collapse;
  border-radius: 14px;
  overflow: hidden;
  background: color-mix(in srgb, var(--surface-card) 96%, transparent);
}

.chat-view .message-content :deep(th),
.chat-view .message-content :deep(td) {
  border: 1px solid var(--border-float);
}

.chat-view .message-content :deep(th) {
  background: color-mix(in srgb, var(--color-primary) 6%, var(--surface-card));
}

.chat-view .message-content :deep(a) {
  color: color-mix(in srgb, var(--color-primary) 84%, var(--color-text));
  font-weight: 600;
}

.chat-view .message-time {
  margin-top: 8px;
  color: color-mix(in srgb, var(--color-text-secondary) 84%, transparent);
  opacity: 1;
  font-weight: 600;
}

.chat-view .message-actions {
  gap: 8px;
}

.chat-view .btn-msg-action {
  min-height: 30px;
  padding: 0 10px;
  border-radius: 10px;
  border: 1px solid var(--border-float);
  background: color-mix(in srgb, var(--surface-card) 96%, transparent);
  color: var(--color-text-secondary);
}

.chat-view .btn-msg-action:hover {
  color: var(--color-text);
  border-color: color-mix(in srgb, var(--color-primary) 16%, var(--border-float));
  background: color-mix(in srgb, var(--color-primary) 8%, var(--surface-card));
}

.chat-view .chat-scene-bar,
.chat-view .composer-quick-actions,
.chat-view .model-selector {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-bottom: 0;
}

.chat-view .model-select {
  flex: 0 0 180px;
  min-width: 180px;
}


.chat-view .upload-panel {
  margin-top: 0;
}

.chat-view .auto-operate-toggle {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 38px;
  padding: 0 11px 0 12px;
  border-radius: 13px;
  border: 1px solid var(--border-float);
  background: color-mix(in srgb, var(--surface-card) 96%, transparent);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.16), 0 4px 12px rgba(var(--color-shadow-rgb), 0.04);
  transition: border-color var(--transition-smooth), background var(--transition-smooth), box-shadow var(--transition-smooth);
}

.chat-view .auto-operate-toggle:hover {
  border-color: color-mix(in srgb, var(--color-primary) 14%, var(--border-float));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.18), 0 6px 14px rgba(var(--color-shadow-rgb), 0.06);
}

.chat-view .auto-operate-toggle.is-active {
  border-color: color-mix(in srgb, var(--color-primary) 20%, var(--border-float));
  background: color-mix(in srgb, var(--color-primary) 7%, var(--surface-card));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.2), 0 8px 16px rgba(var(--color-shadow-rgb), 0.07);
}

[data-theme='dark'] .chat-view .auto-operate-toggle {
  background: color-mix(in srgb, var(--surface-card-muted) 95%, transparent);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.04), 0 6px 14px rgba(0, 0, 0, 0.14);
}

[data-theme='dark'] .chat-view .auto-operate-toggle.is-active {
  background: color-mix(in srgb, var(--color-primary) 11%, var(--surface-card-muted));
}

.chat-view .auto-operate-toggle .ui-switch {
  --ui-switch-width: 36px;
  --ui-switch-height: 22px;
  --ui-switch-thumb-size: 16px;
  --ui-switch-border: color-mix(in srgb, var(--control-border) 90%, transparent);
  --ui-switch-on-border: color-mix(in srgb, var(--color-primary) 28%, transparent);
  --ui-switch-on-color: color-mix(in srgb, var(--color-primary) 86%, #0a84ff 14%);
  --ui-switch-off-color: color-mix(in srgb, var(--surface-card-muted) 92%, var(--color-border) 8%);
  --ui-switch-core-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.24), 0 2px 6px rgba(var(--color-shadow-rgb), 0.08);
  --ui-switch-thumb-shadow: 0 2px 6px rgba(var(--color-shadow-rgb), 0.16);
}

.chat-view .toggle-label-sm {
  color: var(--color-text-secondary);
  font-weight: 600;
  font-size: 11px;
  letter-spacing: 0;
}

/* === PREMIUM_CHAT_OVERRIDE_END === */


/* === ELEMENT_CHAT_COMPOSER_START === */
.chat-view .message-area {
  min-height: 0;
}

.chat-view .messages-container {
  min-height: 0;
  padding: 14px 18px 4px;
  gap: 12px;
}

.chat-view .messages-stack {
  margin-top: auto;
  display: flex;
  flex-direction: column;
  gap: 16px;
  width: 100%;
  min-height: min-content;
}

.chat-view .input-area {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 8px 10px 10px;
}

.chat-view .composer-control-panel {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 20px;
  border: 1px solid var(--border-float);
  background: linear-gradient(180deg, color-mix(in srgb, var(--surface-card-strong) 98%, rgba(255, 255, 255, 0.16) 2%) 0%, color-mix(in srgb, var(--surface-card-muted) 95%, transparent) 100%);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.3), var(--shadow-card-soft);
}

.chat-view .composer-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 10px;
}

.chat-view .composer-toolbar__group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.chat-view .composer-toolbar__group--primary {
  flex: 1 1 360px;
  align-items: center;
}

.chat-view .composer-toolbar__group--hint {
  margin-left: auto;
}

.chat-view .chat-scene-select {
  flex: 0 0 auto;
  min-width: 168px;
}

.chat-view .chat-scene-select.is-role {
  min-width: 172px;
}

.chat-view .chat-scene-select.is-mode {
  min-width: 164px;
}

.chat-view .btn-toolbar-action {
  min-height: 36px;
  padding: 0 12px;
  border-radius: 13px;
  font-weight: 640;
}

.chat-view .btn-toolbar-action.is-accent {
  border-color: color-mix(in srgb, var(--color-primary) 24%, var(--control-border));
  background: color-mix(in srgb, var(--color-primary) 10%, var(--surface-card));
  color: color-mix(in srgb, var(--color-primary) 88%, var(--color-text));
}

.chat-view .composer-state-strip {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.chat-view .scene-pill {
  min-height: 24px;
  padding: 0 9px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 700;
}

.chat-view .scene-pill.is-neutral {
  border-color: color-mix(in srgb, var(--control-border) 90%, transparent);
  background: color-mix(in srgb, var(--surface-card) 96%, transparent);
  color: var(--color-text-secondary);
}

.chat-view .scene-pill.accent {
  border-color: color-mix(in srgb, var(--color-primary) 24%, var(--control-border));
  background: color-mix(in srgb, var(--color-primary) 10%, var(--surface-card));
  color: color-mix(in srgb, var(--color-primary) 84%, var(--color-text));
}

.chat-view .composer-hint {
  display: inline-flex;
  align-items: center;
  min-height: 26px;
  padding: 0 8px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--control-border) 88%, transparent);
  background: color-mix(in srgb, var(--surface-card) 96%, transparent);
  color: var(--color-text-muted);
  font-size: 10px;
  font-weight: 600;
  white-space: nowrap;
}

.chat-view .composer-hint--secondary {
  margin-left: auto;
}

.chat-view .model-selector {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-bottom: 0;
}

.chat-view .model-select {
  flex: 0 0 180px;
  min-width: 180px;
}


.chat-view .upload-panel {
  margin-top: 0;
}

.chat-view .auto-operate-toggle {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 38px;
  padding: 0 11px 0 12px;
  border-radius: 13px;
  border: 1px solid var(--border-float);
  background: color-mix(in srgb, var(--surface-card) 96%, transparent);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.16), 0 4px 12px rgba(var(--color-shadow-rgb), 0.04);
  transition: border-color var(--transition-smooth), background var(--transition-smooth), box-shadow var(--transition-smooth);
}

.chat-view .auto-operate-toggle:hover {
  border-color: color-mix(in srgb, var(--color-primary) 14%, var(--border-float));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.18), 0 6px 14px rgba(var(--color-shadow-rgb), 0.06);
}

.chat-view .auto-operate-toggle.is-active {
  border-color: color-mix(in srgb, var(--color-primary) 20%, var(--border-float));
  background: color-mix(in srgb, var(--color-primary) 7%, var(--surface-card));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.2), 0 8px 16px rgba(var(--color-shadow-rgb), 0.07);
}

[data-theme='dark'] .chat-view .auto-operate-toggle {
  background: color-mix(in srgb, var(--surface-card-muted) 95%, transparent);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.04), 0 6px 14px rgba(0, 0, 0, 0.14);
}

[data-theme='dark'] .chat-view .auto-operate-toggle.is-active {
  background: color-mix(in srgb, var(--color-primary) 11%, var(--surface-card-muted));
}

.chat-view .auto-operate-toggle .ui-switch {
  --ui-switch-width: 36px;
  --ui-switch-height: 22px;
  --ui-switch-thumb-size: 16px;
  --ui-switch-border: color-mix(in srgb, var(--control-border) 90%, transparent);
  --ui-switch-on-border: color-mix(in srgb, var(--color-primary) 28%, transparent);
  --ui-switch-on-color: color-mix(in srgb, var(--color-primary) 86%, #0a84ff 14%);
  --ui-switch-off-color: color-mix(in srgb, var(--surface-card-muted) 92%, var(--color-border) 8%);
  --ui-switch-core-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.24), 0 2px 6px rgba(var(--color-shadow-rgb), 0.08);
  --ui-switch-thumb-shadow: 0 2px 6px rgba(var(--color-shadow-rgb), 0.16);
}

.chat-view .toggle-label-sm {
  color: var(--color-text-secondary);
  font-weight: 600;
  font-size: 11px;
  letter-spacing: 0;
}

.chat-view .chat-composer-shell {
  align-items: stretch;
  min-height: 92px;
  padding: 12px 14px 10px;
  border-radius: 24px;
  background: linear-gradient(180deg, color-mix(in srgb, var(--surface-card-strong) 99%, rgba(255, 255, 255, 0.14) 1%) 0%, color-mix(in srgb, var(--surface-card-muted) 94%, transparent) 100%) !important;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.4), 0 10px 22px rgba(var(--color-shadow-rgb), 0.06) !important;
}

.chat-view .chat-composer-shell::before {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: radial-gradient(circle at top right, color-mix(in srgb, var(--color-primary) 10%, transparent) 0%, transparent 42%);
  pointer-events: none;
}

.chat-view .composer-shell__content {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
  min-width: 0;
}

.chat-view .chat-mention-input {
  width: 100%;
}

.chat-view .chat-mention-input :deep(.el-textarea),
.chat-view .chat-mention-input :deep(.el-textarea__inner) {
  width: 100%;
}

.chat-view .chat-mention-input :deep(.el-textarea__inner) {
  min-height: 60px !important;
  max-height: 156px;
  padding: 0;
  border: none !important;
  background: transparent !important;
  box-shadow: none !important;
  color: var(--color-text);
  font-size: 14px;
  line-height: 1.6;
  resize: none;
}

.chat-view .chat-mention-input :deep(.el-textarea__inner::placeholder) {
  color: var(--color-text-muted);
}

.chat-view .chat-mention-input :deep(.el-textarea__inner:hover),
.chat-view .chat-mention-input :deep(.el-textarea__inner:focus) {
  border: none !important;
  box-shadow: none !important;
}

.chat-view .chat-mention-input :deep(.el-input__count) {
  display: none;
}

.chat-view .composer-footer-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding-top: 6px;
  border-top: 1px solid color-mix(in srgb, var(--control-border) 88%, transparent);
}

.chat-view .composer-footer-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.chat-view .composer-chip {
  display: inline-flex;
  align-items: center;
  min-height: 22px;
  padding: 0 8px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--control-border) 86%, transparent);
  background: color-mix(in srgb, var(--surface-card) 96%, rgba(255, 255, 255, 0.12) 4%);
  color: var(--color-text-secondary);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: -0.01em;
}

.chat-view .composer-chip.is-accent {
  border-color: color-mix(in srgb, var(--color-primary) 24%, var(--control-border));
  background: color-mix(in srgb, var(--color-primary) 10%, var(--surface-card));
  color: color-mix(in srgb, var(--color-primary) 84%, var(--color-text));
}

.chat-view .composer-footer-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}

.chat-view :deep(.composer-circle-btn.el-button) {
  width: 42px;
  height: 42px;
  padding: 0;
  border: none;
  border-radius: 14px !important;
  color: #fff;
  background: linear-gradient(180deg, color-mix(in srgb, var(--color-primary) 96%, white 4%) 0%, color-mix(in srgb, var(--color-primary) 82%, black 18%) 100%);
  box-shadow: 0 10px 18px color-mix(in srgb, var(--color-primary) 16%, transparent);
  transition: transform var(--transition-smooth), box-shadow var(--transition-smooth), filter var(--transition-smooth);
}

.chat-view :deep(.composer-circle-btn.el-button:hover:not(.is-disabled)) {
  transform: translateY(-1px) scale(1.02);
  box-shadow: 0 12px 22px color-mix(in srgb, var(--color-primary) 20%, transparent);
}

.chat-view :deep(.composer-circle-btn.el-button:active:not(.is-disabled)) {
  transform: scale(0.97);
}

.chat-view :deep(.composer-circle-btn.el-button.is-disabled) {
  opacity: 0.42;
  box-shadow: none;
}

.chat-view :deep(.composer-circle-btn.is-stop.el-button) {
  background: linear-gradient(180deg, color-mix(in srgb, var(--color-danger) 92%, white 8%) 0%, color-mix(in srgb, var(--color-danger) 78%, black 22%) 100%);
  box-shadow: 0 12px 24px color-mix(in srgb, var(--color-danger) 20%, transparent);
}

:deep(.chat-mention-popper) {
  min-width: 360px;
  max-width: 460px;
}

:deep(.chat-mention-popper .el-mention-dropdown__header),
:deep(.chat-mention-popper .el-mention-dropdown__footer) {
  padding: 12px 14px;
  color: var(--color-text-secondary);
}

:deep(.chat-mention-popper .el-mention-dropdown__item) {
  display: flex;
  align-items: stretch;
  height: auto;
  min-height: 68px;
  padding: 12px 14px;
  line-height: 1.35;
  white-space: normal;
  overflow: visible;
  color: var(--color-text);
}

:deep(.chat-mention-popper .el-mention-dropdown__item.is-hovering) {
  background: color-mix(in srgb, var(--color-primary) 10%, var(--surface-card));
}

:deep(.chat-mention-popper .mention-option) {
  display: grid;
  grid-template-columns: 36px minmax(0, 1fr);
  align-items: start;
  gap: 12px;
  width: 100%;
  min-width: 0;
}

:deep(.chat-mention-popper .mention-option__icon) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  margin-top: 1px;
  border-radius: 12px;
  background: color-mix(in srgb, var(--color-primary) 10%, var(--surface-card));
  color: color-mix(in srgb, var(--color-primary) 82%, var(--color-text));
  flex-shrink: 0;
}

:deep(.chat-mention-popper .mention-option__body) {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 4px;
  width: 100%;
  min-width: 0;
  padding-top: 1px;
  opacity: 1 !important;
}

:deep(.chat-mention-popper .mention-option__name) {
  display: block;
  font-size: 13px;
  line-height: 1.35;
  font-weight: 700;
  color: var(--color-text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  opacity: 1 !important;
  -webkit-text-fill-color: currentColor !important;
}

:deep(.chat-mention-popper .mention-option__desc) {
  display: -webkit-box;
  font-size: 12px;
  line-height: 1.5;
  color: var(--color-text-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: normal;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  opacity: 1 !important;
  -webkit-text-fill-color: currentColor !important;
}

:deep(.chat-mention-popper .mention-panel-head),
:deep(.chat-mention-popper .mention-panel-foot) {
  font-size: 12px;
  font-weight: 600;
}

@media (max-width: 1200px) {
  .chat-view .composer-toolbar__group--hint,
  .chat-view .composer-hint--secondary {
    margin-left: 0;
  }
}

@media (max-width: 900px) {
   .chat-view .input-area {
    padding: 8px;
  }

   .chat-view .composer-control-panel {
    padding: 9px 10px;
    border-radius: 18px;
  }

  .chat-view .composer-toolbar__group--primary,
  .chat-view .model-selector {
    flex-basis: 100%;
  }

  .chat-view .chat-scene-select,
  .chat-view .model-select {
    flex: 1 1 100%;
    min-width: 0;
  }

   .chat-view .chat-composer-shell {
    min-height: 88px;
    padding: 10px 12px 8px;
  }

  :deep(.chat-mention-popper) {
    min-width: 300px;
    max-width: min(92vw, 380px);
  }
}
/* === ELEMENT_CHAT_COMPOSER_END === */


/* === WELCOME_STAGE_REDESIGN_START === */
.chat-view .welcome-screen {
  flex: 1;
  display: flex;
  align-items: stretch;
  justify-content: flex-start;
  padding: clamp(18px, 2.6vw, 30px);
  overflow: auto;
  text-align: left;
  container-type: inline-size;
}

.chat-view .welcome-stage {
  width: min(100%, 1160px);
  min-height: 100%;
  margin: 0 auto;
  display: grid;
  gap: clamp(16px, 1.8vw, 22px);
  align-content: start;
}

.chat-view .welcome-hero-panel {
  display: grid;
  grid-template-columns: minmax(0, 1.16fr) minmax(300px, 0.84fr);
  gap: clamp(16px, 1.8vw, 22px);
}

.chat-view .welcome-hero-copy,
.chat-view .welcome-action-panel,
.chat-view .welcome-showcase-card {
  position: relative;
  overflow: hidden;
  border-radius: 32px;
  border: 1px solid color-mix(in srgb, var(--color-primary) 10%, var(--border-float));
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--surface-card-strong) 99%, rgba(255, 255, 255, 0.04) 1%) 0%,
    color-mix(in srgb, var(--surface-card-muted) 97%, transparent) 100%
  );
  box-shadow: 0 16px 34px rgba(var(--color-shadow-rgb), 0.06);
  isolation: isolate;
}

.chat-view .welcome-hero-copy::before,
.chat-view .welcome-action-panel::before,
.chat-view .welcome-showcase-card::before {
  display: none;
}

.chat-view .welcome-hero-copy {
  padding: clamp(24px, 3vw, 40px);
}

.chat-view .welcome-brand-lockup {
  display: flex;
  align-items: center;
  gap: clamp(16px, 2vw, 22px);
}

.chat-view .welcome-icon--hero {
  width: clamp(78px, 7vw, 96px);
  height: clamp(78px, 7vw, 96px);
  padding: 10px;
  border-radius: 28px;
  background: linear-gradient(180deg, color-mix(in srgb, white 94%, var(--surface-card) 6%) 0%, color-mix(in srgb, var(--surface-card) 90%, rgba(255, 255, 255, 0.1) 10%) 100%);
  border: 1px solid color-mix(in srgb, var(--control-border) 82%, transparent);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.56), 0 18px 30px rgba(var(--color-shadow-rgb), 0.08);
}

.chat-view .welcome-icon--hero .welcome-logo-img,
.chat-view .welcome-showcase__logo-wrap .welcome-logo-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  border-radius: 20px;
  filter: saturate(0.92) contrast(1.03);
}

.chat-view .welcome-brand-text {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.chat-view .welcome-overline {
  display: inline-flex;
  align-items: center;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: var(--color-text-muted);
}

.chat-view .welcome-title {
  font-size: clamp(34px, 5vw, 56px);
  font-weight: 780;
  line-height: 0.96;
  letter-spacing: -0.05em;
  color: color-mix(in srgb, var(--color-text) 96%, black 4%);
}

.chat-view .welcome-text {
  max-width: 24ch;
  font-size: clamp(16px, 1.8vw, 20px);
  font-weight: 560;
  line-height: 1.55;
  color: var(--color-text-secondary);
}

.chat-view .welcome-subtext {
  margin-top: 24px;
  max-width: 62ch;
  font-size: 14px;
  line-height: 1.75;
  color: color-mix(in srgb, var(--color-text-secondary) 94%, transparent);
}

.chat-view .welcome-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 18px;
}

.chat-view .welcome-tag,
.chat-view .welcome-mini-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 32px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--control-border) 88%, transparent);
  background: color-mix(in srgb, var(--surface-card) 96%, transparent);
  color: var(--color-text-secondary);
  font-size: 12px;
  font-weight: 650;
}

.chat-view .welcome-showcase {
  display: grid;
  grid-template-rows: minmax(0, 1fr) auto;
  gap: 14px;
  min-width: 0;
}

.chat-view .welcome-showcase-card {
  padding: 20px 22px;
}

.chat-view .welcome-showcase-card--primary {
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  gap: 14px;
  min-height: 280px;
}

.chat-view .welcome-showcase-card--secondary {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 10px;
}

.chat-view .welcome-showcase__eyebrow,
.chat-view .welcome-section-kicker {
  display: inline-flex;
  align-items: center;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--color-text-muted);
}

.chat-view .welcome-showcase__logo-wrap {
  width: 84px;
  height: 84px;
  padding: 8px;
  border-radius: 24px;
  background: linear-gradient(180deg, color-mix(in srgb, white 96%, var(--surface-card) 4%) 0%, color-mix(in srgb, var(--surface-card) 92%, rgba(255, 255, 255, 0.1) 8%) 100%);
  border: 1px solid color-mix(in srgb, var(--control-border) 84%, transparent);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.52), 0 14px 22px rgba(var(--color-shadow-rgb), 0.08);
}

.chat-view .welcome-showcase__headline {
  font-size: clamp(22px, 2.2vw, 28px);
  line-height: 1.18;
  letter-spacing: -0.04em;
  color: var(--color-text);
}

.chat-view .welcome-showcase__desc {
  max-width: 28ch;
  font-size: 13px;
  line-height: 1.7;
  color: var(--color-text-secondary);
}

.chat-view .welcome-action-panel {
  padding: clamp(20px, 2.4vw, 28px);
}

.chat-view .welcome-section-head {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(260px, 420px);
  align-items: end;
  gap: 16px;
  margin-bottom: 20px;
}

.chat-view .welcome-section-copy {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.chat-view .welcome-section-title {
  font-size: clamp(24px, 2.6vw, 32px);
  line-height: 1.08;
  letter-spacing: -0.045em;
  color: var(--color-text);
}

.chat-view .welcome-section-note {
  font-size: 13px;
  line-height: 1.7;
  color: var(--color-text-secondary);
}

.chat-view .quick-actions {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 186px), 1fr));
  gap: clamp(12px, 1.4vw, 18px);
  width: 100%;
  max-width: none;
  margin-top: 0;
}

.chat-view .quick-action-card {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 18px;
  min-height: clamp(174px, 23vw, 214px);
  padding: clamp(18px, 2vw, 22px);
  border-radius: 26px;
  border: 1px solid color-mix(in srgb, var(--border-float) 92%, transparent);
  background: linear-gradient(180deg, color-mix(in srgb, var(--surface-card-strong) 99%, rgba(255, 255, 255, 0.14) 1%) 0%, color-mix(in srgb, var(--surface-card-muted) 95%, transparent) 100%);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.38), 0 10px 24px rgba(var(--color-shadow-rgb), 0.05);
  cursor: pointer;
  overflow: hidden;
  transition: transform var(--transition-smooth), box-shadow var(--transition-smooth), border-color var(--transition-smooth), background var(--transition-smooth);
}

.chat-view .quick-action-card::after {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.12) 0%, transparent 32%);
  pointer-events: none;
}

.chat-view .quick-action-card:hover {
  transform: translateY(-4px);
  border-color: color-mix(in srgb, var(--icon-accent, var(--color-primary)) 20%, var(--border-float));
  box-shadow: 0 20px 36px rgba(var(--color-shadow-rgb), 0.08);
}

.chat-view .quick-action-card:active {
  transform: translateY(-1px) scale(0.985);
}

.chat-view .quick-action-topline {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.chat-view .quick-action-index {
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.22em;
  text-transform: uppercase;
  color: var(--color-text-muted);
}

.chat-view .quick-action-icon-wrap {
  width: 46px;
  height: 46px;
  border-radius: 16px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid color-mix(in srgb, var(--icon-accent, var(--color-primary)) 18%, var(--border-float));
  background: color-mix(in srgb, var(--icon-accent, var(--color-primary)) 10%, white 90%);
  color: var(--icon-accent, var(--color-primary));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.46);
  transition: transform var(--transition-smooth), background var(--transition-smooth), color var(--transition-smooth), border-color var(--transition-smooth);
}

.chat-view .quick-action-card:hover .quick-action-icon-wrap {
  transform: translateY(-1px);
  background: color-mix(in srgb, var(--icon-accent, var(--color-primary)) 14%, white 86%);
}

.chat-view .quick-action-text {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}

.chat-view .quick-action-title {
  font-size: clamp(20px, 2vw, 24px);
  font-weight: 720;
  line-height: 1.08;
  letter-spacing: -0.04em;
  color: var(--color-text);
}

.chat-view .quick-action-subtitle {
  font-size: 13px;
  line-height: 1.68;
  color: var(--color-text-secondary);
}

.chat-view .quick-action-cta {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 28px;
  color: var(--color-text-secondary);
  font-size: 12px;
  font-weight: 700;
}

.chat-view .quick-action-cta::after {
  content: '↗';
  font-size: 12px;
}

.chat-view .quick-action-card:hover .quick-action-cta {
  color: var(--color-text);
}

.chat-view .quick-action-icon-wrap.is-report { --icon-accent: #5c6f90; }
.chat-view .quick-action-icon-wrap.is-translate { --icon-accent: #5f7b74; }
.chat-view .quick-action-icon-wrap.is-code { --icon-accent: #5e6488; }
.chat-view .quick-action-icon-wrap.is-chart { --icon-accent: #6b7e5b; }
.chat-view .quick-action-icon-wrap.is-mail { --icon-accent: #8a6953; }
.chat-view .quick-action-icon-wrap.is-agent { --icon-accent: #715a7f; }
.chat-view .quick-action-icon-wrap.is-workflow { --icon-accent: #557a7a; }

@container (max-width: 1040px) {
  .chat-view .welcome-hero-panel,
  .chat-view .welcome-section-head {
    grid-template-columns: 1fr;
  }

  .chat-view .welcome-section-note {
    max-width: none;
  }
}

@container (max-width: 760px) {
  .chat-view .welcome-brand-lockup {
    flex-direction: column;
    align-items: flex-start;
  }

  .chat-view .welcome-showcase-card--primary {
    min-height: 240px;
  }

  .chat-view .quick-actions {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@container (max-width: 560px) {
  .chat-view .welcome-screen {
    padding: 14px;
  }

  .chat-view .welcome-hero-copy,
  .chat-view .welcome-action-panel,
  .chat-view .welcome-showcase-card,
  .chat-view .quick-action-card {
    border-radius: 24px;
  }

  .chat-view .quick-actions {
    grid-template-columns: 1fr;
  }
}
/* === WELCOME_STAGE_REDESIGN_END === */

/* === WELCOME_STAGE_INTRO_REDO_START === */
.chat-view .welcome-stage {
  width: min(100%, 1180px);
  gap: clamp(18px, 2vw, 24px);
}

.chat-view .welcome-hero-panel {
  grid-template-columns: minmax(0, 1.06fr) minmax(320px, 0.94fr);
  gap: clamp(18px, 2vw, 24px);
}

.chat-view .welcome-hero-copy,
.chat-view .welcome-action-panel,
.chat-view .welcome-showcase-card {
  border-radius: 32px;
}

.chat-view .welcome-hero-copy {
  display: grid;
  gap: 20px;
  padding: clamp(26px, 3vw, 38px);
}

.chat-view .welcome-brand-lockup {
  gap: 18px;
}

.chat-view .welcome-icon--hero {
  width: clamp(68px, 5vw, 82px);
  height: clamp(68px, 5vw, 82px);
  padding: 0;
  border-radius: 24px;
  border: 1px solid color-mix(in srgb, var(--color-primary) 12%, var(--border-float));
  background: linear-gradient(180deg, color-mix(in srgb, var(--color-primary) 9%, white 91%) 0%, color-mix(in srgb, var(--surface-card-strong) 98%, transparent) 100%);
  box-shadow: 0 12px 24px rgba(var(--color-shadow-rgb), 0.07);
}

.chat-view .welcome-icon--hero .welcome-logo-img {
  object-fit: contain;
  border-radius: 0;
  filter: none;
}

.chat-view .welcome-brand-text {
  gap: 10px;
}

.chat-view .welcome-overline,
.chat-view .welcome-showcase__eyebrow,
.chat-view .welcome-section-kicker {
  min-height: 28px;
  padding: 0 12px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--color-primary) 9%, transparent);
  color: color-mix(in srgb, var(--color-primary) 72%, var(--color-text));
  letter-spacing: 0.12em;
}

.chat-view .welcome-title {
  margin: 0;
  font-size: clamp(36px, 4.4vw, 50px);
  font-weight: 780;
  line-height: 0.98;
  letter-spacing: -0.06em;
  color: var(--color-text);
}

.chat-view .welcome-text {
  margin: 0;
  max-width: 21ch;
  font-size: clamp(22px, 2.5vw, 30px);
  font-weight: 700;
  line-height: 1.18;
  letter-spacing: -0.04em;
  color: var(--color-text);
}

.chat-view .welcome-subtext {
  margin: 0;
  max-width: 68ch;
  font-size: 14px;
  line-height: 1.85;
  color: var(--color-text-secondary);
}

.chat-view .welcome-tags {
  margin-top: 0;
}

.chat-view .welcome-tag {
  min-height: 34px;
  padding: 0 14px;
  border-radius: 999px;
  border: none;
  background: color-mix(in srgb, var(--color-primary) 8%, var(--surface-card));
  color: var(--color-text-secondary);
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.03em;
}

.chat-view .welcome-summary {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

.chat-view .welcome-summary-item {
  display: grid;
  gap: 12px;
  padding: 16px;
  border-radius: 22px;
  border: none;
  background: color-mix(in srgb, var(--surface-card) 98%, rgba(255, 255, 255, 0.08) 2%);
  box-shadow: 0 8px 18px rgba(var(--color-shadow-rgb), 0.035);
}

.chat-view .welcome-summary-index {
  color: var(--color-text-muted);
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.24em;
}

.chat-view .welcome-summary-copy {
  display: grid;
  gap: 8px;
}

.chat-view .welcome-summary-copy strong {
  color: var(--color-text);
  font-size: 15px;
  line-height: 1.35;
}

.chat-view .welcome-summary-copy span {
  color: var(--color-text-secondary);
  font-size: 13px;
  line-height: 1.7;
}

.chat-view .welcome-showcase {
  gap: clamp(16px, 1.8vw, 22px);
}

.chat-view .welcome-showcase-card {
  display: grid;
  gap: 18px;
  padding: clamp(24px, 2.4vw, 30px);
}

.chat-view .welcome-showcase-card--primary {
  min-height: 320px;
  justify-content: start;
}

.chat-view .welcome-showcase-card--secondary {
  align-content: start;
}

.chat-view .welcome-showcase__headline {
  font-size: clamp(24px, 2.7vw, 32px);
  line-height: 1.15;
  letter-spacing: -0.04em;
  color: var(--color-text);
}

.chat-view .welcome-showcase__desc {
  margin: 0;
  font-size: 14px;
  line-height: 1.78;
  color: var(--color-text-secondary);
}

.chat-view .welcome-feature-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.chat-view .welcome-feature-card {
  display: grid;
  gap: 8px;
  min-height: 120px;
  padding: 16px;
  border-radius: 22px;
  border: none;
  background: color-mix(in srgb, var(--surface-card) 98%, rgba(255, 255, 255, 0.06) 2%);
  box-shadow: 0 8px 18px rgba(var(--color-shadow-rgb), 0.03);
}

.chat-view .welcome-feature-title {
  color: var(--color-text);
  font-size: 15px;
  line-height: 1.35;
}

.chat-view .welcome-feature-desc {
  margin: 0;
  color: var(--color-text-secondary);
  font-size: 13px;
  line-height: 1.72;
}

.chat-view .welcome-flow {
  display: grid;
  gap: 12px;
}

.chat-view .welcome-flow-item {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 14px;
  align-items: start;
  padding: 14px 0;
}

.chat-view .welcome-flow-item + .welcome-flow-item {
  border-top: 1px solid color-mix(in srgb, var(--border-float) 52%, transparent);
}

.chat-view .welcome-flow-step {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  border-radius: 14px;
  border: none;
  background: color-mix(in srgb, var(--color-primary) 8%, var(--surface-card));
  color: var(--color-primary);
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 0.08em;
}

.chat-view .welcome-flow-copy {
  display: grid;
  gap: 6px;
}

.chat-view .welcome-flow-copy strong {
  color: var(--color-text);
  font-size: 15px;
  line-height: 1.36;
}

.chat-view .welcome-flow-copy p {
  margin: 0;
  color: var(--color-text-secondary);
  font-size: 13px;
  line-height: 1.72;
}

.chat-view .welcome-action-panel {
  display: grid;
  gap: 22px;
}

.chat-view .welcome-section-head {
  grid-template-columns: minmax(0, 1fr) minmax(280px, 0.76fr);
  margin-bottom: 0;
}

.chat-view .welcome-section-copy {
  display: grid;
  gap: 10px;
}

.chat-view .welcome-section-note {
  max-width: 46ch;
  line-height: 1.8;
}

.chat-view .welcome-shortcuts {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
}

.chat-view .welcome-shortcut-card,
.chat-view .quick-action-card {
  appearance: none;
  width: 100%;
  font: inherit;
  text-align: left;
}

.chat-view .welcome-shortcut-card {
  display: grid;
  gap: 10px;
  min-height: 148px;
  padding: 18px 18px 20px;
  border-radius: 24px;
  border: none;
  background: linear-gradient(180deg, color-mix(in srgb, var(--surface-card-strong) 99%, rgba(255, 255, 255, 0.14) 1%) 0%, color-mix(in srgb, var(--surface-card-muted) 95%, transparent) 100%);
  box-shadow: 0 10px 24px rgba(var(--color-shadow-rgb), 0.05);
  cursor: pointer;
  transition: transform var(--transition-smooth), box-shadow var(--transition-smooth), border-color var(--transition-smooth);
}

.chat-view .welcome-shortcut-card:hover {
  transform: translateY(-3px);
  box-shadow: 0 18px 34px rgba(var(--color-shadow-rgb), 0.08);
}

.chat-view .welcome-shortcut-card:active {
  transform: translateY(-1px) scale(0.99);
}

.chat-view .welcome-shortcut-card:focus-visible,
.chat-view .quick-action-card:focus-visible {
  outline: none;
  box-shadow: var(--focus-ring), 0 18px 34px rgba(var(--color-shadow-rgb), 0.08);
}

.chat-view .welcome-shortcut-kicker {
  display: inline-flex;
  align-items: center;
  width: fit-content;
  min-height: 28px;
  padding: 0 12px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--color-primary) 9%, transparent);
  color: color-mix(in srgb, var(--color-primary) 72%, var(--color-text));
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.chat-view .welcome-shortcut-title {
  color: var(--color-text);
  font-size: 18px;
  line-height: 1.24;
  letter-spacing: -0.03em;
}

.chat-view .welcome-shortcut-desc {
  color: var(--color-text-secondary);
  font-size: 13px;
  line-height: 1.72;
}

.chat-view .welcome-shortcut-cta {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: auto;
  color: var(--color-text);
  font-size: 12px;
  font-weight: 700;
}

.chat-view .welcome-shortcut-cta::after {
  content: '↗';
  font-size: 12px;
}

.chat-view .quick-actions {
  grid-template-columns: repeat(4, minmax(0, 1fr));
  align-items: stretch;
}

.chat-view .quick-action-card {
  grid-template-rows: auto 1fr auto;
  align-content: stretch;
  gap: 16px;
  min-height: 154px;
}

.chat-view .quick-action-text {
  gap: 8px;
}

.chat-view .quick-action-title {
  font-size: clamp(18px, 1.8vw, 22px);
  line-height: 1.14;
}

.chat-view .quick-action-cta {
  margin-top: auto;
}

.chat-view .quick-action-cta::after {
  content: '↗';
}

.chat-view .quick-action-cta::after {
  content: '↗';
}

.chat-view .welcome-shortcut-cta::after,
.chat-view .quick-action-cta::after {
  content: '\2197';
  font-size: 12px;
}

@container (max-width: 1120px) {
  .chat-view .welcome-hero-panel,
  .chat-view .welcome-section-head {
    grid-template-columns: 1fr;
  }

  .chat-view .welcome-section-note {
    max-width: none;
  }

  .chat-view .welcome-shortcuts,
  .chat-view .quick-actions {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@container (max-width: 860px) {
  .chat-view .welcome-summary,
  .chat-view .welcome-feature-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@container (max-width: 620px) {
  .chat-view .welcome-brand-lockup {
    flex-direction: column;
    align-items: flex-start;
  }

  .chat-view .welcome-hero-copy,
  .chat-view .welcome-action-panel,
  .chat-view .welcome-showcase-card,
  .chat-view .welcome-shortcut-card,
  .chat-view .quick-action-card {
    border-radius: 24px;
  }

  .chat-view .welcome-summary,
  .chat-view .welcome-feature-grid,
  .chat-view .welcome-shortcuts,
  .chat-view .quick-actions {
    grid-template-columns: 1fr;
  }

  .chat-view .welcome-text {
    max-width: none;
  }
}
/* === WELCOME_STAGE_INTRO_REDO_END === */

/* === WELCOME_STAGE_SIMPLE_FINAL_START === */
.chat-view .welcome-screen {
  align-items: center;
  justify-content: center;
  padding: clamp(20px, 3vw, 36px);
}

.chat-view .welcome-stage--simple {
  width: min(100%, 920px);
  min-height: auto;
  gap: 16px;
  align-content: center;
  animation: welcomeStageFadeIn 0.62s cubic-bezier(0.2, 0.8, 0.2, 1) both;
}

.chat-view .welcome-hero-simple,
.chat-view .welcome-quick-panel {
  position: relative;
  overflow: hidden;
  border-radius: 28px;
  border: 1px solid color-mix(in srgb, var(--color-primary) 9%, var(--border-float));
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--surface-card-strong) 99%, rgba(255, 255, 255, 0.04) 1%) 0%,
    color-mix(in srgb, var(--surface-card-muted) 97%, transparent) 100%
  );
  box-shadow: 0 18px 36px rgba(var(--color-shadow-rgb), 0.06);
}

.chat-view .welcome-hero-simple {
  display: grid;
  gap: 16px;
  padding: clamp(24px, 3vw, 34px);
  animation: welcomeSectionRise 0.66s cubic-bezier(0.2, 0.8, 0.2, 1) 0.06s both;
}

.chat-view .welcome-stage--simple .welcome-brand-lockup {
  gap: 16px;
}

.chat-view .welcome-stage--simple .welcome-icon--hero {
  width: clamp(64px, 5vw, 76px);
  height: clamp(64px, 5vw, 76px);
  padding: 8px;
  border-radius: 22px;
  border: none;
  background: linear-gradient(180deg, color-mix(in srgb, var(--color-primary) 10%, white 90%) 0%, color-mix(in srgb, var(--surface-card-strong) 98%, transparent) 100%);
  box-shadow: 0 12px 24px rgba(var(--color-shadow-rgb), 0.08);
}

.chat-view .welcome-stage--simple .welcome-icon--hero .welcome-logo-img {
  object-fit: contain;
  border-radius: 16px;
}

.chat-view .welcome-stage--simple .welcome-brand-text {
  gap: 10px;
}

.chat-view .welcome-stage--simple .welcome-overline {
  width: fit-content;
  min-height: 30px;
  padding: 0 12px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--color-primary) 8%, transparent);
  color: color-mix(in srgb, var(--color-primary) 74%, var(--color-text));
  letter-spacing: 0.12em;
}

.chat-view .welcome-stage--simple .welcome-title {
  margin: 0;
  font-size: clamp(34px, 4.6vw, 48px);
  line-height: 0.96;
}

.chat-view .welcome-text--simple {
  margin: 0;
  max-width: 20ch;
  font-size: clamp(22px, 2.7vw, 30px);
  font-weight: 720;
  line-height: 1.16;
  letter-spacing: -0.04em;
  color: var(--color-text);
}

.chat-view .welcome-subtext--simple {
  margin: 0;
  max-width: 64ch;
  font-size: 14px;
  line-height: 1.8;
  color: var(--color-text-secondary);
}

.chat-view .welcome-tags--simple {
  margin-top: 2px;
  gap: 8px;
}

.chat-view .welcome-stage--simple .welcome-tag {
  min-height: 30px;
  padding: 0 12px;
  border-radius: 999px;
  border: none;
  background: color-mix(in srgb, var(--color-primary) 7%, var(--surface-card));
  box-shadow: none;
}

.chat-view .welcome-quick-panel {
  display: grid;
  gap: 14px;
  padding: clamp(20px, 2.6vw, 28px);
  animation: welcomeSectionRise 0.66s cubic-bezier(0.2, 0.8, 0.2, 1) 0.16s both;
}

.chat-view .welcome-quick-panel__head {
  display: grid;
  gap: 8px;
}

.chat-view .welcome-quick-panel__hint {
  margin: 0;
  font-size: 13px;
  line-height: 1.7;
  color: var(--color-text-secondary);
}

.chat-view .welcome-quick-actions {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

.chat-view .welcome-quick-card {
  appearance: none;
  display: grid;
  gap: 8px;
  width: 100%;
  min-height: 104px;
  padding: 16px 18px;
  border: none;
  border-radius: 20px;
  background: color-mix(in srgb, var(--surface-card) 98%, rgba(255, 255, 255, 0.06) 2%);
  color: inherit;
  text-align: left;
  box-shadow: 0 10px 22px rgba(var(--color-shadow-rgb), 0.04);
  transition:
    transform 0.2s ease,
    background 0.2s ease,
    box-shadow 0.2s ease;
  animation: welcomeCardRise 0.54s cubic-bezier(0.2, 0.8, 0.2, 1) both;
}

.chat-view .welcome-quick-card:nth-child(1) { animation-delay: 0.22s; }
.chat-view .welcome-quick-card:nth-child(2) { animation-delay: 0.28s; }
.chat-view .welcome-quick-card:nth-child(3) { animation-delay: 0.34s; }
.chat-view .welcome-quick-card:nth-child(4) { animation-delay: 0.4s; }
.chat-view .welcome-quick-card:nth-child(5) { animation-delay: 0.46s; }
.chat-view .welcome-quick-card:nth-child(6) { animation-delay: 0.52s; }

.chat-view .welcome-quick-card:hover {
  transform: translateY(-3px);
  background: color-mix(in srgb, var(--color-primary) 8%, var(--surface-card));
  box-shadow: 0 18px 32px rgba(var(--color-shadow-rgb), 0.08);
}

.chat-view .welcome-quick-card:active {
  transform: translateY(-1px) scale(0.99);
}

.chat-view .welcome-quick-card__title {
  font-size: 17px;
  font-weight: 700;
  line-height: 1.2;
  color: var(--color-text);
}

.chat-view .welcome-quick-card__desc {
  font-size: 13px;
  line-height: 1.65;
  color: var(--color-text-secondary);
}

@keyframes welcomeStageFadeIn {
  from {
    opacity: 0;
    transform: translateY(18px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes welcomeSectionRise {
  from {
    opacity: 0;
    transform: translateY(22px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes welcomeCardRise {
  from {
    opacity: 0;
    transform: translateY(18px) scale(0.985);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

@container (max-width: 900px) {
  .chat-view .welcome-quick-actions {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@container (max-width: 620px) {
  .chat-view .welcome-stage--simple {
    width: 100%;
  }

  .chat-view .welcome-stage--simple .welcome-brand-lockup {
    flex-direction: column;
    align-items: flex-start;
  }

  .chat-view .welcome-hero-simple,
  .chat-view .welcome-quick-panel,
  .chat-view .welcome-quick-card {
    border-radius: 22px;
  }

  .chat-view .welcome-quick-actions {
    grid-template-columns: 1fr;
  }

  .chat-view .welcome-text--simple,
  .chat-view .welcome-subtext--simple {
    max-width: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .chat-view .welcome-stage--simple,
  .chat-view .welcome-hero-simple,
  .chat-view .welcome-quick-panel,
  .chat-view .welcome-quick-card {
    animation: none !important;
    transition: none !important;
  }
}
/* === WELCOME_STAGE_SIMPLE_FINAL_END === */

/* === WELCOME_STAGE_MINIMAL_FINAL_START === */
.chat-view .welcome-screen {
  align-items: center;
  justify-content: center;
}

.chat-view .welcome-stage--minimal {
  width: min(100%, 760px);
  min-height: auto;
  animation: welcomeMinimalFade 0.42s ease-out both;
}

.chat-view .welcome-hero-minimal {
  display: grid;
  gap: 16px;
  padding: clamp(24px, 3vw, 34px);
  border-radius: 26px;
  border: none;
  background: color-mix(in srgb, var(--surface-card) 98%, rgba(255, 255, 255, 0.04) 2%);
  box-shadow: 0 18px 36px rgba(var(--color-shadow-rgb), 0.06);
  isolation: isolate;
}

.chat-view .welcome-hero-minimal::before {
  content: '';
  position: absolute;
  inset: -24% auto auto 58%;
  width: 220px;
  height: 220px;
  border-radius: 50%;
  background: radial-gradient(circle, color-mix(in srgb, var(--color-primary) 14%, transparent) 0%, transparent 68%);
  opacity: 0.7;
  filter: blur(4px);
  pointer-events: none;
  animation: welcomeOrbFloat 7.2s ease-in-out infinite;
}

.chat-view .welcome-stage--minimal .welcome-brand-lockup {
  gap: 14px;
}

.chat-view .welcome-stage--minimal .welcome-icon--hero {
  width: 64px;
  height: 64px;
  padding: 8px;
  border-radius: 20px;
  border: none;
  background: color-mix(in srgb, var(--color-primary) 8%, var(--surface-card));
  box-shadow: 0 10px 20px rgba(var(--color-shadow-rgb), 0.06);
}

.chat-view .welcome-stage--minimal .welcome-icon--hero .welcome-logo-img {
  object-fit: contain;
  border-radius: 14px;
}

.chat-view .welcome-stage--minimal .welcome-brand-text {
  gap: 8px;
}

.chat-view .welcome-stage--minimal .welcome-overline {
  width: fit-content;
  min-height: 28px;
  padding: 0 10px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--color-primary) 7%, transparent);
  color: color-mix(in srgb, var(--color-primary) 74%, var(--color-text));
  font-size: 11px;
  letter-spacing: 0.1em;
}

.chat-view .welcome-stage--minimal .welcome-title {
  margin: 0;
  font-size: clamp(34px, 5vw, 46px);
  line-height: 1;
  color: var(--color-text);
}

.chat-view .welcome-typed-line {
  position: relative;
  display: inline-flex;
  min-height: 1em;
  align-items: center;
}

.chat-view .welcome-typed-line.is-typing::after {
  content: '';
  width: 2px;
  height: 0.92em;
  margin-left: 4px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--color-primary) 74%, transparent);
  animation: welcomeCaretBlink 0.9s step-end infinite;
}

.chat-view .welcome-type-line {
  margin: 0;
  font-size: clamp(20px, 2.8vw, 28px);
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: -0.03em;
  color: var(--color-text);
}

.chat-view .welcome-typed-line--headline {
  min-height: 1.2em;
}

.chat-view .welcome-subtext--minimal {
  margin: 0;
  font-size: 14px;
  line-height: 1.75;
  color: var(--color-text-secondary);
  opacity: 0;
  transform: translateY(8px);
}

.chat-view .welcome-subtext--minimal.is-visible {
  animation: welcomeFadeUp 0.42s ease-out forwards;
}

.chat-view .welcome-inline-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  opacity: 0;
  transform: translateY(8px);
}

.chat-view .welcome-inline-actions.is-visible {
  animation: welcomeFadeUp 0.42s ease-out forwards;
}

.chat-view .welcome-inline-action {
  appearance: none;
  min-height: 34px;
  padding: 0 14px;
  border: none;
  border-radius: 999px;
  background: color-mix(in srgb, var(--color-primary) 8%, var(--surface-card));
  color: var(--color-text-secondary);
  font-size: 13px;
  font-weight: 600;
  box-shadow: 0 8px 18px rgba(var(--color-shadow-rgb), 0.04);
  transition: transform 0.18s ease, background 0.18s ease, color 0.18s ease;
  opacity: 0;
  transform: translateY(10px) scale(0.98);
}

.chat-view .welcome-inline-actions.is-visible .welcome-inline-action {
  animation: welcomeActionIn 0.46s cubic-bezier(0.2, 0.8, 0.2, 1) forwards;
  animation-delay: calc(var(--welcome-index, 0) * 70ms);
}

.chat-view .welcome-inline-action:hover {
  transform: translateY(-1px);
  background: color-mix(in srgb, var(--color-primary) 12%, var(--surface-card));
  color: var(--color-text);
}

.chat-view .welcome-inline-action:active {
  transform: translateY(0);
}

@keyframes welcomeMinimalFade {
  from {
    opacity: 0;
    transform: translateY(12px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes welcomeCaretBlink {
  0%, 49% {
    opacity: 1;
  }
  50%, 100% {
    opacity: 0;
  }
}

@keyframes welcomeFadeUp {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes welcomeActionIn {
  from {
    opacity: 0;
    transform: translateY(10px) scale(0.98);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

@keyframes welcomeOrbFloat {
  0%, 100% {
    transform: translate3d(0, 0, 0) scale(1);
  }
  50% {
    transform: translate3d(10px, 12px, 0) scale(1.06);
  }
}

@container (max-width: 620px) {
  .chat-view .welcome-stage--minimal {
    width: 100%;
  }

  .chat-view .welcome-hero-minimal {
    border-radius: 22px;
    padding: 22px 20px;
  }

  .chat-view .welcome-stage--minimal .welcome-brand-lockup {
    flex-direction: column;
    align-items: flex-start;
  }

  .chat-view .welcome-stage--minimal .welcome-title,
  .chat-view .welcome-type-line {
    font-size: 18px;
  }

  .chat-view .welcome-subtext--minimal,
  .chat-view .welcome-inline-actions {
    opacity: 1;
    transform: none;
    animation: none;
  }

  .chat-view .welcome-inline-action {
    opacity: 1;
    transform: none;
    animation: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .chat-view .welcome-stage--minimal,
  .chat-view .welcome-subtext--minimal,
  .chat-view .welcome-inline-actions,
  .chat-view .welcome-inline-action,
  .chat-view .welcome-hero-minimal::before {
    animation: none !important;
  }

  .chat-view .welcome-subtext--minimal,
  .chat-view .welcome-inline-actions {
    opacity: 1;
    transform: none;
  }

  .chat-view .welcome-inline-action {
    opacity: 1;
    transform: none;
  }

  .chat-view .welcome-typed-line.is-typing::after {
    animation: none !important;
  }
}
/* === WELCOME_STAGE_MINIMAL_FINAL_END === */


.chat-view .model-select {
  display: inline-flex;
  flex: 0 0 188px;
  width: 188px;
  min-width: 188px;
  max-width: 188px;
  padding: 0 !important;
  border: none !important;
  background: transparent !important;
  background-image: none !important;
  box-shadow: none !important;
}

.chat-view .image-mode-toggle {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  min-height: 36px;
  padding: 0 12px;
  border-radius: 13px;
  border: 1px solid color-mix(in srgb, var(--color-primary) 14%, var(--color-border));
  background: color-mix(in srgb, var(--surface-card, var(--color-bg-secondary)) 96%, transparent);
  color: var(--color-text-secondary);
  cursor: pointer;
  user-select: none;
}

.chat-view .image-mode-toggle.is-active {
  border-color: color-mix(in srgb, var(--color-primary) 24%, var(--color-border));
  background: color-mix(in srgb, var(--color-primary) 10%, var(--surface-card, var(--color-bg-secondary)));
}

.chat-view .image-mode-toggle .ui-switch {
  --ui-switch-width: 40px;
  --ui-switch-height: 24px;
  --ui-switch-thumb-size: 18px;
  --ui-switch-core-shadow: none;
  --ui-switch-thumb-shadow: 0 2px 6px rgba(var(--color-shadow-rgb), 0.14);
}

.chat-view .image-mode-toggle .toggle-label-sm {
  color: inherit;
  font-weight: 640;
}

.chat-view .btn-scroll-bottom {
  transition: none;
}

.chat-view .btn-scroll-bottom:hover {
  background: color-mix(in srgb, var(--surface-elevated) 96%, transparent);
  border-color: var(--border-soft);
  color: var(--color-text-muted);
  /* transform: translateX(-50%); */
  box-shadow: var(--shadow);
}

/* === QQ_CHAT_REFINEMENT_START === */
.chat-view .message-area {
  --chat-bubble-cutout: color-mix(in srgb, var(--color-bg-secondary) 92%, #eef2f8 8%);
  background:
    linear-gradient(180deg, color-mix(in srgb, var(--color-bg) 90%, #eef2f8 10%) 0%, color-mix(in srgb, var(--color-bg-secondary) 94%, #edf1f7 6%) 100%);
}

.chat-view .message-area::before {
  display: none;
}

.chat-view .messages-container {
  position: relative;
  z-index: 1;
  padding: 18px 28px 8px;
  gap: 14px;
}

.chat-view .messages-container::before {
  display: none;
}

.chat-view .messages-stack {
  width: min(100%, 980px);
  margin: 0 auto;
  gap: 14px;
}

.chat-view .conversation-list {
  padding: 10px 10px 14px;
}

.chat-view .conversation-item {
  position: relative;
  isolation: isolate;
  margin-bottom: 6px;
  padding: 12px 14px 12px 16px;
  border: none;
  border-radius: 16px;
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.62) 0%, rgba(247, 250, 255, 0.84) 100%);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.68),
    0 6px 18px rgba(148, 163, 184, 0.06);
  overflow: hidden;
  animation: chatConversationReveal 0.42s cubic-bezier(0.2, 0.8, 0.2, 1) both;
  animation-delay: calc(var(--conv-index, 0) * 34ms);
  transition:
    transform 0.22s ease,
    background 0.22s ease,
    box-shadow 0.22s ease;
}

.chat-view .conversation-item::before {
  content: '';
  position: absolute;
  inset: 1px;
  z-index: -1;
  border-radius: 15px;
  background:
    radial-gradient(circle at 12% 50%, color-mix(in srgb, var(--color-primary) 16%, rgba(255, 255, 255, 0.94)) 0%, rgba(255, 255, 255, 0) 30%),
    linear-gradient(
      135deg,
      color-mix(in srgb, var(--color-primary) 11%, rgba(255, 255, 255, 0.96)) 0%,
      rgba(255, 255, 255, 0.76) 34%,
      color-mix(in srgb, var(--color-primary) 5%, rgba(244, 248, 255, 0.9)) 100%
    );
  opacity: 0;
  transform: scale(0.985);
  transition:
    opacity 0.22s ease,
    transform 0.22s ease;
}

.chat-view .conversation-item::after {
  content: '';
  position: absolute;
  left: 14px;
  right: 18px;
  top: 1px;
  height: 48%;
  border-radius: 16px 16px 12px 12px;
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.52) 0%, rgba(255, 255, 255, 0) 100%);
  opacity: 0;
  transform: translateY(-8px);
  pointer-events: none;
  transition:
    opacity 0.24s ease,
    transform 0.24s ease;
}

.chat-view .conversation-item:hover {
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.82) 0%, rgba(239, 246, 255, 0.94) 100%);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.78),
    0 12px 24px rgba(148, 163, 184, 0.12);
  transform: translateY(-1px);
}

.chat-view .conversation-item:hover::before {
  opacity: 0.52;
  transform: scale(1);
}

.chat-view .conversation-item.active {
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--color-primary) 9%, rgba(255, 255, 255, 0.98)) 0%,
    color-mix(in srgb, var(--color-primary) 5%, rgba(245, 249, 255, 0.98)) 100%
  );
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.92),
    inset 0 0 0 1px color-mix(in srgb, var(--color-primary) 8%, rgba(255, 255, 255, 0.88)),
    0 14px 28px color-mix(in srgb, var(--color-primary) 9%, transparent),
    0 0 0 1px rgba(255, 255, 255, 0.36);
  transform: translateY(-1px);
}

.chat-view .conversation-item.active::before {
  opacity: 0.96;
  transform: scale(1);
}

.chat-view .conversation-item.active::after {
  opacity: 1;
  transform: translateY(0);
}

.chat-view .conv-title {
  margin-right: 10px;
}

.chat-view .conversation-item.active .conv-title {
  color: color-mix(in srgb, var(--color-primary) 88%, #1d2939);
}

.chat-view .conv-meta {
  gap: 6px;
}

.chat-view .conv-time {
  color: color-mix(in srgb, var(--color-text-muted) 84%, transparent);
}

.chat-view .btn-edit-conv,
.chat-view .btn-delete-conv {
  width: 26px;
  height: 26px;
  border: none;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.72);
  box-shadow: 0 6px 14px rgba(148, 163, 184, 0.12);
  opacity: 0;
  transform: translateY(4px) scale(0.96);
  transition:
    opacity 0.18s ease,
    transform 0.18s ease,
    background 0.18s ease,
    color 0.18s ease;
}

.chat-view .conversation-item:hover .btn-edit-conv,
.chat-view .conversation-item:hover .btn-delete-conv,
.chat-view .conversation-item.active .btn-edit-conv,
.chat-view .conversation-item.active .btn-delete-conv {
  opacity: 1;
  transform: translateY(0) scale(1);
}

.chat-view .message-wrapper {
  width: 100%;
  max-width: none;
  align-items: flex-end;
  gap: 12px;
  animation: chatMessageReveal 0.46s cubic-bezier(0.2, 0.8, 0.2, 1) both;
  animation-delay: calc(var(--message-index, 0) * 32ms);
  transform-origin: left bottom;
}

.chat-view .tool-message-wrapper {
  width: min(100%, 980px);
  max-width: none;
  margin: 0 auto;
  padding-left: 52px;
  animation: chatMessageReveal 0.46s cubic-bezier(0.2, 0.8, 0.2, 1) both;
  animation-delay: calc(var(--message-index, 0) * 32ms);
  transform-origin: left bottom;
}

.chat-view .message-wrapper.user {
  transform-origin: right bottom;
}

.chat-view .message-main {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  max-width: min(72%, 760px);
}

.chat-view .message-wrapper.user .message-main {
  align-items: flex-end;
}

.chat-view .message-wrapper.assistant .message-main {
  align-items: flex-start;
}

.chat-view .message-avatar {
  width: 40px;
  height: 40px;
  border-radius: 14px;
  border: 1px solid color-mix(in srgb, var(--color-primary) 10%, var(--border-soft));
  box-shadow: 0 8px 18px rgba(var(--color-shadow-rgb), 0.08);
}

.chat-view .avatar-logo {
  border-radius: 12px;
}

.chat-view .message-wrapper.assistant .message-avatar {
  background: linear-gradient(180deg, #ffffff 0%, color-mix(in srgb, var(--surface-elevated) 96%, #f7faff 4%) 100%);
}

.chat-view .message-wrapper.user .message-avatar {
  background: linear-gradient(180deg, color-mix(in srgb, var(--color-primary) 94%, #ffffff 6%) 0%, color-mix(in srgb, var(--color-primary) 78%, #0f1f33 22%) 100%);
}

.chat-view .message-bubble {
  position: relative;
  padding: 13px 15px;
  border-radius: 20px;
  border: 1px solid #dbe4f0;
  background: linear-gradient(180deg, #ffffff 0%, #f8fbff 100%);
  color: #1f2937;
  box-shadow: 0 8px 20px rgba(15, 23, 42, 0.05);
  backdrop-filter: none;
}

.chat-view .message-bubble::before,
.chat-view .message-bubble::after {
  display: none;
}

.chat-view .message-wrapper.assistant .message-bubble {
  border-radius: 20px 20px 20px 8px;
}

.chat-view .message-wrapper.user .message-bubble {
  border-color: color-mix(in srgb, var(--color-primary) 26%, #c7dafb);
  border-radius: 20px 20px 8px 20px;
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--color-primary) 84%, #8ec7ff 16%) 0%,
    color-mix(in srgb, var(--color-primary-hover) 82%, #2f66f1 18%) 100%
  ) !important;
  color: #ffffff;
  box-shadow: 0 12px 24px color-mix(in srgb, var(--color-primary) 24%, transparent) !important;
}

.chat-view .message-wrapper.assistant .message-bubble.streaming::before,
.chat-view .message-wrapper.assistant .message-bubble.streaming::after,
.chat-view .message-bubble.is-image-generating::before,
.chat-view .message-bubble.is-image-generating::after {
  display: none;
}

.chat-view .message-content {
  font-size: 14px;
  line-height: 1.72;
}

.chat-view .message-wrapper.user .message-content {
  text-shadow: 0 1px 0 rgba(0, 0, 0, 0.06);
}

.chat-view .message-content :deep(.code-block) {
  border-radius: 14px;
}

.chat-view .message-content :deep(.code-block pre) {
  padding: 13px 15px;
}

.chat-view .message-content :deep(blockquote) {
  border-radius: 0 10px 10px 0;
}

.chat-view .message-bubble-footer {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 6px;
}

.chat-view .message-wrapper.user .message-bubble-footer {
  flex-direction: row-reverse;
}

.chat-view .message-time {
  margin-top: 0;
  font-size: 11px;
  font-weight: 500;
  color: color-mix(in srgb, var(--color-text-muted) 76%, transparent);
}

.chat-view .message-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 0;
  opacity: 0;
  transition: opacity 0.18s ease;
}

.chat-view .message-wrapper:hover .message-actions {
  opacity: 1;
}

.chat-view .btn-msg-action {
  min-height: 30px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--border-soft) 70%, #d7e4f6 30%);
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.98) 0%, rgba(245, 249, 255, 0.94) 100%);
  color: #38506c;
  font-size: 11px;
  font-weight: 700;
  box-shadow: 0 8px 18px rgba(15, 23, 42, 0.06);
  backdrop-filter: blur(10px);
  transition:
    transform 0.18s ease,
    border-color 0.18s ease,
    background 0.18s ease,
    color 0.18s ease,
    box-shadow 0.18s ease;
}

.chat-view .btn-msg-action:hover {
  border-color: color-mix(in srgb, var(--color-primary) 32%, #cfdced);
  background: linear-gradient(180deg, #ffffff 0%, #eef5ff 100%);
  color: color-mix(in srgb, var(--color-primary-hover) 78%, #1f2937);
  transform: translateY(-1px);
}

.chat-view .attachment-actions .btn-msg-action,
.chat-view .attachment-preview-footer .btn-msg-action {
  min-height: 32px;
}

.chat-view .message-wrapper.user .btn-msg-action {
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.98) 0%, rgba(239, 246, 255, 0.94) 100%);
  color: color-mix(in srgb, var(--color-primary-hover) 78%, #16325f);
  border-color: rgba(255, 255, 255, 0.74);
  box-shadow: 0 10px 18px rgba(19, 48, 93, 0.18);
}

.chat-view .message-wrapper.user .btn-msg-action:hover {
  background: #ffffff;
  color: color-mix(in srgb, var(--color-primary-hover) 84%, #12284b);
  border-color: rgba(255, 255, 255, 0.96);
}

.chat-view .input-area {
  position: relative;
  z-index: 1;
  width: min(100%, 980px);
  margin: 0 auto;
  padding: 10px 18px 16px;
  gap: 10px;
  border-top: none;
  background: transparent;
  backdrop-filter: none;
}

.chat-view .composer-control-panel {
  gap: 10px;
  padding: 12px 14px;
  border-radius: 18px;
  border: 1px solid color-mix(in srgb, white 65%, transparent);
  background: rgba(255, 255, 255, 0.78);
  box-shadow: 0 10px 24px rgba(15, 23, 42, 0.05);
  backdrop-filter: blur(14px);
}

.chat-view .composer-toolbar {
  gap: 10px 12px;
  justify-content: space-between;
}

.chat-view .composer-toolbar__group--primary {
  flex: 1 1 320px;
}

.chat-view .composer-toolbar__group--secondary {
  flex: 0 1 auto;
  justify-content: flex-end;
}

.chat-view .chat-scene-select {
  min-width: 148px;
}

.chat-view .btn-toolbar-action,
.chat-view .image-mode-toggle,
.chat-view .auto-operate-toggle {
  min-height: 34px;
  border-radius: 12px;
  box-shadow: none;
}

.chat-view .model-selector,
.chat-view .upload-panel {
  gap: 10px;
  padding: 12px 14px;
  border-radius: 18px;
  border: 1px solid color-mix(in srgb, white 64%, transparent);
  background: rgba(255, 255, 255, 0.82);
  box-shadow: 0 10px 22px rgba(15, 23, 42, 0.05);
  backdrop-filter: blur(14px);
}

.chat-view .upload-panel-hint {
  margin: 0;
  font-size: 12px;
}

.chat-view .pending-upload-list {
  gap: 10px;
}

.chat-view .pending-upload-item {
  border-radius: 14px;
  padding: 10px 12px;
  border: none;
  background: linear-gradient(180deg, rgba(248, 251, 255, 0.96) 0%, rgba(240, 246, 255, 0.92) 100%);
}

.chat-view .chat-composer-shell {
  min-height: 124px;
  padding: 12px 14px 12px;
  border-radius: 18px;
  border: 1px solid color-mix(in srgb, white 70%, transparent) !important;
  background: rgba(255, 255, 255, 0.9) !important;
  box-shadow: 0 16px 34px rgba(15, 23, 42, 0.08) !important;
}

.chat-view .chat-composer-shell::before {
  display: none;
}

.chat-view .composer-shell__content {
  gap: 10px;
}

.chat-view .chat-mention-input :deep(.el-textarea__inner) {
  min-height: 74px !important;
  max-height: 180px;
  font-size: 14px;
  line-height: 1.72;
}

.chat-view .composer-footer-bar {
  gap: 12px;
  padding-top: 0;
  border-top: none;
}

.chat-view .composer-footer-meta {
  flex: 1 1 auto;
  gap: 6px;
  overflow-x: auto;
  scrollbar-width: none;
}

.chat-view .composer-footer-meta::-webkit-scrollbar {
  display: none;
}

.chat-view .composer-chip {
  min-height: 20px;
  padding: 0 7px;
  border-radius: 999px;
  border: 1px solid #dbe4ef;
  background: #f5f8fc;
  color: #627287;
  font-size: 10px;
  font-weight: 600;
}

.chat-view .composer-chip.is-accent {
  border-color: color-mix(in srgb, var(--color-primary) 22%, #dbe4ef);
  background: color-mix(in srgb, var(--color-primary) 10%, #f5f8fc);
  color: color-mix(in srgb, var(--color-primary) 76%, #334155);
}

.chat-view .composer-footer-actions {
  gap: 8px;
}

.chat-view :deep(.composer-circle-btn.el-button) {
  width: 44px;
  height: 44px;
  border-radius: 14px !important;
  box-shadow: 0 10px 22px color-mix(in srgb, var(--color-primary) 16%, transparent);
}

.chat-view .long-task-panel {
  margin: 0 auto 14px;
  width: min(720px, 100%);
  border: none;
  border-radius: 18px;
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--color-primary) 11%, rgba(255, 255, 255, 0.98)) 0%,
    rgba(245, 249, 255, 0.96) 100%
  );
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.8),
    0 18px 32px color-mix(in srgb, var(--color-primary) 10%, transparent);
}

.chat-view .long-task-stats span {
  border: none;
  background: rgba(255, 255, 255, 0.78);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.7);
}

.chat-view .in-chat-actions {
  padding: 10px 0 8px 52px;
  gap: 12px;
  animation: none;
}

.chat-view .in-chat-action-card {
  min-height: 54px;
  border: none;
  border-radius: 18px;
  background: rgba(255, 255, 255, 0.78);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.78),
    0 14px 28px rgba(148, 163, 184, 0.12);
  backdrop-filter: blur(14px);
  animation: chatQuickActionReveal 0.44s cubic-bezier(0.2, 0.8, 0.2, 1) both;
  animation-delay: calc(var(--action-index, 0) * 38ms);
}

.chat-view .in-chat-action-card:hover {
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--color-primary) 11%, rgba(255, 255, 255, 0.96)) 0%,
    color-mix(in srgb, var(--color-primary) 8%, rgba(244, 248, 255, 0.98)) 100%
  );
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.82),
    0 18px 30px color-mix(in srgb, var(--color-primary) 12%, transparent);
}

.chat-view .composer-control-panel,
.chat-view .model-selector,
.chat-view .upload-panel,
.chat-view .chat-composer-shell {
  will-change: transform, opacity;
}

.composer-panel-reveal-enter-active,
.composer-panel-reveal-leave-active,
.chat-panel-reveal-enter-active,
.chat-panel-reveal-leave-active,
.chat-actions-reveal-enter-active,
.chat-actions-reveal-leave-active,
.chat-status-reveal-enter-active,
.chat-status-reveal-leave-active {
  transition:
    opacity 0.28s cubic-bezier(0.2, 0.8, 0.2, 1),
    transform 0.28s cubic-bezier(0.2, 0.8, 0.2, 1),
    filter 0.28s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.composer-panel-reveal-enter-from,
.composer-panel-reveal-leave-to {
  opacity: 0;
  transform: translateY(12px) scale(0.985);
  filter: blur(8px);
}

.chat-panel-reveal-enter-from,
.chat-panel-reveal-leave-to,
.chat-actions-reveal-enter-from,
.chat-actions-reveal-leave-to,
.chat-status-reveal-enter-from,
.chat-status-reveal-leave-to {
  opacity: 0;
  transform: translateY(8px) scale(0.988);
  filter: blur(6px);
}

@keyframes chatConversationReveal {
  from {
    opacity: 0;
    transform: translateY(8px) scale(0.985);
  }

  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

@keyframes chatMessageReveal {
  from {
    opacity: 0;
    transform: translateY(14px) scale(0.985);
  }

  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

@keyframes chatQuickActionReveal {
  from {
    opacity: 0;
    transform: translateY(12px) scale(0.985);
  }

  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

[data-theme='dark'] .chat-view .message-area {
  --chat-bubble-cutout: #121b26;
  background: linear-gradient(180deg, #0f1620 0%, #121b26 100%);
}

[data-theme='dark'] .chat-view .conversation-item {
  background: linear-gradient(180deg, rgba(20, 29, 42, 0.88) 0%, rgba(16, 24, 36, 0.92) 100%);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.04),
    0 10px 22px rgba(0, 0, 0, 0.22);
}

[data-theme='dark'] .chat-view .conversation-item::before {
  background:
    radial-gradient(circle at 12% 50%, color-mix(in srgb, var(--color-primary) 22%, rgba(101, 182, 255, 0.18)) 0%, rgba(255, 255, 255, 0) 30%),
    linear-gradient(
      135deg,
      color-mix(in srgb, var(--color-primary) 18%, rgba(28, 39, 56, 0.98)) 0%,
      rgba(24, 35, 49, 0.9) 36%,
      rgba(18, 28, 41, 0.94) 100%
    );
}

[data-theme='dark'] .chat-view .conversation-item::after {
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.1) 0%, rgba(255, 255, 255, 0) 100%);
}

[data-theme='dark'] .chat-view .conversation-item:hover,
[data-theme='dark'] .chat-view .conversation-item.active {
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--color-primary) 16%, rgba(24, 34, 48, 0.96)) 0%,
    rgba(16, 24, 36, 0.98) 100%
  );
}

[data-theme='dark'] .chat-view .btn-edit-conv,
[data-theme='dark'] .chat-view .btn-delete-conv,
[data-theme='dark'] .chat-view .long-task-stats span,
[data-theme='dark'] .chat-view .in-chat-action-card {
  background: rgba(21, 31, 45, 0.9);
}

[data-theme='dark'] .chat-view .composer-control-panel,
[data-theme='dark'] .chat-view .model-selector,
[data-theme='dark'] .chat-view .upload-panel,
[data-theme='dark'] .chat-view .chat-composer-shell {
  background: rgba(19, 27, 39, 0.9) !important;
  border-color: color-mix(in srgb, var(--border-soft) 96%, transparent) !important;
  box-shadow: 0 16px 32px rgba(0, 0, 0, 0.24) !important;
}

[data-theme='dark'] .chat-view .message-wrapper.assistant .message-bubble {
  border-color: #2c394b;
  background: linear-gradient(180deg, #192432 0%, #141d29 100%);
  color: #e7eef7;
}

[data-theme='dark'] .chat-view .message-wrapper.user .message-bubble {
  color: #eff7ff;
  border-color: color-mix(in srgb, var(--color-primary) 22%, #36527d);
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--color-primary) 72%, #77b8ff 28%) 0%,
    color-mix(in srgb, var(--color-primary-hover) 74%, #214dcf 26%) 100%
  ) !important;
}

[data-theme='dark'] .chat-view .message-wrapper.user .btn-msg-action {
  background: linear-gradient(180deg, rgba(247, 250, 255, 0.94) 0%, rgba(228, 238, 255, 0.9) 100%);
  border-color: rgba(255, 255, 255, 0.22);
  color: #16315f;
}

[data-theme='dark'] .chat-view .btn-msg-action {
  background: linear-gradient(180deg, rgba(25, 37, 56, 0.98) 0%, rgba(18, 27, 39, 0.94) 100%);
  border-color: #334660;
  color: #d4e0f3;
}

[data-theme='dark'] .chat-view .btn-msg-action:hover {
  border-color: color-mix(in srgb, var(--color-primary) 30%, #41536a);
  color: #eef5ff;
}

[data-theme='dark'] .chat-view .composer-chip {
  background: #17202d;
  border-color: #2d3949;
  color: #9caebe;
}

[data-theme='dark'] .chat-view .pending-upload-item {
  background: #16202c;
}

@media (prefers-reduced-motion: reduce) {
  .chat-view .conversation-item,
  .chat-view .message-wrapper,
  .chat-view .tool-message-wrapper,
  .chat-view .in-chat-action-card {
    animation: none !important;
  }

  .composer-panel-reveal-enter-active,
  .composer-panel-reveal-leave-active,
  .chat-panel-reveal-enter-active,
  .chat-panel-reveal-leave-active,
  .chat-actions-reveal-enter-active,
  .chat-actions-reveal-leave-active,
  .chat-status-reveal-enter-active,
  .chat-status-reveal-leave-active {
    transition: none !important;
  }
}

@media (max-width: 900px) {
  .chat-view .messages-container {
    padding: 12px 12px 4px;
  }

  .chat-view .messages-stack,
  .chat-view .input-area,
  .chat-view .tool-message-wrapper {
    width: 100%;
  }

  .chat-view .tool-message-wrapper {
    padding-left: 0;
  }

  .chat-view .in-chat-actions {
    padding-left: 0;
  }

  .chat-view .message-main {
    max-width: min(84%, 100%);
  }

  .chat-view .message-avatar {
    width: 36px;
    height: 36px;
  }

  .chat-view .input-area {
    padding: 8px 10px 12px;
  }

  .chat-view .composer-control-panel,
  .chat-view .model-selector,
  .chat-view .upload-panel,
  .chat-view .chat-composer-shell {
    border-radius: 16px;
  }

  .chat-view .composer-toolbar__group--primary,
  .chat-view .composer-toolbar__group--secondary,
  .chat-view .model-selector {
    flex-basis: 100%;
    justify-content: flex-start;
  }

  .chat-view .chat-scene-select,
  .chat-view .model-select {
    flex: 1 1 100%;
    min-width: 0;
    width: 100%;
    max-width: none;
  }
}
/* === QQ_CHAT_REFINEMENT_END === */

</style>
