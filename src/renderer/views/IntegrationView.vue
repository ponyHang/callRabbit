<script setup lang="ts">
import { computed, ref, onMounted, onUnmounted, watch } from 'vue'
import { useToast } from '../composables/useToast'
import { useConfirm } from '../composables/useConfirm'
import { evaluateGoRabbitHealth } from '../utils/goRabbitHealth'
import type {
  Agent,
  Integration,
  IntegrationMessagePayload,
  IntegrationTargetType,
  McpServerConfig,
  McpServerInstallInput,
  UploadedFile
} from '../../shared/types'
import UiNativeSelect from '../components/common/UiNativeSelect.vue'

const toast = useToast()
const { confirm } = useConfirm()

const integrations = ref<Integration[]>([])
const agents = ref<Agent[]>([])
const mcpServers = ref<McpServerConfig[]>([])
const isLoading = ref(false)
const showForm = ref(false)
const showMcpForm = ref(false)
const showSendForm = ref(false)
const editingId = ref<string | null>(null)
const testingId = ref<string | null>(null)
const sendingIntegrationId = ref<string | null>(null)
const mcpRefreshingId = ref<string | null>(null)
const mcpSubmitting = ref(false)
const expandedCards = ref<Record<string, boolean>>({})

// Bot status per integration id
const botStatus = ref<Record<string, { status: string; lastHeartbeat: number }>>({})
let botPollingTimer: ReturnType<typeof setInterval> | null = null

function isCardExpanded(id: string): boolean {
  return Boolean(expandedCards.value[id])
}

function toggleCardExpanded(id: string) {
  expandedCards.value = { ...expandedCards.value, [id]: !expandedCards.value[id] }
}

interface IntegrationDiagnosticEntry {
  level: 'ok' | 'warning' | 'error'
  title: string
  description: string
}

interface IntegrationDiagnosticState {
  expanded: boolean
  running: boolean
  lastRunAt: number
  entries: IntegrationDiagnosticEntry[]
}

const feishuDiagnosticState = ref<Record<string, IntegrationDiagnosticState>>({})

interface IntegrationForm {
  type: Integration['type']
  name: string
  webhookUrl: string
  secret: string
  outboundUrl: string
  robotCode: string
  defaultTargetId: string
  defaultTargetType: IntegrationTargetType
  agentId: string
}

const emptyForm: IntegrationForm = {
  type: 'dingtalk',
  name: '',
  webhookUrl: '',
  secret: '',
  outboundUrl: '',
  robotCode: '',
  defaultTargetId: '',
  defaultTargetType: 'open_conversation_id',
  agentId: ''
}

const form = ref<IntegrationForm>({ ...emptyForm })

interface IntegrationSendForm {
  type: IntegrationMessagePayload['type']
  content: string
  title: string
  url: string
  filePath: string
  fileName: string
  mimeType: string
  targetId: string
  targetType: IntegrationTargetType
  robotCode: string
}

const emptySendForm: IntegrationSendForm = {
  type: 'text',
  content: '',
  title: '',
  url: '',
  filePath: '',
  fileName: '',
  mimeType: '',
  targetId: '',
  targetType: 'chat_id',
  robotCode: ''
}

const sendForm = ref<IntegrationSendForm>({ ...emptySendForm })

const sendingIntegration = computed(() => integrations.value.find(item => item.id === sendingIntegrationId.value) ?? null)
const isFeishuAppSend = computed(() => {
  const integration = sendingIntegration.value
  return Boolean(
    integration
    && integration.type === 'feishu'
    && integration.webhookUrl
    && !integration.webhookUrl.startsWith('http')
    && integration.secret
  )
})
const isDingTalkAppSend = computed(() => {
  const integration = sendingIntegration.value
  return Boolean(
    integration
    && integration.type === 'dingtalk'
    && integration.webhookUrl
    && !integration.webhookUrl.startsWith('http')
    && integration.secret
  )
})
const usesWebhookSend = computed(() => {
  const integration = sendingIntegration.value
  if (!integration) return false
  return Boolean(
    integration.outboundUrl?.startsWith('http')
    || integration.webhookUrl?.startsWith('http')
  )
})
const feishuTargetTypeOptions: Array<{ value: IntegrationTargetType; label: string }> = [
  { value: 'chat_id', label: 'chat_id' },
  { value: 'thread_id', label: 'thread_id' },
  { value: 'open_id', label: 'open_id' },
  { value: 'user_id', label: 'user_id' },
  { value: 'union_id', label: 'union_id' },
  { value: 'email', label: 'email' }
]
const dingTalkTargetTypeOptions: Array<{ value: IntegrationTargetType; label: string }> = [
  { value: 'open_conversation_id', label: 'open_conversation_id' },
  { value: 'session_webhook', label: 'session_webhook' }
]

function defaultTargetTypeForIntegration(type: Integration['type']): IntegrationTargetType {
  return type === 'dingtalk' ? 'open_conversation_id' : 'chat_id'
}

function targetTypeOptionsForIntegration(type: Integration['type']): Array<{ value: IntegrationTargetType; label: string }> {
  return type === 'dingtalk' ? dingTalkTargetTypeOptions : feishuTargetTypeOptions
}

const supportsDefaultPushConfig = computed(() => form.value.type === 'dingtalk' || form.value.type === 'feishu')
const configTargetTypeOptions = computed(() => targetTypeOptionsForIntegration(form.value.type))
const activeDingTalkParamHelp = ref<string | null>(null)
const dingTalkParamGuideLinks = {
  openConversationId: 'https://open.dingtalk.com/document/api/explore/explorer-page?devType=org&api=im_1.0%23ChatIdToOpenConversationId',
  jsapiExplorer: 'https://open.dingtalk.com/tools/explorer/jsapi?id=10303'
}

function toggleDingTalkParamHelp(key: string) {
  activeDingTalkParamHelp.value = activeDingTalkParamHelp.value === key ? null : key
}

watch(() => form.value.type, type => {
  if (type !== 'dingtalk' && type !== 'feishu') {
    form.value.defaultTargetId = ''
    form.value.defaultTargetType = 'chat_id'
    form.value.robotCode = ''
    return
  }

  const validTargetTypes = targetTypeOptionsForIntegration(type).map(option => option.value)
  if (!validTargetTypes.includes(form.value.defaultTargetType)) {
    form.value.defaultTargetType = defaultTargetTypeForIntegration(type)
  }

  if (type !== 'dingtalk') {
    form.value.robotCode = ''
  }
})

interface McpForm {
  sourceType: McpServerInstallInput['sourceType']
  name: string
  description: string
  packageName: string
  command: string
  argsText: string
  envText: string
}

const emptyMcpForm: McpForm = {
  sourceType: 'npm',
  name: '',
  description: '',
  packageName: '',
  command: '',
  argsText: '',
  envText: ''
}

const mcpForm = ref<McpForm>({ ...emptyMcpForm })

const typeOptions = [
  { value: 'dingtalk', label: '钉钉', color: '#3370ff', abbr: 'DT' },
  { value: 'feishu', label: '飞书', color: '#00d6b9', abbr: 'FS' },
  { value: 'wecom', label: '企业微信', color: '#07c160', abbr: 'WX' },
  { value: 'telegram', label: 'Telegram', color: '#0088cc', abbr: 'TG' },
  { value: 'slack', label: 'Slack', color: '#4a154b', abbr: 'SL' },
  { value: 'discord', label: 'Discord', color: '#5865f2', abbr: 'DC' }
]

const sendTypeOptions = [
  { value: 'text', label: '文本' },
  { value: 'markdown', label: 'Markdown' },
  { value: 'image', label: '图片' },
  { value: 'file', label: '文档 / 文件' }
]
const sendTargetTypeOptions = computed(() => isDingTalkAppSend.value ? dingTalkTargetTypeOptions : feishuTargetTypeOptions)
const integrationTypeOptions = computed(() => typeOptions.map(({ value, label }) => ({ value, label })))
const agentSelectOptions = computed(() => ([
  { value: '', label: '不关联' },
  ...agents.value.map(agent => ({ value: agent.id, label: agent.name }))
]))
const mcpSourceTypeOptions = [
  { value: 'npm', label: 'NPM 包' },
  { value: 'command', label: '本地命令' }
]

const activeIntegrationCount = computed(() => integrations.value.filter(item => item.isActive).length)
const connectedIntegrationCount = computed(() => integrations.value.filter(item => item.lastStatus === 'ok').length)
const readyMcpCount = computed(() => mcpServers.value.filter(server => server.status === 'ready').length)
const totalMcpToolCount = computed(() => mcpServers.value.reduce((sum, server) => sum + (server.toolCount || server.tools?.length || 0), 0))
const enabledMcpCount = computed(() => mcpServers.value.filter(server => server.enabled !== false).length)

function isBotCapableIntegration(item: Integration): boolean {
  return Boolean(
    (item.type === 'dingtalk' || item.type === 'feishu')
    && item.secret
    && item.webhookUrl
    && !item.webhookUrl.startsWith('http')
  )
}

function getBotModeHint(item: Integration): string {
  if (isBotCapableIntegration(item)) {
    return '启动后，平台消息会进入 GoRabbit / Agent 处理链；如需主动推送文本、图片或文档，可在配置中补充推送 Webhook。'
  }

  if (item.type === 'dingtalk') {
    return '当前是主动推送模式。若要开启钉钉双向机器人，请在主接入字段填写 AppKey / ClientId，并把群机器人 webhook 填到“推送 Webhook URL”。'
  }

  return '当前是主动推送模式。若要开启飞书双向机器人，请在主接入字段填写 App ID，并把群机器人 webhook 填到“推送 Webhook URL”。'
}

function getBotRuntimeLabel(item: Integration): string {
  if (!isBotCapableIntegration(item)) return '当前为主动推送模式'
  const status = botStatus.value[item.id]?.status ?? 'stopped'
  if (status === 'running') return '机器人运行中'
  if (status === 'connecting') return '连接中'
  if (status === 'error') return '机器人异常'
  return '未启动'
}

function getDiagnosticLevelLabel(level: IntegrationDiagnosticEntry['level']): string {
  if (level === 'ok') return '正常'
  if (level === 'warning') return '检查'
  return '异常'
}

function buildFeishuBotDiagnostics(item: Integration): IntegrationDiagnosticEntry[] {
  const status = botStatus.value[item.id]?.status ?? 'stopped'
  const hasAppId = Boolean(item.webhookUrl && !item.webhookUrl.startsWith('http'))
  const hasAppSecret = Boolean(item.secret)
  const isBotMode = isBotCapableIntegration(item)

  return [
    {
      level: isBotMode ? 'ok' : 'error',
      title: '双向模式',
      description: isBotMode
        ? '当前已使用 App ID + App Secret 启动飞书双向机器人。'
        : '当前仍是主动推送模式；主接入字段必须填写 App ID，不能填写 https webhook。'
    },
    {
      level: hasAppId && hasAppSecret ? 'ok' : 'error',
      title: '应用凭证',
      description: hasAppId && hasAppSecret
        ? 'App ID / App Secret 已填写，可建立长连接。'
        : '请先补全 App ID 和 App Secret，否则飞书消息无法进入 GoRabbit。'
    },
    {
      level: status === 'running' ? 'ok' : status === 'connecting' ? 'warning' : 'error',
      title: '运行状态',
      description: status === 'running'
        ? '机器人进程已在本地运行；如果飞书里发消息仍无响应，优先检查飞书开放平台侧订阅与权限。'
        : status === 'connecting'
          ? '机器人正在连接飞书长连接服务，请稍候再试。'
          : '机器人当前未正常运行，建议先点击“启动机器人”，或完全重启 GoRabbit 后重试。'
    },
    {
      level: item.defaultTargetId ? 'ok' : 'warning',
      title: '默认目标',
      description: item.defaultTargetId
        ? `已保存默认 ${item.defaultTargetType || 'chat_id'}，主动发送和测试消息时会更方便。`
        : '未配置默认目标 ID；不影响双向接收，但会影响主动发送、测试和文件直发场景。'
    },
    {
      level: 'warning',
      title: '事件订阅',
      description: '请在飞书开放平台确认已开启机器人能力，并订阅“接收消息 v2.0”；否则页面显示运行中，但飞书对话不会进入 GoRabbit。'
    },
    {
      level: 'warning',
      title: '消息权限',
      description: '至少要授予单聊消息权限，以及群聊中 @ 机器人的消息权限；若希望群里不 @ 也能收到，还需开启“获取群组中所有消息”。'
    }
  ]
}

function getFeishuDiagnosticState(id: string): IntegrationDiagnosticState | undefined {
  return feishuDiagnosticState.value[id]
}

function updateFeishuDiagnosticState(id: string, updater: (current: IntegrationDiagnosticState) => IntegrationDiagnosticState): void {
  const current = feishuDiagnosticState.value[id] || {
    expanded: false,
    running: false,
    lastRunAt: 0,
    entries: []
  }
  feishuDiagnosticState.value = {
    ...feishuDiagnosticState.value,
    [id]: updater(current)
  }
}

async function refreshBotStatusById(id: string): Promise<{ status: string; lastHeartbeat: number }> {
  try {
    const status = await window.api.integrationBotStatus(id)
    botStatus.value = {
      ...botStatus.value,
      [id]: status
    }
    return status
  } catch {
    const fallback = { status: 'error', lastHeartbeat: 0 }
    botStatus.value = {
      ...botStatus.value,
      [id]: fallback
    }
    return fallback
  }
}

async function runFeishuDiagnostic(item: Integration): Promise<void> {
  updateFeishuDiagnosticState(item.id, current => ({ ...current, running: true }))

  try {
    await refreshBotStatusById(item.id)
    const entries = buildFeishuBotDiagnostics(item)
    updateFeishuDiagnosticState(item.id, current => ({
      ...current,
      running: false,
      expanded: true,
      lastRunAt: Date.now(),
      entries
    }))
    toast.success('飞书诊断已更新')
  } catch (error) {
    console.error('Run Feishu diagnostic failed:', error)
    updateFeishuDiagnosticState(item.id, current => ({ ...current, running: false }))
    toast.error('运行诊断失败')
  }
}

function toggleFeishuDiagnostic(item: Integration): void {
  const state = feishuDiagnosticState.value[item.id]
  if (!state?.entries?.length) return
  updateFeishuDiagnosticState(item.id, current => ({ ...current, expanded: !current.expanded }))
}

async function copyFeishuDiagnostic(item: Integration) {
  const state = feishuDiagnosticState.value[item.id]
  if (!state?.entries?.length) {
    toast.warning('请先运行诊断')
    return
  }

  const lines = [
    `飞书双向机器人诊断 · ${item.name}`,
    `最近诊断：${formatTime(state.lastRunAt)}`,
    ...state.entries.map(entry => `- [${getDiagnosticLevelLabel(entry.level)}] ${entry.title}：${entry.description}`)
  ]

  try {
    await navigator.clipboard.writeText(lines.join('\n'))
    toast.success('已复制飞书排查清单')
  } catch (error) {
    console.error('Copy Feishu diagnostic failed:', error)
    toast.warning('复制失败，请检查浏览器剪贴板权限')
  }
}

const botEnabledIntegrationCount = computed(() => integrations.value.filter(item => item.isActive && isBotCapableIntegration(item)).length)
const runningBotCount = computed(() => integrations.value.filter(item => item.isActive && isBotCapableIntegration(item)).filter(item => botStatus.value[item.id]?.status === 'running').length)
const pageHealth = computed(() => evaluateGoRabbitHealth(integrations.value, mcpServers.value, botStatus.value))

function typeInfo(type: string) {
  return typeOptions.find(t => t.value === type) ?? { label: type, color: '#6366f1', abbr: '?' }
}

function maskUrl(url: string): string {
  try {
    const u = new URL(url)
    const path = u.pathname
    if (path.length > 20) return u.origin + path.slice(0, 12) + '...' + path.slice(-6)
    return url.length > 50 ? url.slice(0, 40) + '...' : url
  } catch {
    return url.length > 50 ? url.slice(0, 40) + '...' : url
  }
}

function formatTime(ts?: number): string {
  if (!ts) return '未测试'
  const d = new Date(ts)
  return d.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}

function formatFraction(current: number, total: number): string {
  return total > 0 ? `${current}/${total}` : '未接入'
}

function metricWidth(current: number, total: number): string {
  if (total <= 0) return '0%'
  const ratio = Math.round((current / total) * 100)
  const safeRatio = current > 0 ? Math.max(12, ratio) : ratio
  return `${Math.min(100, safeRatio)}%`
}

function notifyHealthRefresh() {
  window.dispatchEvent(new Event('gorabbit-health-refresh'))
}

async function refreshBotStatuses() {
  const botIntegrations = integrations.value.filter(item => item.type === 'dingtalk' || item.type === 'feishu')

  if (botIntegrations.length === 0) {
    botStatus.value = {}
    return
  }

  const nextStatus: Record<string, { status: string; lastHeartbeat: number }> = {}

  await Promise.all(botIntegrations.map(async (item) => {
    try {
      nextStatus[item.id] = await window.api.integrationBotStatus(item.id)
    } catch {
      nextStatus[item.id] = { status: 'error', lastHeartbeat: 0 }
    }
  }))

  botStatus.value = nextStatus
}

async function loadAll() {
  isLoading.value = true
  try {
    const [ints, ags, mcps] = await Promise.all([
      window.api.integrationList(),
      window.api.agentList(),
      window.api.mcpList()
    ])
    integrations.value = ints ?? []
    agents.value = ags ?? []
    mcpServers.value = mcps ?? []
    await refreshBotStatuses()
    notifyHealthRefresh()
  } catch (e) {
    console.error('Load failed:', e)
  } finally {
    isLoading.value = false
  }
}

function formatMcpSource(server: McpServerConfig): string {
  if (server.sourceType === 'npm') {
    return `npm: ${server.packageName || 'unknown'}`
  }
  return [server.command || 'command', ...(server.args || [])].join(' ')
}

function openMcpForm() {
  mcpForm.value = { ...emptyMcpForm }
  showMcpForm.value = true
}

function cancelMcpForm() {
  showMcpForm.value = false
  mcpForm.value = { ...emptyMcpForm }
  mcpSubmitting.value = false
}

function parseLineArgs(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean)
}

function parseEnvLines(raw: string): Record<string, string> {
  return raw
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean)
    .reduce<Record<string, string>>((acc, line) => {
      const eqIndex = line.indexOf('=')
      if (eqIndex <= 0) return acc
      const key = line.slice(0, eqIndex).trim()
      const value = line.slice(eqIndex + 1).trim()
      if (key) acc[key] = value
      return acc
    }, {})
}

async function saveMcpServer() {
  const input: McpServerInstallInput = {
    name: mcpForm.value.name.trim(),
    description: mcpForm.value.description.trim() || undefined,
    sourceType: mcpForm.value.sourceType,
    packageName: mcpForm.value.packageName.trim() || undefined,
    command: mcpForm.value.command.trim() || undefined,
    args: parseLineArgs(mcpForm.value.argsText),
    env: parseEnvLines(mcpForm.value.envText)
  }

  if (!input.name) {
    toast.warning('请填写 MCP 名称')
    return
  }
  if (input.sourceType === 'npm' && !input.packageName) {
    toast.warning('请填写 NPM 包名')
    return
  }
  if (input.sourceType === 'command' && !input.command) {
    toast.warning('请填写启动命令')
    return
  }

  mcpSubmitting.value = true
  try {
    await window.api.mcpInstall(input)
    toast.success('MCP 已安装并注入到 Chat 工具列表')
    cancelMcpForm()
    await loadAll()
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    toast.error(message ? `MCP 安装失败: ${message}` : 'MCP 安装失败')
  } finally {
    mcpSubmitting.value = false
  }
}

async function refreshMcpServer(id: string) {
  mcpRefreshingId.value = id
  try {
    await window.api.mcpRefresh(id)
    toast.success('MCP 已重新连接')
    await loadAll()
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    toast.error(message ? `重新连接失败: ${message}` : '重新连接失败')
  } finally {
    mcpRefreshingId.value = null
  }
}

async function deleteMcpServer(id: string) {
  if (!await confirm({ title: '删除 MCP', message: '确定要移除此 MCP 服务器及其工具注册吗？', type: 'danger' })) return
  try {
    await window.api.mcpDelete(id)
    mcpServers.value = mcpServers.value.filter(server => server.id !== id)
    notifyHealthRefresh()
    toast.success('MCP 已移除')
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    toast.error(message ? `删除失败: ${message}` : '删除失败')
  }
}

function openAddForm() {
  editingId.value = null
  activeDingTalkParamHelp.value = null
  form.value = { ...emptyForm }
  showForm.value = true
}

function openEditForm(item: Integration) {
  editingId.value = item.id
  activeDingTalkParamHelp.value = null
  form.value = {
    type: item.type,
    name: item.name,
    webhookUrl: item.webhookUrl,
    secret: item.secret ?? '',
    outboundUrl: item.outboundUrl ?? '',
    robotCode: item.robotCode ?? '',
    defaultTargetId: item.defaultTargetId ?? '',
    defaultTargetType: item.defaultTargetType ?? defaultTargetTypeForIntegration(item.type),
    agentId: item.agentId ?? ''
  }
  showForm.value = true
}

function cancelForm() {
  showForm.value = false
  editingId.value = null
  activeDingTalkParamHelp.value = null
  form.value = { ...emptyForm }
}

async function openSendForm(item: Integration) {
  let latest = item
  try {
    const latestIntegrations = await window.api.integrationList()
    if (latestIntegrations.length > 0) {
      integrations.value = latestIntegrations
      latest = latestIntegrations.find(entry => entry.id === item.id) ?? item
    }
  } catch {
    latest = item
  }

  sendingIntegrationId.value = latest.id
  activeDingTalkParamHelp.value = null
  sendForm.value = {
    ...emptySendForm,
    type: latest.type === 'dingtalk' ? 'markdown' : 'text',
    targetType: latest.defaultTargetType ?? defaultTargetTypeForIntegration(latest.type),
    targetId: latest.defaultTargetId ?? (latest.type === 'dingtalk' ? latest.lastOpenConversationId ?? '' : ''),
    robotCode: latest.robotCode ?? ''
  }
  showSendForm.value = true
}

function cancelSendForm() {
  showSendForm.value = false
  sendingIntegrationId.value = null
  activeDingTalkParamHelp.value = null
  sendForm.value = { ...emptySendForm }
}

async function pickSendFile() {
  try {
    const files = await window.api.chatUploadFile()
    const file = files?.[0] as UploadedFile | undefined
    if (!file) return

    sendForm.value.filePath = file.filePath
    sendForm.value.fileName = file.name
    sendForm.value.mimeType = file.mimeType
    if (sendForm.value.type === 'text' || sendForm.value.type === 'markdown') {
      sendForm.value.type = file.isImage ? 'image' : 'file'
    }
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    toast.error(message ? `选择文件失败: ${message}` : '选择文件失败')
  }
}

async function submitSendForm() {
  const integrationId = sendingIntegrationId.value
  if (!integrationId) return

  const payload: IntegrationMessagePayload = {
    type: sendForm.value.type,
    content: sendForm.value.content.trim() || undefined,
    title: sendForm.value.title.trim() || undefined,
    url: sendForm.value.url.trim() || undefined,
    filePath: sendForm.value.filePath.trim() || undefined,
    fileName: sendForm.value.fileName.trim() || undefined,
    mimeType: sendForm.value.mimeType.trim() || undefined,
    targetId: sendForm.value.targetId.trim() || undefined,
    targetType: sendForm.value.targetType,
    robotCode: sendForm.value.robotCode.trim() || undefined
  }

  const integration = sendingIntegration.value
  const resolvedTargetId = payload.targetId
    || integration?.defaultTargetId?.trim()
    || (integration?.type === 'dingtalk' ? integration.lastOpenConversationId?.trim() || undefined : undefined)
  const resolvedTargetType = payload.targetType
    || integration?.defaultTargetType
    || (integration ? defaultTargetTypeForIntegration(integration.type) : undefined)
  const resolvedRobotCode = payload.robotCode || integration?.robotCode?.trim() || undefined

  if (isFeishuAppSend.value && !resolvedTargetId && !usesWebhookSend.value) {
    toast.warning('飞书 App 模式发送需要填写目标 ID，例如 chat_id。')
    return
  }

  if (isDingTalkAppSend.value && !resolvedTargetId && !usesWebhookSend.value) {
    toast.warning('钉钉 App 模式发送需要填写会话目标，例如 openConversationId。')
    return
  }

  if (
    isDingTalkAppSend.value
    && resolvedTargetType === 'open_conversation_id'
    && !resolvedRobotCode
    && (!usesWebhookSend.value || payload.type === 'image' || payload.type === 'file')
  ) {
    toast.warning('钉钉 App/OpenAPI 发送需要填写 robotCode。')
    return
  }

  if ((payload.type === 'text' || payload.type === 'markdown') && !payload.content) {
    toast.warning('请填写消息内容')
    return
  }

  if ((payload.type === 'image' || payload.type === 'file') && !payload.url && !payload.filePath) {
    toast.warning('图片或文档消息请提供 URL 或本地文件')
    return
  }

  const finalPayload: IntegrationMessagePayload = {
    ...payload,
    targetId: resolvedTargetId,
    targetType: resolvedTargetType,
    robotCode: resolvedRobotCode
  }

  testingId.value = integrationId
  try {
    const result = await window.api.integrationSend(integrationId, finalPayload)
    if (result.success) {
      toast.success(`发送成功：${result.payloadType}`)
      cancelSendForm()
    } else {
      toast.error(result.message || '发送失败')
    }
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    toast.error(message ? `发送失败: ${message}` : '发送失败')
  } finally {
    testingId.value = null
  }
}

async function saveIntegration() {
  const supportsDefaultTarget = form.value.type === 'dingtalk' || form.value.type === 'feishu'
  const data = {
    type: form.value.type,
    name: form.value.name.trim(),
    webhookUrl: form.value.webhookUrl.trim(),
    secret: form.value.secret.trim() || undefined,
    outboundUrl: form.value.outboundUrl.trim() || undefined,
    robotCode: form.value.type === 'dingtalk' ? form.value.robotCode.trim() || undefined : undefined,
    defaultTargetId: supportsDefaultTarget ? form.value.defaultTargetId.trim() || undefined : undefined,
    defaultTargetType: supportsDefaultTarget ? form.value.defaultTargetType : undefined,
    agentId: form.value.agentId.trim() || undefined,
    isActive: true
  }

  if (!data.name) {
    toast.warning('请填写集成名称')
    return
  }

  if (!data.webhookUrl) {
    toast.warning('请填写接入地址或 AppKey / App ID')
    return
  }

  if (data.type === 'dingtalk' && data.defaultTargetId && data.defaultTargetType === 'session_webhook' && !data.defaultTargetId.startsWith('http')) {
    toast.warning('钉钉默认目标类型为 session_webhook 时，请填写完整的 webhook URL。')
    return
  }

  if (data.type === 'dingtalk' && data.defaultTargetId && data.defaultTargetType === 'open_conversation_id' && !data.robotCode) {
    toast.warning('配置默认 openConversationId 时，请同步填写 robotCode，便于 Chat 直接发送图片和文件。')
    return
  }
  try {
    if (editingId.value) {
      const existing = integrations.value.find(i => i.id === editingId.value)!
      await window.api.integrationUpdate({ ...existing, ...data, updatedAt: Date.now() } as any)
      toast.success('集成已更新')
    } else {
      await window.api.integrationAdd(data as any)
      toast.success('集成已添加')
    }
    cancelForm()
    await loadAll()
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    toast.error(message ? `保存失败: ${message}` : '保存失败')
  }
}

async function deleteIntegration(id: string) {
  if (!await confirm({ title: '删除集成', message: '确定要删除此集成？此操作不可恢复。', type: 'danger' })) return
  await window.api.integrationDelete(id)
  integrations.value = integrations.value.filter(i => i.id !== id)
  const nextStatus = { ...botStatus.value }
  delete nextStatus[id]
  botStatus.value = nextStatus
  notifyHealthRefresh()
  toast.success('已删除')
}

async function toggleActive(item: Integration) {
  try {
    const updated = { ...item, isActive: !item.isActive, updatedAt: Date.now() } as any
    await window.api.integrationUpdate(updated)
    item.isActive = !item.isActive
    notifyHealthRefresh()
  } catch {
    toast.error('切换失败')
  }
}

async function testIntegration(item: Integration) {
  testingId.value = item.id
  try {
    const result = await window.api.integrationTest(item.id)
    // Refresh to get updated lastStatus/lastTestedAt
    await loadAll()
    if (result?.success) {
      toast.success('测试成功！')
    } else {
      toast.error('测试失败: ' + (result?.message || '未知'))
    }
  } catch (e) {
    toast.error('测试异常')
  } finally {
    testingId.value = null
  }
}

function agentName(agentId?: string): string {
  if (!agentId) return ''
  return agents.value.find(a => a.id === agentId)?.name ?? agentId
}

async function startBot(item: Integration) {
  if (!isBotCapableIntegration(item)) {
    toast.warning(getBotModeHint(item))
    return
  }

  try {
    const result = await window.api.integrationBotStart(item.id)
    if (result.success) {
      toast.success(result.message)
      botStatus.value[item.id] = { status: 'connecting', lastHeartbeat: 0 }
      notifyHealthRefresh()
    } else {
      botStatus.value[item.id] = { status: 'error', lastHeartbeat: 0 }
      toast.error('启动失败: ' + result.message)
    }
  } catch (e) {
    botStatus.value[item.id] = { status: 'error', lastHeartbeat: 0 }
    toast.error('启动异常')
  }
}

async function stopBot(item: Integration) {
  try {
    await window.api.integrationBotStop(item.id)
    botStatus.value[item.id] = { status: 'stopped', lastHeartbeat: 0 }
    notifyHealthRefresh()
    toast.success('机器人已停止')
  } catch {
    toast.error('停止失败')
  }
}

function formatHeartbeat(ts: number): string {
  if (!ts) return '无'
  const secs = Math.floor((Date.now() - ts) / 1000)
  if (secs < 60) return `${secs}s 前`
  return `${Math.floor(secs / 60)}m 前`
}

onMounted(() => {
  loadAll()
  botPollingTimer = setInterval(async () => {
    await refreshBotStatuses()
    notifyHealthRefresh()
  }, 5000)
})

onUnmounted(() => {
  if (botPollingTimer) {
    clearInterval(botPollingTimer)
    botPollingTimer = null
  }
})
</script>

<template>
  <div class="integration-view workspace-page">
    <section class="integration-hero workspace-hero hero-panel">
      <div class="hero-copy">
        <span class="hero-kicker">Integration Studio</span>
        <div class="hero-heading-row">
          <div class="hero-heading-copy">
            <h2 class="view-title">平台集成</h2>
            <p class="view-desc">把消息平台、MCP 扩展与 Agent 编排纳入统一接入层，让外部入口与 Chat 工具能力保持同步、清晰且可控，并支持机器人双向对话与文本、图片、文档等内容推送。</p>
          </div>
          <div class="hero-health-summary">
            <span class="health-pill" :class="`is-${pageHealth.status}`">{{ pageHealth.label }}</span>
            <span class="hero-health-caption">GoRabbit 健康态</span>
          </div>
        </div>

        <div class="hero-overview-grid">
          <article class="overview-card overview-card--health">
            <div class="overview-card-head">
              <span class="overview-label">接入层健康总览</span>
              <span class="overview-inline-tag">统一接入 / 统一调度</span>
            </div>
            <strong class="overview-highlight">{{ pageHealth.detail }}</strong>
            <p class="overview-desc">{{ pageHealth.hint }}</p>
            <div class="overview-tags">
              <span class="signal-chip">已启用 {{ activeIntegrationCount }} 个入口</span>
              <span class="signal-chip">运行中 {{ runningBotCount }} 个机器人</span>
              <span class="signal-chip">注入 {{ totalMcpToolCount }} 个工具</span>
            </div>
          </article>

          <article class="overview-card">
            <div class="overview-card-head">
              <span class="overview-label">平台连接</span>
              <span class="overview-value">{{ formatFraction(connectedIntegrationCount, activeIntegrationCount) }}</span>
            </div>
            <p class="overview-desc">已测试通过并处于启用状态的消息入口。</p>
            <div class="overview-progress">
              <span class="overview-progress-fill" :style="{ width: metricWidth(connectedIntegrationCount, activeIntegrationCount) }" />
            </div>
          </article>

          <article class="overview-card">
            <div class="overview-card-head">
              <span class="overview-label">机器人在线</span>
              <span class="overview-value">{{ formatFraction(runningBotCount, botEnabledIntegrationCount) }}</span>
            </div>
            <p class="overview-desc">钉钉 / 飞书机器人进程当前在线情况。</p>
            <div class="overview-progress is-success">
              <span class="overview-progress-fill" :style="{ width: metricWidth(runningBotCount, botEnabledIntegrationCount) }" />
            </div>
          </article>

          <article class="overview-card">
            <div class="overview-card-head">
              <span class="overview-label">MCP Ready</span>
              <span class="overview-value">{{ formatFraction(readyMcpCount, enabledMcpCount) }}</span>
            </div>
            <p class="overview-desc">已启用 MCP Server 的就绪率与工具注入情况。</p>
            <div class="overview-progress is-warm">
              <span class="overview-progress-fill" :style="{ width: metricWidth(readyMcpCount, enabledMcpCount) }" />
            </div>
          </article>
        </div>

        <div class="hero-actions workspace-hero-actions">
          <span class="panel-badge">统一入口 · 统一权限 · 统一调用</span>
          <button class="btn-secondary" @click="loadAll">刷新列表</button>
          <button class="btn-primary" @click="openMcpForm">+ 安装 MCP</button>
          <button class="btn-primary" @click="openAddForm">+ 添加集成</button>
        </div>
      </div>

      <div class="hero-metrics">
        <article class="metric-card">
          <span class="metric-label">平台集成</span>
          <strong class="metric-value">{{ integrations.length }}</strong>
          <span class="metric-desc">已配置的消息平台与机器人入口</span>
        </article>
        <article class="metric-card">
          <span class="metric-label">已启用</span>
          <strong class="metric-value">{{ activeIntegrationCount }}</strong>
          <span class="metric-desc">当前允许收发消息的集成</span>
        </article>
        <article class="metric-card">
          <span class="metric-label">MCP Server</span>
          <strong class="metric-value">{{ mcpServers.length }}</strong>
          <span class="metric-desc">扩展到 Chat 的外部工具服务器</span>
        </article>
        <article class="metric-card">
          <span class="metric-label">可用工具</span>
          <strong class="metric-value">{{ totalMcpToolCount }}</strong>
          <span class="metric-desc">{{ readyMcpCount }} 个 MCP 已就绪，连接正常 {{ connectedIntegrationCount }}</span>
        </article>
      </div>
    </section>

    <section class="section-block compact-panel">
      <div class="section-head">
        <div class="section-copy">
          <span class="section-kicker">MCP</span>
          <h3 class="section-title">平台扩展与在线工具接入</h3>
          <p class="section-desc">安装线上 MCP Server 后，其工具会自动注入 Chat，可被模型、多智能体调度和工作流统一调用。</p>
        </div>
        <div class="section-actions">
          <span class="panel-badge">Ready {{ readyMcpCount }} / {{ mcpServers.length }}</span>
          <button class="btn-primary" @click="openMcpForm">+ 安装 MCP</button>
        </div>
      </div>

      <div v-if="mcpServers.length === 0" class="state-panel empty-panel">
        <div class="state-title">还没有 MCP 扩展</div>
        <p class="state-desc">推荐先接入文件系统、浏览器或数据库类 MCP。安装完成后会直接成为 Chat 可调用工具。</p>
        <div class="state-actions">
          <button class="btn-secondary" @click="loadAll">刷新</button>
          <button class="btn-primary" @click="openMcpForm">安装第一个 MCP</button>
        </div>
      </div>

      <div v-else class="mcp-grid">
        <div v-for="server in mcpServers" :key="server.id" class="mcp-card">
          <div class="card-name-row">
            <span class="card-name">{{ server.name }}</span>
            <span
              class="status-dot"
              :class="server.status === 'ready' ? 'ok' : server.status === 'error' ? 'err' : 'none'"
              :title="server.status || 'stopped'"
            />
          </div>
          <div class="card-url">{{ formatMcpSource(server) }}</div>
          <div class="card-tested">状态：{{ server.status || 'stopped' }} · 工具数：{{ server.toolCount || 0 }}</div>
          <div v-if="server.description" class="mcp-description">{{ server.description }}</div>
          <div v-if="server.lastError" class="mcp-error">{{ server.lastError }}</div>
          <div v-if="server.tools && server.tools.length > 0" class="mcp-tools">
            <span v-for="tool in server.tools" :key="tool.registeredToolName" class="tool-chip">
              {{ tool.registeredToolName }}
            </span>
          </div>
          <div class="card-actions">
            <button class="btn-test" :disabled="mcpRefreshingId === server.id" @click="refreshMcpServer(server.id)">
              <span v-if="mcpRefreshingId === server.id" class="spin" />
              {{ mcpRefreshingId === server.id ? '连接中...' : '重新连接' }}
            </button>
            <button class="btn-icon danger" @click="deleteMcpServer(server.id)" title="移除 MCP">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
            </button>
          </div>
        </div>
      </div>
    </section>

    <section class="section-block compact-panel">
      <div class="section-head">
        <div class="section-copy">
          <span class="section-kicker">IM Connectors</span>
          <h3 class="section-title">消息平台与机器人编排</h3>
          <p class="section-desc">把钉钉、飞书、企微等平台统一接到 Agent 层，保持消息入口、推送能力与 Chat 体验一致。</p>
        </div>
        <div class="section-actions">
          <span class="panel-badge">运行中的机器人 {{ runningBotCount }}</span>
          <button class="btn-primary" @click="openAddForm">+ 添加集成</button>
        </div>
      </div>

      <div v-if="isLoading" class="state-panel">
        <div class="state-title">正在加载平台配置...</div>
        <p class="state-desc">系统正在同步现有集成、关联 Agent 与 MCP 扩展状态。</p>
      </div>

      <div v-else-if="integrations.length === 0 && !showForm" class="state-panel empty-panel">
        <div class="state-title">尚未配置任何集成</div>
        <p class="state-desc">添加钉钉、飞书、企微或其他入口后，就能把外部消息直接接入到 Agent 与 Chat 流程里。</p>
        <div class="state-actions">
          <button class="btn-secondary" @click="loadAll">刷新</button>
          <button class="btn-primary" @click="openAddForm">添加第一个集成</button>
        </div>
      </div>

      <div v-else class="cards-grid integration-grid">
        <div
          v-for="item in integrations"
          :key="item.id"
          class="int-card"
          :class="{ inactive: !item.isActive, 'is-expanded': isCardExpanded(item.id) }"
        >
          <div class="card-brand" :style="{ '--brand-color': typeInfo(item.type).color }">
            <span class="brand-abbr">{{ typeInfo(item.type).abbr }}</span>
            <span class="brand-name">{{ typeInfo(item.type).label }}</span>
          </div>

          <div class="card-body">
            <div class="card-content" :class="{ 'is-clamped': !isCardExpanded(item.id) }">
              <div class="card-name-row">
                <span class="card-name">{{ item.name }}</span>
                <span
                  class="status-dot"
                  :class="item.lastStatus === 'ok' ? 'ok' : item.lastStatus === 'error' ? 'err' : 'none'"
                  :title="item.lastStatus === 'ok' ? '连接正常' : item.lastStatus === 'error' ? '连接失败' : '未测试'"
                />
              </div>

              <div class="card-url">{{ maskUrl(item.webhookUrl) }}</div>

              <div v-if="item.agentId" class="card-agent">
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 8V4H8"/><rect width="16" height="12" x="4" y="8" rx="2"/><path d="M2 14h2"/><path d="M20 14h2"/><path d="M15 13v2"/><path d="M9 13v2"/></svg>
                {{ agentName(item.agentId) }}
              </div>

              <div class="card-tested">
                {{ item.lastStatus === 'ok' ? '最近测试通过' : item.lastStatus === 'error' ? '最近测试失败' : '尚未测试' }}
                · {{ formatTime(item.lastTestedAt) }}
              </div>

              <div v-if="item.type === 'dingtalk' || item.type === 'feishu'" class="bot-section">
                <div class="bot-status-row">
                  <span :class="['bot-dot', isBotCapableIntegration(item) ? (botStatus[item.id]?.status ?? 'stopped') : 'stopped']" />
                  <span class="bot-status-text">
                    {{ getBotRuntimeLabel(item) }}
                  </span>
                  <span v-if="isBotCapableIntegration(item) && botStatus[item.id]?.status === 'running'" class="bot-heartbeat">
                    心跳 {{ formatHeartbeat(botStatus[item.id]?.lastHeartbeat || 0) }}
                  </span>
                </div>
                <div v-if="isBotCapableIntegration(item)" class="bot-actions">
                  <button
                    v-if="!botStatus[item.id] || botStatus[item.id].status === 'stopped' || botStatus[item.id].status === 'error'"
                    class="btn-bot-start"
                    @click="startBot(item)"
                  >
                    启动机器人
                  </button>
                  <button
                    v-else
                    class="btn-bot-stop"
                    @click="stopBot(item)"
                  >
                    停止机器人
                  </button>
                </div>
                <p class="bot-hint">
                  {{ getBotModeHint(item) }}
                </p>
                <div v-if="item.type === 'feishu'" class="bot-diagnostic">
                  <div class="bot-diagnostic-head">
                    <div class="bot-diagnostic-meta">
                      <span class="bot-diagnostic-title">飞书排查清单</span>
                      <span class="bot-diagnostic-summary">
                        {{ getFeishuDiagnosticState(item.id)?.lastRunAt ? `最近诊断 ${formatTime(getFeishuDiagnosticState(item.id)?.lastRunAt)}` : '尚未运行诊断' }}
                      </span>
                    </div>
                    <div class="bot-diagnostic-actions">
                      <button
                        type="button"
                        class="bot-diagnostic-action primary"
                        :disabled="getFeishuDiagnosticState(item.id)?.running"
                        @click="runFeishuDiagnostic(item)"
                      >
                        {{ getFeishuDiagnosticState(item.id)?.running ? '诊断中...' : getFeishuDiagnosticState(item.id)?.entries?.length ? '重新诊断' : '运行诊断' }}
                      </button>
                      <button
                        v-if="getFeishuDiagnosticState(item.id)?.entries?.length"
                        type="button"
                        class="bot-diagnostic-action"
                        @click="toggleFeishuDiagnostic(item)"
                      >
                        {{ getFeishuDiagnosticState(item.id)?.expanded ? '收起' : '展开' }}
                      </button>
                      <button
                        v-if="getFeishuDiagnosticState(item.id)?.entries?.length"
                        type="button"
                        class="bot-diagnostic-copy"
                        @click="copyFeishuDiagnostic(item)"
                      >复制清单</button>
                    </div>
                  </div>
                  <p v-if="!getFeishuDiagnosticState(item.id)?.entries?.length" class="bot-diagnostic-empty">
                    点击“运行诊断”后再展开详情，避免长期占用卡片空间。
                  </p>
                  <p v-else-if="!getFeishuDiagnosticState(item.id)?.expanded" class="bot-diagnostic-collapsed">
                    已生成 {{ getFeishuDiagnosticState(item.id)?.entries?.length || 0 }} 项诊断，点击“展开”查看详情。
                  </p>
                  <div v-else class="bot-diagnostic-list">
                    <div
                      v-for="entry in getFeishuDiagnosticState(item.id)?.entries || []"
                      :key="`${item.id}-${entry.title}`"
                      :class="['bot-diagnostic-item', entry.level]"
                    >
                      <span :class="['bot-diagnostic-badge', entry.level]">{{ getDiagnosticLevelLabel(entry.level) }}</span>
                      <div class="bot-diagnostic-body">
                        <div class="bot-diagnostic-item-title">{{ entry.title }}</div>
                        <div class="bot-diagnostic-item-desc">{{ entry.description }}</div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div v-if="item.type === 'wecom'" class="bot-section">
                <p class="bot-hint">
                  企业微信机器人模式通过 Webhook 直接接收与发送消息，无需常驻机器人进程。
                </p>
              </div>
            </div>

            <div class="card-footer">
              <button type="button" class="card-toggle" @click="toggleCardExpanded(item.id)">
                {{ isCardExpanded(item.id) ? '收起详情' : '展开详情' }}
              </button>
              <div class="card-actions">
                <label class="toggle-switch" :title="item.isActive ? '已启用' : '已禁用'">
                  <input type="checkbox" :checked="item.isActive" @change="toggleActive(item)" />
                  <span class="toggle-slider" />
                </label>
                <button class="btn-action" @click="openSendForm(item)">
                  发送消息
                </button>
                <button
                  class="btn-test"
                  :disabled="testingId === item.id"
                  @click="testIntegration(item)"
                >
                  <span v-if="testingId === item.id" class="spin" />
                  {{ testingId === item.id ? '测试中...' : '测试连接' }}
                </button>
                <button class="btn-icon" @click="openEditForm(item)" title="编辑">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5Z"/></svg>
                </button>
                <button class="btn-icon danger" @click="deleteIntegration(item.id)" title="删除">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <Teleport to="body">
      <div v-if="showSendForm" class="modal-backdrop" @click.self="cancelSendForm">
        <div class="modal dialog-wide">
          <div class="modal-header">
            <h3>发送平台消息</h3>
            <button class="modal-close" @click="cancelSendForm">✕</button>
          </div>
          <div class="modal-body">
            <div class="form-group">
              <label>消息类型</label>
              <UiNativeSelect
                v-model="sendForm.type"
                class="form-input"
                width="100%"
                min-width="100%"
                :options="sendTypeOptions"
              />
            </div>
            <div v-if="isFeishuAppSend || isDingTalkAppSend" class="form-group">
              <label class="label-with-help">
                <span>目标 ID</span>
                <button
                  v-if="isDingTalkAppSend"
                  type="button"
                  class="inline-help-trigger"
                  @click.stop="toggleDingTalkParamHelp('send-target')"
                >如何获取？</button>
              </label>
              <div v-if="isDingTalkAppSend && activeDingTalkParamHelp === 'send-target'" class="inline-help-bubble">
                <p>推荐先拿到 <code>chatId</code>，再转换成 <code>openConversationId</code>。</p>
                <p><a :href="dingTalkParamGuideLinks.jsapiExplorer" target="_blank" rel="noreferrer">JSAPI Explorer</a>：可在钉钉客户端上下文调试会话相关 JSAPI，拿到会话参数。</p>
                <p><a :href="dingTalkParamGuideLinks.openConversationId" target="_blank" rel="noreferrer">API Explorer：ChatIdToOpenConversationId</a>：将 <code>chatId</code> 转成 <code>openConversationId</code>。</p>
                <p><code>robotCode</code> 来自当前钉钉机器人/应用配置，应与此集成绑定的机器人保持一致。</p>
              </div>
              <input
                v-model="sendForm.targetId"
                class="form-input"
                :placeholder="isDingTalkAppSend ? '例如 openConversationId 或 sessionWebhook' : '例如 chat_id / open_id / user_id'"
              />
              <p v-if="isFeishuAppSend" class="form-inline-hint">
                飞书 App 模式下，图片和文件会走原生上传并发送到指定会话或用户。
              </p>
              <p v-if="isDingTalkAppSend" class="form-inline-hint">
                钉钉 App 模式下，优先复用集成配置里的默认目标；如果没有，才会自动带入最近一次会话 ID。
              </p>
            </div>
            <div v-if="isFeishuAppSend || isDingTalkAppSend" class="form-group">
              <label>目标类型</label>
              <UiNativeSelect
                v-model="sendForm.targetType"
                class="form-input"
                width="100%"
                min-width="100%"
                :options="sendTargetTypeOptions"
              />
            </div>
            <div v-if="isDingTalkAppSend && sendForm.targetType === 'open_conversation_id'" class="form-group">
              <label class="label-with-help">
                <span>Robot Code</span>
                <button
                  type="button"
                  class="inline-help-trigger"
                  @click.stop="toggleDingTalkParamHelp('send-robot')"
                >如何获取？</button>
              </label>
              <div v-if="activeDingTalkParamHelp === 'send-robot'" class="inline-help-bubble">
                <p><code>robotCode</code> 需要与当前钉钉机器人/应用配置一致。</p>
                <p>若你还没拿到会话参数，可先用 <a :href="dingTalkParamGuideLinks.jsapiExplorer" target="_blank" rel="noreferrer">JSAPI Explorer</a> 调试会话相关 JSAPI，再配合 <a :href="dingTalkParamGuideLinks.openConversationId" target="_blank" rel="noreferrer">ChatIdToOpenConversationId</a> 获取 <code>openConversationId</code>。</p>
              </div>
              <input v-model="sendForm.robotCode" class="form-input" placeholder="例如 dingxxxxxxxxxxxxxxxx" />
              <p class="form-inline-hint">
                钉钉 OpenAPI 向会话发送图片/文件时需要 `robotCode`；来自机器人双向会话的回复会自动透传。
              </p>
            </div>
            <p v-if="sendingIntegration?.type === 'feishu' && !isFeishuAppSend && (sendForm.type === 'image' || sendForm.type === 'file')" class="form-inline-hint">
              当前飞书为 Webhook 模式，图片/文件会降级为文本说明；如需真实渲染，请改用 App 凭证 + 目标 ID。
            </p>
            <p v-if="sendingIntegration?.type === 'dingtalk' && sendForm.type === 'image'" class="form-inline-hint">
              钉钉图片优先使用公网 URL；若当前集成配置了 AppKey / AppSecret，也支持自动上传后渲染图片。
            </p>
            <p v-if="sendingIntegration?.type === 'dingtalk' && sendForm.type === 'file'" class="form-inline-hint">
              钉钉文件现在支持 App/OpenAPI 原生发送；需提供 `openConversationId` + `robotCode`。若只给公网 URL，则会回退为文本链接。
            </p>
            <div v-if="sendForm.type !== 'text'" class="form-group">
              <label>标题 <span class="hint">（可选）</span></label>
              <input v-model="sendForm.title" class="form-input" placeholder="如：日报、说明、附件标题" />
            </div>
            <div class="form-group">
              <label>
                {{ sendForm.type === 'text' || sendForm.type === 'markdown' ? '消息内容' : '说明文字 / 附加说明' }}
              </label>
              <textarea
                v-model="sendForm.content"
                class="form-input form-textarea"
                :placeholder="sendForm.type === 'markdown' ? '支持 Markdown' : sendForm.type === 'text' ? '输入要发送的文本' : '可选，用于补充说明'"
              />
            </div>
            <div v-if="sendForm.type === 'image' || sendForm.type === 'file'" class="form-group">
              <label>远程 URL <span class="hint">（可选）</span></label>
              <input v-model="sendForm.url" class="form-input" placeholder="https://..." />
            </div>
            <div v-if="sendForm.type === 'image' || sendForm.type === 'file'" class="form-group">
              <label>本地文件 <span class="hint">（可选）</span></label>
              <div class="send-file-row">
                <input
                  :value="sendForm.filePath"
                  class="form-input"
                  placeholder="选择一个本地文件后会自动填充"
                  readonly
                />
                <button class="btn-secondary" @click="pickSendFile">选择文件</button>
              </div>
              <p v-if="sendForm.fileName" class="send-file-hint">
                已选择：{{ sendForm.fileName }}<span v-if="sendForm.mimeType"> · {{ sendForm.mimeType }}</span>
              </p>
            </div>
          </div>
          <div class="modal-footer">
            <button class="btn-secondary" @click="cancelSendForm">取消</button>
            <button class="btn-primary" :disabled="!!testingId" @click="submitSendForm">
              {{ testingId ? '发送中...' : '立即发送' }}
            </button>
          </div>
        </div>
      </div>
    </Teleport>

    <Teleport to="body">
      <div v-if="showForm" class="modal-backdrop" @click.self="cancelForm">
        <div class="modal dialog-wide">
          <div class="modal-header">
            <h3>{{ editingId ? '编辑集成' : '新增集成' }}</h3>
            <button class="modal-close" @click="cancelForm">✕</button>
          </div>
          <div class="modal-body">
            <div class="form-group">
              <label>平台类型</label>
              <UiNativeSelect
                v-model="form.type"
                class="form-input"
                width="100%"
                min-width="100%"
                :options="integrationTypeOptions"
              />
            </div>
            <div class="form-group">
              <label>集成名称</label>
              <input v-model="form.name" class="form-input" placeholder="例：团队通知机器人" />
            </div>
            <div class="form-group">
              <label>{{ form.type === 'dingtalk' ? 'App Key / Client ID' : form.type === 'feishu' ? 'App ID' : 'Webhook URL' }}</label>
              <input
                v-model="form.webhookUrl"
                class="form-input"
                :placeholder="form.type === 'dingtalk' ? '双向机器人请填 AppKey；如果你填的是 https://...，那只是推送 Webhook' : form.type === 'feishu' ? '双向机器人请填 App ID；如果你填的是 https://...，那只是推送 Webhook' : form.type === 'wecom' ? 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=...' : 'Webhook URL'"
              />
            </div>
            <p v-if="form.type === 'dingtalk' || form.type === 'feishu'" class="form-inline-hint">
              双向机器人模式下，这里要填应用凭证标识，不是群机器人 webhook；主动推送消息使用下方的“推送 Webhook URL”。
            </p>
            <div class="form-group">
              <label>
                密钥 / Secret
                <span v-if="form.type !== 'dingtalk' && form.type !== 'feishu'" class="hint">（可选）</span>
              </label>
              <input
                v-model="form.secret"
                type="password"
                class="form-input"
                :placeholder="form.type === 'dingtalk' || form.type === 'feishu' ? '必填' : 'SEC...'"
              />
            </div>
            <p v-if="form.type === 'wecom'" class="form-inline-hint">
              企业微信机器人模式只需要 Webhook URL；如果你的机器人开启了安全设置，可再填写密钥。
            </p>
            <div v-if="form.type === 'dingtalk' || form.type === 'feishu'" class="form-group">
              <label>
                推送 Webhook URL
                <span class="hint">（可选，用于主动推送文本、图片、文档等内容）</span>
              </label>
              <input
                v-model="form.outboundUrl"
                class="form-input"
                :placeholder="form.type === 'dingtalk' ? 'https://oapi.dingtalk.com/robot/send?access_token=...' : 'https://open.feishu.cn/open-apis/bot/v2/hook/...'"
              />
            </div>
            <div v-if="supportsDefaultPushConfig" class="form-group">
              <label>
                默认目标类型
                <span class="hint">（Chat 的 `send_message` 可直接复用）</span>
              </label>
              <UiNativeSelect
                v-model="form.defaultTargetType"
                class="form-input"
                width="100%"
                min-width="100%"
                :options="configTargetTypeOptions"
              />
            </div>
            <div v-if="supportsDefaultPushConfig" class="form-group">
              <label v-if="form.type !== 'dingtalk'">
                默认目标 ID
                <span class="hint">（可选）</span>
              </label>
              <label v-else class="label-with-help">
                <span>
                  默认目标 ID
                  <span class="hint">（可选，建议保存用于 Chat 直发）</span>
                </span>
                <button
                  type="button"
                  class="inline-help-trigger"
                  @click.stop="toggleDingTalkParamHelp('config-target')"
                >如何获取？</button>
              </label>
              <div v-if="form.type === 'dingtalk' && activeDingTalkParamHelp === 'config-target'" class="inline-help-bubble">
                <p>推荐先通过 <a :href="dingTalkParamGuideLinks.jsapiExplorer" target="_blank" rel="noreferrer">JSAPI Explorer</a> 获取会话参数，再用 <a :href="dingTalkParamGuideLinks.openConversationId" target="_blank" rel="noreferrer">ChatIdToOpenConversationId</a> 把 <code>chatId</code> 转成 <code>openConversationId</code>。</p>
                <p>如果你选的是 <code>session_webhook</code>，则这里直接填写完整的会话 webhook 地址即可。</p>
              </div>
              <input
                v-model="form.defaultTargetId"
                class="form-input"
                :placeholder="form.type === 'dingtalk' ? (form.defaultTargetType === 'session_webhook' ? '例如 https://...sessionWebhook...' : '例如 openConversationId') : '例如 chat_id / open_id / user_id'"
              />
              <p class="form-inline-hint">
                保存后，Chat 中的 `send_message` 在未传 `target_id` / `target_type` 时会默认复用这里的目标，图片和文件也会优先直发到该会话。
              </p>
              <p v-if="form.type === 'feishu'" class="form-inline-hint">
                飞书若要真实渲染图片/文件，请配合 App ID + App Secret 使用，而不是仅配置纯 Webhook URL。
              </p>
            </div>
            <div v-if="form.type === 'dingtalk'" class="form-group">
              <label class="label-with-help">
                <span>
                  Robot Code
                  <span class="hint">（可选，App/OpenAPI 发图片、文件到会话时建议填写）</span>
                </span>
                <button
                  type="button"
                  class="inline-help-trigger"
                  @click.stop="toggleDingTalkParamHelp('config-robot')"
                >如何获取？</button>
              </label>
              <div v-if="activeDingTalkParamHelp === 'config-robot'" class="inline-help-bubble">
                <p>常用链路是先通过 <a :href="dingTalkParamGuideLinks.jsapiExplorer" target="_blank" rel="noreferrer">JSAPI Explorer</a> 获取会话参数，再用 <a :href="dingTalkParamGuideLinks.openConversationId" target="_blank" rel="noreferrer">ChatIdToOpenConversationId</a> 转出 <code>openConversationId</code>。</p>
                <p><code>robotCode</code> 本身来自当前钉钉机器人/应用配置页，建议在这里保存一次，后续手动发送和双向回复都会默认复用。</p>
              </div>
              <input
                v-model="form.robotCode"
                class="form-input"
                placeholder="例如 dingxxxxxxxxxxxxxxxx"
              />
              <p class="form-inline-hint">
                保存后，钉钉双向对话回复和手动发送会默认复用这个 `robotCode`。
              </p>
            </div>
            <div class="form-group">
              <label>关联 Agent <span class="hint">（可选，发消息时调用此 Agent）</span></label>
              <UiNativeSelect
                v-model="form.agentId"
                class="form-input"
                width="100%"
                min-width="100%"
                :options="agentSelectOptions"
              />
            </div>
          </div>
          <div class="modal-footer">
            <button class="btn-secondary" @click="cancelForm">取消</button>
            <button class="btn-primary" @click="saveIntegration" :disabled="!form.name || !form.webhookUrl">
              {{ editingId ? '更新' : '添加' }}
            </button>
          </div>
        </div>
      </div>
    </Teleport>

    <Teleport to="body">
      <div v-if="showMcpForm" class="modal-backdrop" @click.self="cancelMcpForm">
        <div class="modal dialog-wide">
          <div class="modal-header">
            <h3>安装 MCP</h3>
            <button class="modal-close" @click="cancelMcpForm">✕</button>
          </div>
          <div class="modal-body">
            <div class="form-group">
              <label>接入方式</label>
              <UiNativeSelect
                v-model="mcpForm.sourceType"
                class="form-input"
                width="100%"
                min-width="100%"
                :options="mcpSourceTypeOptions"
              />
            </div>
            <div class="form-group">
              <label>MCP 名称</label>
              <input v-model="mcpForm.name" class="form-input" placeholder="例：Filesystem MCP" />
            </div>
            <div class="form-group">
              <label>描述 <span class="hint">（可选）</span></label>
              <input v-model="mcpForm.description" class="form-input" placeholder="简要说明此 MCP 的用途" />
            </div>
            <div v-if="mcpForm.sourceType === 'npm'" class="form-group">
              <label>NPM 包名</label>
              <input v-model="mcpForm.packageName" class="form-input" placeholder="例：@modelcontextprotocol/server-filesystem" />
            </div>
            <div v-else class="form-group">
              <label>启动命令</label>
              <input v-model="mcpForm.command" class="form-input" placeholder="例：uvx / npx / node" />
            </div>
            <div class="form-group">
              <label>启动参数 <span class="hint">（每行一个，可选）</span></label>
              <textarea v-model="mcpForm.argsText" class="form-input form-textarea" placeholder="D:/workspace&#10;--read-only" />
            </div>
            <div class="form-group">
              <label>环境变量 <span class="hint">（每行 KEY=VALUE，可选）</span></label>
              <textarea v-model="mcpForm.envText" class="form-input form-textarea" placeholder="API_KEY=xxx&#10;BASE_URL=https://..." />
            </div>
          </div>
          <div class="modal-footer">
            <button class="btn-secondary" @click="cancelMcpForm">取消</button>
            <button class="btn-primary" :disabled="mcpSubmitting" @click="saveMcpServer">
              {{ mcpSubmitting ? '安装中...' : '安装并注入 Chat' }}
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.integration-view {
  --apple-glass-bg: linear-gradient(180deg, color-mix(in srgb, var(--surface-card-strong) 97%, rgba(255, 255, 255, 0.4) 3%) 0%, color-mix(in srgb, var(--surface-card-muted) 92%, transparent) 100%);
  --apple-glass-bg-strong: linear-gradient(180deg, color-mix(in srgb, var(--surface-card-strong) 99%, rgba(255, 255, 255, 0.55) 1%) 0%, color-mix(in srgb, var(--surface-card) 94%, transparent) 100%);
  --apple-glass-border: color-mix(in srgb, white 36%, var(--border-float) 64%);
  --apple-glass-highlight: linear-gradient(180deg, rgba(255, 255, 255, 0.52) 0%, rgba(255, 255, 255, 0.12) 22%, rgba(255, 255, 255, 0) 48%);
  --apple-glass-shadow: 0 18px 44px rgba(var(--color-shadow-rgb), 0.12);
  --integration-card-height: 360px;
  padding: 26px 28px 34px;
  max-width: var(--page-max-width);
  margin: 0 auto;
}

.integration-hero,
.section-block,
.overview-card,
.metric-card,
.int-card,
.mcp-card,
.state-panel {
  position: relative;
  overflow: hidden;
  border-color: var(--apple-glass-border) !important;
  background: var(--apple-glass-bg) !important;
  box-shadow: var(--apple-glass-shadow) !important;
  backdrop-filter: blur(26px) saturate(150%);
  -webkit-backdrop-filter: blur(26px) saturate(150%);
}

.integration-hero::before,
.section-block::before,
.overview-card::before,
.metric-card::before,
.int-card::before,
.mcp-card::before,
.state-panel::before {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: var(--apple-glass-highlight);
  pointer-events: none;
  z-index: 0;
}

.integration-hero::after,
.section-block::after,
.overview-card::after,
.metric-card::after,
.int-card::after,
.mcp-card::after,
.state-panel::after {
  content: '';
  position: absolute;
  inset: auto -18% -28% 48%;
  height: 58%;
  border-radius: 50%;
  background: radial-gradient(circle, color-mix(in srgb, white 52%, var(--color-primary) 48%) 0%, rgba(255, 255, 255, 0) 70%);
  opacity: 0.12;
  pointer-events: none;
  filter: blur(22px);
  z-index: 0;
}

.integration-hero > *,
.section-block > *,
.overview-card > *,
.metric-card > *,
.int-card > *,
.mcp-card > *,
.state-panel > * {
  position: relative;
  z-index: 1;
}

.integration-hero::before {
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.16) 0%, rgba(255, 255, 255, 0.02) 26%, rgba(255, 255, 255, 0) 56%);
}

.integration-hero::after {
  opacity: 0.06;
  filter: blur(18px);
}

.view-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  margin-bottom: 24px;
  gap: 16px;
}

.view-title {
  font-size: clamp(24px, 3vw, 34px);
  line-height: 1.15;
  font-weight: 700;
  color: var(--color-text);
  margin: 0;
}

.view-desc {
  margin-top: 2px;
  max-width: 720px;
  font-size: 14px;
  line-height: 1.7;
  color: var(--color-text-secondary);
}

.section-block {
  margin-bottom: 24px;
  padding: 18px;
  border: 1px solid var(--color-border);
  border-radius: 14px;
  background: var(--color-bg-secondary);
}

.section-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 14px;
}

.section-title {
  margin: 0 0 4px;
  font-size: 16px;
  font-weight: 700;
  color: var(--color-text);
}

.section-desc {
  margin: 0;
  font-size: 12px;
  color: var(--color-text-muted);
  line-height: 1.5;
}

.send-file-row {
  display: flex;
  gap: 10px;
}

.send-file-row .form-input {
  flex: 1;
}

.send-file-hint {
  margin: 8px 0 0;
  font-size: 12px;
  color: var(--color-text-secondary);
}

.mcp-empty {
  font-size: 12px;
  color: var(--color-text-muted);
  line-height: 1.6;
}

.mcp-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 14px;
}

.mcp-card {
  padding: 14px;
  border-radius: 12px;
  border: 1px solid var(--color-border);
  background: var(--color-bg);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.mcp-description {
  font-size: 12px;
  color: var(--color-text-secondary);
  line-height: 1.5;
}

.mcp-error {
  font-size: 12px;
  color: var(--color-danger);
  line-height: 1.5;
}

.mcp-tools {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.tool-chip {
  display: inline-flex;
  align-items: center;
  padding: 4px 8px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--color-primary) 10%, transparent);
  color: var(--color-primary);
  font-size: 11px;
  line-height: 1.2;
}

.btn-primary {
  padding: 8px 16px;
  border-radius: 8px;
  background: var(--color-primary);
  color: #fff;
  font-size: 13px;
  font-weight: 500;
  border: none;
  cursor: pointer;
  white-space: nowrap;
}
.btn-primary:hover { background: var(--color-primary-hover); }
.btn-primary:disabled { opacity: 0.5; cursor: not-allowed; }

.btn-secondary {
  padding: 8px 16px;
  border-radius: 8px;
  background: var(--color-bg-secondary);
  color: var(--color-text);
  border: 1px solid var(--color-border);
  cursor: pointer;
  font-size: 13px;
}

.loading-hint { text-align: center; padding: 40px; color: var(--color-text-muted); }

.empty-state {
  text-align: center;
  padding: 60px 24px;
}
.empty-text { font-size: 16px; color: var(--color-text-secondary); margin-bottom: 16px; }

/* Cards grid */
.cards-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 16px;
  align-items: start;
}

.int-card {
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border);
  border-radius: 12px;
  overflow: hidden;
  transition: border-color 0.2s;
}

.int-card:hover { border-color: var(--color-primary); }
.int-card.inactive { opacity: 0.65; }

.card-brand {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  color: #fff;
}

.brand-abbr {
  font-size: 13px;
  font-weight: 700;
  width: 28px;
  height: 28px;
  border-radius: 6px;
  background: rgba(255,255,255,0.2);
  display: flex;
  align-items: center;
  justify-content: center;
}

.brand-name {
  font-size: 14px;
  font-weight: 600;
}

.card-body {
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.card-name-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.card-name {
  font-size: 14px;
  font-weight: 600;
  color: var(--color-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Status indicator dot */
.status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
}
.status-dot.ok { background: #22c55e; box-shadow: 0 0 4px #22c55e; }
.status-dot.err { background: var(--color-danger); box-shadow: 0 0 4px var(--color-danger); }
.status-dot.none { background: var(--color-text-muted); }

.card-url {
  font-size: 11px;
  color: var(--color-text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.card-agent {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: var(--color-primary);
}

.card-tested {
  font-size: 10px;
  color: var(--color-text-muted);
}

/* ---- Bot section ---- */
.bot-section {
  margin-top: 4px;
  padding-top: 8px;
  border-top: 1px solid var(--apple-glass-border);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.bot-status-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.bot-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
}
.bot-dot.running { background: #22c55e; box-shadow: 0 0 5px #22c55e; animation: pulse 1.5s infinite; }
.bot-dot.connecting { background: var(--color-warning); animation: pulse 0.8s infinite; }
.bot-dot.error { background: var(--color-danger); }
.bot-dot.stopped { background: var(--color-text-muted); }

@keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.4; } }

.bot-status-text {
  font-size: 12px;
  font-weight: 600;
  color: var(--color-text-secondary);
}

.bot-heartbeat {
  font-size: 10px;
  color: var(--color-text-muted);
  margin-left: auto;
}

.bot-actions { display: flex; gap: 6px; }

.btn-bot-start {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 5px 12px;
  border-radius: 7px;
  background: #22c55e;
  color: #fff;
  font-size: 12px;
  font-weight: 500;
  border: none;
  cursor: pointer;
}
.btn-bot-start:hover { background: #16a34a; }

.btn-bot-stop {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 5px 12px;
  border-radius: 7px;
  background: var(--color-bg-tertiary);
  color: var(--color-text-secondary);
  font-size: 12px;
  border: 1px solid var(--color-border);
  cursor: pointer;
}
.btn-bot-stop:hover { background: rgba(239,68,68,0.1); color: #dc2626; border-color: rgba(239,68,68,0.3); }

.bot-hint {
  font-size: 10px;
  color: var(--color-text-muted);
  line-height: 1.4;
}

.bot-diagnostic {
  margin-top: 6px;
  padding: 10px;
  border-radius: 10px;
  border: 1px solid var(--apple-glass-border);
  background: var(--apple-glass-bg);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.24);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.bot-diagnostic-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}

.bot-diagnostic-meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.bot-diagnostic-title {
  font-size: 11px;
  font-weight: 600;
  color: var(--color-text-secondary);
}

.bot-diagnostic-summary {
  font-size: 10px;
  color: var(--color-text-muted);
}

.bot-diagnostic-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  justify-content: flex-end;
}

.bot-diagnostic-action,
.bot-diagnostic-copy {
  padding: 4px 8px;
  border-radius: 999px;
  border: 1px solid var(--apple-glass-border);
  background: color-mix(in srgb, var(--surface-card-strong) 92%, rgba(255, 255, 255, 0.4) 8%);
  color: var(--color-text-secondary);
  font-size: 10px;
  cursor: pointer;
}

.bot-diagnostic-action.primary {
  border-color: color-mix(in srgb, var(--color-primary) 40%, var(--apple-glass-border));
  color: var(--color-primary);
}

.bot-diagnostic-action:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.bot-diagnostic-action:hover:not(:disabled),
.bot-diagnostic-copy:hover {
  border-color: var(--color-primary);
  color: var(--color-primary);
}

.bot-diagnostic-empty,
.bot-diagnostic-collapsed {
  margin: 0;
  font-size: 10px;
  color: var(--color-text-muted);
  line-height: 1.45;
}

.bot-diagnostic-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.bot-diagnostic-item {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 8px;
  border-radius: 8px;
  border: 1px solid color-mix(in srgb, var(--border-float) 70%, transparent);
  background: color-mix(in srgb, var(--surface-card-strong) 92%, transparent);
}

.bot-diagnostic-item.ok {
  border-color: color-mix(in srgb, #22c55e 24%, transparent);
}

.bot-diagnostic-item.warning {
  border-color: color-mix(in srgb, var(--color-warning) 26%, transparent);
}

.bot-diagnostic-item.error {
  border-color: color-mix(in srgb, var(--color-danger) 28%, transparent);
}

.bot-diagnostic-badge {
  min-width: 34px;
  padding: 2px 6px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 600;
  text-align: center;
  line-height: 1.4;
}

.bot-diagnostic-badge.ok {
  background: rgba(34, 197, 94, 0.14);
  color: #15803d;
}

.bot-diagnostic-badge.warning {
  background: rgba(245, 158, 11, 0.16);
  color: #b45309;
}

.bot-diagnostic-badge.error {
  background: rgba(239, 68, 68, 0.14);
  color: #b91c1c;
}

.bot-diagnostic-body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.bot-diagnostic-item-title {
  font-size: 11px;
  font-weight: 600;
  color: var(--color-text);
}

.bot-diagnostic-item-desc {
  font-size: 10px;
  color: var(--color-text-muted);
  line-height: 1.45;
}

.card-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 4px;
}

/* Toggle switch */
.toggle-switch {
  position: relative;
  display: inline-flex;
  align-items: center;
  cursor: pointer;
}

.toggle-switch input { display: none; }

.toggle-slider {
  width: 32px;
  height: 18px;
  background: var(--color-border);
  border-radius: 9px;
  transition: background 0.2s;
  position: relative;
}

.toggle-slider::after {
  content: '';
  position: absolute;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: #fff;
  top: 3px;
  left: 3px;
  transition: transform 0.2s;
}

.toggle-switch input:checked + .toggle-slider {
  background: var(--color-primary);
}
.toggle-switch input:checked + .toggle-slider::after {
  transform: translateX(14px);
}

.btn-test {
  display: flex;
  align-items: center;
  gap: 4px;
  flex: 1;
  justify-content: center;
  padding: 5px 10px;
  border-radius: 7px;
  background: var(--color-bg-tertiary);
  color: var(--color-text);
  font-size: 12px;
  border: 1px solid var(--color-border);
  cursor: pointer;
}
.btn-test:hover { border-color: var(--color-primary); color: var(--color-primary); }
.btn-test:disabled { opacity: 0.5; cursor: not-allowed; }

.btn-icon {
  width: 30px;
  height: 30px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 7px;
  background: var(--color-bg-tertiary);
  color: var(--color-text-secondary);
  border: none;
  cursor: pointer;
}
.btn-icon:hover { background: var(--color-border); }
.btn-icon.danger:hover { background: rgba(239,68,68,0.1); color: #dc2626; }

.spin {
  display: inline-block;
  width: 10px;
  height: 10px;
  border: 2px solid rgba(0,0,0,0.2);
  border-top-color: var(--color-primary);
  border-radius: 50%;
  animation: spin 0.7s linear infinite;
}
[data-theme='dark'] .spin { border-color: rgba(255,255,255,0.15); border-top-color: var(--color-primary); }

@keyframes spin { to { transform: rotate(360deg); } }

/* Modal */
.modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(0,0,0,0.5);
  z-index: 500;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
}

.modal {
  background: var(--color-bg);
  border: 1px solid var(--color-border);
  border-radius: 14px;
  width: 100%;
  max-width: 480px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 20px;
  border-bottom: 1px solid var(--color-border);
}

.modal-header h3 { font-size: 15px; font-weight: 600; }

.modal-close {
  width: 28px;
  height: 28px;
  border-radius: 6px;
  background: transparent;
  border: none;
  cursor: pointer;
  color: var(--color-text-muted);
  font-size: 13px;
}

.modal-body {
  padding: 16px 20px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.form-group label {
  font-size: 12px;
  font-weight: 500;
  color: var(--color-text-secondary);
}

.hint { font-weight: 400; color: var(--color-text-muted); }

.label-with-help {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.inline-help-trigger {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--color-primary);
  font-size: 12px;
  cursor: pointer;
}

.inline-help-trigger:hover {
  text-decoration: underline;
}

.inline-help-bubble {
  margin: 8px 0 10px;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid color-mix(in srgb, var(--color-primary) 24%, var(--color-border) 76%);
  background: color-mix(in srgb, var(--color-primary) 8%, var(--color-bg-secondary) 92%);
  color: var(--color-text-secondary);
  font-size: 12px;
  line-height: 1.6;
}

.inline-help-bubble p {
  margin: 0;
}

.inline-help-bubble p + p {
  margin-top: 6px;
}

.inline-help-bubble a {
  color: var(--color-primary);
}

.inline-help-bubble code {
  font-family: 'SF Mono', 'Cascadia Code', Consolas, monospace;
  font-size: 11px;
}

.form-inline-hint {
  margin: -2px 0 2px;
  font-size: 12px;
  color: var(--color-text-muted);
  line-height: 1.45;
}

.form-input {
  padding: 7px 10px;
  border-radius: 7px;
  border: 1px solid var(--color-border);
  background: var(--color-bg-secondary);
  color: var(--color-text);
  font-size: 13px;
}

.form-textarea {
  min-height: 92px;
  resize: vertical;
  font-family: inherit;
}

.modal-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding: 12px 20px;
  border-top: 1px solid var(--color-border);
}

.integration-view {
  min-height: 100%;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.integration-hero {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(320px, 1fr);
  gap: 20px;
  padding: 24px 26px;
  border-radius: 28px;
  border: 1px solid color-mix(in srgb, var(--color-border) 82%, transparent) !important;
  background:
    radial-gradient(circle at top right, color-mix(in srgb, var(--color-primary) 14%, transparent) 0%, transparent 32%),
    linear-gradient(145deg, color-mix(in srgb, var(--color-bg-secondary) 96%, white 4%) 0%, color-mix(in srgb, var(--color-bg-secondary) 92%, var(--color-primary-light) 8%) 100%) !important;
  box-shadow: 0 20px 44px color-mix(in srgb, var(--color-shadow-rgb) 14%, transparent) !important;
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
}

.hero-copy {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.hero-heading-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.hero-heading-copy {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.hero-health-summary {
  display: inline-flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
  min-width: 120px;
}

.hero-health-caption {
  font-size: 12px;
  color: var(--color-text-muted);
  white-space: nowrap;
}

.health-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 88px;
  min-height: 34px;
  padding: 0 14px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, white 34%, var(--border-float) 66%);
  background: color-mix(in srgb, var(--surface-card-strong) 90%, rgba(255, 255, 255, 0.36) 10%);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.52),
    0 8px 20px rgba(var(--color-shadow-rgb), 0.08);
  color: var(--color-text-secondary);
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.04em;
}

.health-pill.is-healthy {
  border-color: color-mix(in srgb, var(--color-success) 24%, var(--border-float));
  background: color-mix(in srgb, var(--color-success) 10%, var(--surface-card-strong));
  color: var(--color-success);
}

.health-pill.is-attention {
  border-color: color-mix(in srgb, var(--color-warning) 28%, var(--border-float));
  background: color-mix(in srgb, var(--color-warning) 12%, var(--surface-card-strong));
  color: var(--color-warning);
}

.health-pill.is-critical {
  border-color: color-mix(in srgb, var(--color-danger) 28%, var(--border-float));
  background: color-mix(in srgb, var(--color-danger) 10%, var(--surface-card-strong));
  color: var(--color-danger);
}

.hero-overview-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
}

.overview-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-height: 152px;
  padding: 18px 20px;
  border-radius: 24px;
  background: var(--apple-glass-bg-strong) !important;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.46),
    0 14px 30px rgba(var(--color-shadow-rgb), 0.08) !important;
}

.overview-card--health {
  grid-column: 1 / -1;
  min-height: auto;
  padding: 22px 24px;
}

.overview-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.overview-label {
  font-size: 12px;
  font-weight: 700;
  color: var(--color-text-muted);
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.overview-inline-tag {
  display: inline-flex;
  align-items: center;
  min-height: 28px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, white 30%, var(--border-float) 70%);
  background: color-mix(in srgb, var(--surface-card-strong) 88%, rgba(255, 255, 255, 0.42) 12%);
  color: color-mix(in srgb, var(--color-primary) 72%, var(--color-text) 28%);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.45);
  font-size: 11px;
  font-weight: 700;
  white-space: nowrap;
}

.overview-highlight {
  color: var(--color-text);
  font-size: clamp(22px, 2.4vw, 30px);
  line-height: 1.16;
  letter-spacing: -0.03em;
}

.overview-desc {
  margin: 0;
  color: var(--color-text-secondary);
  font-size: 13px;
  line-height: 1.65;
}

.overview-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.signal-chip {
  display: inline-flex;
  align-items: center;
  min-height: 28px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, white 32%, var(--border-float) 68%);
  background: color-mix(in srgb, var(--surface-card) 88%, rgba(255, 255, 255, 0.36) 12%);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.42);
  color: var(--color-text-secondary);
  font-size: 11px;
  font-weight: 600;
}

.overview-value {
  color: var(--color-text);
  font-size: 18px;
  font-weight: 720;
  letter-spacing: -0.02em;
}

.overview-progress {
  position: relative;
  overflow: hidden;
  width: 100%;
  height: 6px;
  margin-top: auto;
  border-radius: 999px;
  background: color-mix(in srgb, var(--color-primary) 10%, rgba(255, 255, 255, 0.4));
  box-shadow: inset 0 1px 2px rgba(var(--color-shadow-rgb), 0.08);
}

.overview-progress.is-success {
  background: color-mix(in srgb, var(--color-success) 8%, var(--surface-card));
}

.overview-progress.is-warm {
  background: color-mix(in srgb, var(--color-warning) 10%, var(--surface-card));
}

.overview-progress-fill {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, color-mix(in srgb, var(--color-primary) 84%, white 16%) 0%, var(--color-primary) 100%);
  box-shadow: 0 0 18px color-mix(in srgb, var(--color-primary) 22%, transparent);
}

.overview-progress.is-success .overview-progress-fill {
  background: linear-gradient(90deg, color-mix(in srgb, var(--color-success) 82%, white 18%) 0%, var(--color-success) 100%);
}

.overview-progress.is-warm .overview-progress-fill {
  background: linear-gradient(90deg, color-mix(in srgb, var(--color-warning) 82%, white 18%) 0%, var(--color-warning) 100%);
}

.hero-kicker {
  display: inline-flex;
  align-items: center;
  width: fit-content;
  padding: 6px 10px;
  margin-bottom: 2px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--color-primary) 10%, transparent);
  color: var(--color-primary);
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.hero-actions,
.section-actions,
.state-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
}

.hero-actions {
  margin-top: 10px;
}

.hero-metrics {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}

.metric-card {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 10px;
  min-height: 142px;
  padding: 18px 20px;
  border-radius: 24px;
  background: var(--apple-glass-bg-strong) !important;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.46),
    0 14px 30px rgba(var(--color-shadow-rgb), 0.08) !important;
}

.metric-label {
  color: var(--color-text-muted);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.metric-value {
  color: var(--color-text);
  font-size: clamp(30px, 2.8vw, 40px);
  line-height: 0.95;
  letter-spacing: -0.04em;
}

.metric-desc {
  color: var(--color-text-secondary);
  font-size: 12px;
  line-height: 1.65;
}

.section-block {
  display: flex;
  flex-direction: column;
  gap: 20px;
  padding: 24px;
  border-radius: 28px;
}

.section-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.section-copy {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-width: 760px;
}

.section-kicker {
  display: inline-flex;
  align-items: center;
  width: fit-content;
  padding: 5px 10px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--color-primary) 10%, transparent);
  color: var(--color-primary);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.section-title {
  margin: 0;
  color: var(--color-text);
  font-size: 22px;
  font-weight: 700;
}

.section-desc {
  margin: 0;
  color: var(--color-text-secondary);
  font-size: 13px;
  line-height: 1.7;
}

.state-panel {
  display: flex;
  min-height: 220px;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  border-radius: 24px;
  border: 1px solid color-mix(in srgb, white 30%, var(--border-float) 70%);
  background: var(--apple-glass-bg-strong) !important;
  text-align: center;
  padding: 24px;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.48),
    0 14px 28px rgba(var(--color-shadow-rgb), 0.08) !important;
}

.empty-panel {
  background: linear-gradient(180deg, color-mix(in srgb, var(--surface-card-strong) 96%, transparent) 0%, color-mix(in srgb, var(--surface-card-muted) 92%, transparent) 100%);
}

.state-title {
  color: var(--color-text);
  font-size: 18px;
  font-weight: 700;
}

.state-desc {
  max-width: 540px;
  color: var(--color-text-secondary);
  font-size: 13px;
  line-height: 1.7;
}

.integration-grid,
.mcp-grid {
  gap: 16px;
}

.int-card,
.mcp-card {
  border-radius: 28px;
  overflow: hidden;
  background: var(--apple-glass-bg-strong) !important;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.44),
    0 16px 34px rgba(var(--color-shadow-rgb), 0.08) !important;
}

.int-card {
  height: var(--integration-card-height);
  display: flex;
  flex-direction: column;
}

.int-card.is-expanded {
  height: auto;
}

.card-body {
  display: flex;
  flex-direction: column;
  gap: 10px;
  height: 100%;
  min-height: 0;
}

.card-content {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 10px;
  flex: 1;
  min-height: 0;
  overflow: hidden;
}

.card-content.is-clamped::after {
  content: '';
  position: absolute;
  inset: auto 0 0;
  height: 36px;
  background: linear-gradient(180deg, rgba(255, 255, 255, 0) 0%, var(--apple-glass-bg-strong) 100%);
  pointer-events: none;
}

.int-card.is-expanded .card-content {
  overflow: visible;
}

.int-card.is-expanded .card-content::after {
  display: none;
}

.card-footer {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 2px;
}

.card-toggle {
  align-self: flex-end;
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--border-float) 70%, transparent);
  background: color-mix(in srgb, var(--surface-card-strong) 92%, rgba(255, 255, 255, 0.4) 8%);
  color: var(--color-text-secondary);
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}

.card-toggle:hover {
  border-color: color-mix(in srgb, var(--color-primary) 26%, var(--border-float));
  color: var(--color-primary);
}

.card-brand {
  position: relative;
  margin: 10px 10px 0;
  padding: 12px 14px;
  border-radius: 18px;
  border: 1px solid color-mix(in srgb, white 26%, transparent);
  background:
    linear-gradient(135deg, color-mix(in srgb, var(--brand-color, var(--color-primary)) 58%, white 42%) 0%, color-mix(in srgb, var(--brand-color, var(--color-primary)) 82%, rgba(255, 255, 255, 0.12) 18%) 100%);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.34),
    0 10px 20px color-mix(in srgb, var(--brand-color, var(--color-primary)) 14%, transparent);
}

.card-brand::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.34) 0%, rgba(255, 255, 255, 0.08) 34%, rgba(255, 255, 255, 0) 58%);
  pointer-events: none;
}

.mcp-description {
  color: var(--color-text-secondary);
  font-size: 12px;
  line-height: 1.6;
}

.mcp-error {
  padding: 10px 12px;
  border-radius: 14px;
  border: 1px solid color-mix(in srgb, white 20%, var(--color-danger) 80%);
  background: color-mix(in srgb, var(--color-danger) 10%, rgba(255, 255, 255, 0.24));
  color: var(--color-danger);
  font-size: 12px;
  line-height: 1.6;
}

.tool-chip {
  display: inline-flex;
  align-items: center;
  min-height: 28px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, white 28%, var(--border-float) 72%);
  background: color-mix(in srgb, var(--surface-card-strong) 90%, rgba(255, 255, 255, 0.32) 10%);
  color: color-mix(in srgb, var(--color-primary) 72%, var(--color-text) 28%);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.42);
  font-size: 11px;
  font-weight: 700;
}

@media (max-width: 1100px) {
  .integration-hero {
    grid-template-columns: 1fr;
  }

  .hero-health-summary {
    align-items: flex-start;
  }
}

@media (max-width: 860px) {
  .integration-view {
    padding: 20px 16px 24px;
    --integration-card-height: 340px;
  }

  .integration-hero {
    padding: 20px;
    border-radius: 24px;
  }
}

@media (max-width: 720px) {
  .integration-view {
    --integration-card-height: 320px;
  }

  .hero-heading-row {
    flex-direction: column;
  }

  .hero-overview-grid {
    grid-template-columns: 1fr;
  }

  .hero-metrics {
    grid-template-columns: 1fr;
  }

  .section-block {
    padding: 18px;
  }
}

[data-theme='dark'] .integration-view {
  --apple-glass-bg: linear-gradient(180deg, color-mix(in srgb, var(--surface-card-strong) 95%, rgba(255, 255, 255, 0.04) 5%) 0%, color-mix(in srgb, var(--surface-card-muted) 98%, rgba(0, 0, 0, 0.1) 2%) 100%);
  --apple-glass-bg-strong: linear-gradient(180deg, color-mix(in srgb, var(--surface-card-strong) 94%, rgba(255, 255, 255, 0.04) 6%) 0%, color-mix(in srgb, var(--surface-card-muted) 98%, rgba(0, 0, 0, 0.14) 2%) 100%);
  --apple-glass-border: var(--border-float);
  --apple-glass-highlight: linear-gradient(180deg, rgba(255, 255, 255, 0.06) 0%, rgba(255, 255, 255, 0.02) 24%, rgba(255, 255, 255, 0) 50%);
  --apple-glass-shadow: var(--shadow-card-soft);
}

[data-theme='dark'] .integration-hero,
[data-theme='dark'] .section-block,
[data-theme='dark'] .overview-card,
[data-theme='dark'] .metric-card,
[data-theme='dark'] .int-card,
[data-theme='dark'] .mcp-card,
[data-theme='dark'] .state-panel,
[data-theme='dark'] .modal {
  border-color: var(--border-float) !important;
  background: var(--apple-glass-bg-strong) !important;
  box-shadow: var(--shadow-card-soft) !important;
}

[data-theme='dark'] .integration-hero::after,
[data-theme='dark'] .section-block::after,
[data-theme='dark'] .overview-card::after,
[data-theme='dark'] .metric-card::after,
[data-theme='dark'] .int-card::after,
[data-theme='dark'] .mcp-card::after,
[data-theme='dark'] .state-panel::after {
  opacity: 0.08;
}

[data-theme='dark'] .overview-card,
[data-theme='dark'] .metric-card,
[data-theme='dark'] .tool-chip,
[data-theme='dark'] .signal-chip,
[data-theme='dark'] .panel-badge {
  border-color: var(--border-float);
}

[data-theme='dark'] .card-brand {
  border-color: color-mix(in srgb, var(--brand-color, var(--color-primary)) 22%, var(--border-float));
  background: linear-gradient(135deg, color-mix(in srgb, var(--brand-color, var(--color-primary)) 24%, var(--surface-card-strong)) 0%, color-mix(in srgb, var(--brand-color, var(--color-primary)) 38%, var(--surface-card-muted)) 100%);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08), 0 14px 28px color-mix(in srgb, var(--brand-color, var(--color-primary)) 12%, transparent);
}

[data-theme='dark'] .card-brand::after {
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.08) 0%, rgba(255, 255, 255, 0.02) 30%, rgba(255, 255, 255, 0) 58%);
}

[data-theme='dark'] .modal-header,
[data-theme='dark'] .modal-body,
[data-theme='dark'] .modal-footer {
  background: transparent;
}

[data-theme='dark'] .toggle-slider {
  background: color-mix(in srgb, var(--color-text-muted) 28%, var(--surface-card-strong));
}

[data-theme='dark'] .toggle-switch input:checked + .toggle-slider {
  background: linear-gradient(135deg, var(--color-primary) 0%, var(--color-primary-hover) 100%);
}

</style>
