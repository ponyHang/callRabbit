<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import { useAppStore } from '../stores/app.store'
import { useModelStore } from '../stores/model.store'
import { useToast } from '../composables/useToast'
import { useConfirm } from '../composables/useConfirm'
import { useThemePreset } from '../composables/useThemePreset'
import { THEME_PRESETS, type ThemePreset } from '../../shared/constants/themes'
import type { ClockDisplayStyle, ClockHourFormat } from '../../shared/types'
import { looksLikeImageModel } from '../../shared/utils/model-capability'
import ThemeGallery from '../components/settings/ThemeGallery.vue'
import ClockDisplay from '../components/common/ClockDisplay.vue'
import UiNativeSelect from '../components/common/UiNativeSelect.vue'

const appStore = useAppStore()
const modelStore = useModelStore()
const toast = useToast()
const { confirm } = useConfirm()
const { applyCurrentPreset, applyPreset, getCurrentPresetId } = useThemePreset()

const currentThemePreset = ref(getCurrentPresetId())

const activeThemePreset = computed(() => {
  return THEME_PRESETS.find((preset) => preset.id === currentThemePreset.value) ?? THEME_PRESETS[0]
})

type ThemeMode = 'light' | 'dark' | 'system'
type Language = 'zh-CN' | 'en-US'

type ThemePreviewPalette = {
  shellBg: string
  canvasBg: string
  barBg: string
  border: string
  cardBg: string
  cardBorder: string
  cardPrimaryBg: string
  cardPrimaryBorder: string
  cardSecondaryBg: string
  lineBg: string
  lineSoft: string
  accent: string
  accentSoft: string
  dot: string
  dotSecondary: string
  dotTertiary: string
}

interface Settings {
  theme: ThemeMode
  language: Language
  autoMemory: boolean
  storageRootPath: string
  defaultModel: string
  defaultImageModel: string
  botName: string
  brandName: string
  brandSubtitle: string
  selfLearning: boolean
  selfLearningInterval: number
  clockEnabled: boolean
  clockStyle: ClockDisplayStyle
  clockHourFormat: ClockHourFormat
  clockShowSeconds: boolean
  clockShowDate: boolean
  clockShowWeekday: boolean
  agentTimeout: number
  agentMaxIterations: number
  minimizeToTray: boolean
  maxPermissionMode: boolean
  apiServerEnabled: boolean
  apiServerPort: number
  apiServerKey: string
}

const settings = ref<Settings>({
  theme: 'system',
  language: 'zh-CN',
  autoMemory: true,
  storageRootPath: '',
  defaultModel: '',
  defaultImageModel: '',
  botName: 'GoRabbit',
  brandName: 'GoRabbit',
  brandSubtitle: '你的本地助理',
  selfLearning: false,
  selfLearningInterval: 24,
  clockEnabled: true,
  clockStyle: 'digital',
  clockHourFormat: 'system',
  clockShowSeconds: true,
  clockShowDate: true,
  clockShowWeekday: true,
  agentTimeout: 300,
  agentMaxIterations: 20,
  minimizeToTray: true,
  maxPermissionMode: false,
  apiServerEnabled: false,
  apiServerPort: 3000,
  apiServerKey: ''
})

const learningIntervalOptions: { value: number; label: string }[] = [
  { value: 4, label: '每 4 小时' },
  { value: 12, label: '每 12 小时' },
  { value: 24, label: '每 24 小时' },
  { value: 48, label: '每 48 小时' }
]

const isLearningRunning = ref(false)
const lastLearningTime = ref<number | null>(null)
const isTriggering = ref(false)

const isLoading = ref(false)
const isSaving = ref(false)
const appVersion = ref('1.2.6')
const defaultStorageRootPath = ref('')
const isClearing = ref(false)

const themeOptions: { value: ThemeMode; label: string }[] = [
  { value: 'light', label: '浅色' },
  { value: 'dark', label: '深色' },
  { value: 'system', label: '跟随系统' }
]

const languageOptions: { value: Language; label: string }[] = [
  { value: 'zh-CN', label: '简体中文' },
  { value: 'en-US', label: 'English' }
]

const clockStyleOptions: { value: ClockDisplayStyle; label: string; description: string }[] = [
  { value: 'digital', label: '数字时钟', description: '经典数码屏风格，信息清晰直观' },
  { value: 'flip', label: '翻页时钟', description: '上下翻页卡片感，更有桌面氛围' },
  { value: 'minimal', label: '极简时钟', description: '弱化装饰，保留最干净的时间信息' },
  { value: 'card', label: '卡片时钟', description: '卡片分栏显示，更适合信息面板风格' }
]

const clockHourFormatOptions: { value: ClockHourFormat; label: string }[] = [
  { value: 'system', label: '跟随系统' },
  { value: '24h', label: '24 小时制' },
  { value: '12h', label: '12 小时制' }
]

const clockLocale = computed<Language>(() => settings.value.language)
const defaultModelOptions = computed(() => ([
  { value: '', label: '未选择' },
  ...modelStore.allModels.map(model => ({ value: model.id, label: `${model.name} (${model.provider})` }))
]))
const effectiveStorageRootPath = computed(() => settings.value.storageRootPath.trim() || defaultStorageRootPath.value || '未设置')

const _defaultImageModelOptionsLegacy = computed(() => {
  const filteredModels = modelStore.allModels.filter(model =>
    looksLikeImageModel(model.id) || looksLikeImageModel(model.name)
  )
  const options = [
    { value: '', label: '未选择' },
    ...filteredModels.map(model => ({ value: model.id, label: `${model.name} (${model.provider})` }))
  ]

  if (
    settings.value.defaultImageModel
    && !options.some(option => option.value === settings.value.defaultImageModel)
  ) {
    const current = defaultModelOptions.value.find(option => option.value === settings.value.defaultImageModel)
    if (current) {
      options.splice(1, 0, {
        value: current.value,
        label: `${current.label}（当前配置，可能不支持生图）`
      })
    }
  }

  return options
})
const _hasLikelyImageModelsLegacy = computed(() =>
  modelStore.allModels.some(model => looksLikeImageModel(model.id) || looksLikeImageModel(model.name))
)
void _defaultImageModelOptionsLegacy
void _hasLikelyImageModelsLegacy
const defaultImageModelOptions = computed(() => defaultModelOptions.value)
const hasLikelyImageModels = computed(() => modelStore.allModels.length > 0)

function getStoragePathSeparator(rootPath: string): string {
  return rootPath.includes('\\') || /^[a-zA-Z]:/.test(rootPath) ? '\\' : '/'
}

function joinStoragePreviewPath(...segments: string[]): string {
  const root = effectiveStorageRootPath.value === '未设置' ? 'GoRabbit' : effectiveStorageRootPath.value.replace(/[\\/]+$/, '')
  const separator = getStoragePathSeparator(root)
  return [root, ...segments].join(separator)
}

const storagePreviewExamples = computed(() => ([
  { label: '附件上传', path: joinStoragePreviewPath('attachments', '2026', '03', '07', 'chat-select') },
  { label: '数据导出', path: joinStoragePreviewPath('exports', '2026', '03', '07', 'data-backup') },
  { label: 'PPT / 文档', path: joinStoragePreviewPath('documents', '2026', '03', '07', 'ppt-generate-html') },
  { label: '日志文件', path: joinStoragePreviewPath('logs', '2026', '03', '07', 'main') },
  { label: '缓存目录', path: joinStoragePreviewPath('cache', '2026', '03', '07', 'runtime') }
]))

function buildThemePreviewPalette(colors: ThemePreset['colors']['light']): ThemePreviewPalette {
  return {
    shellBg: colors['--color-bg-secondary'],
    canvasBg: `linear-gradient(180deg, ${colors['--surface-base']} 0%, ${colors['--color-bg']} 100%)`,
    barBg: colors['--surface-elevated'],
    border: `color-mix(in srgb, ${colors['--border-soft']} 82%, ${colors['--color-border']} 18%)`,
    cardBg: colors['--surface-elevated'],
    cardBorder: `color-mix(in srgb, ${colors['--border-soft']} 86%, ${colors['--color-border']} 14%)`,
    cardPrimaryBg: `linear-gradient(180deg, color-mix(in srgb, ${colors['--color-primary']} 10%, ${colors['--surface-elevated']} 90%) 0%, color-mix(in srgb, ${colors['--color-primary-light']} 70%, ${colors['--surface-base']} 30%) 100%)`,
    cardPrimaryBorder: `color-mix(in srgb, ${colors['--color-primary']} 18%, ${colors['--border-soft']} 82%)`,
    cardSecondaryBg: `linear-gradient(180deg, ${colors['--surface-base']} 0%, color-mix(in srgb, ${colors['--color-bg-tertiary']} 64%, ${colors['--surface-elevated']} 36%) 100%)`,
    lineBg: `color-mix(in srgb, ${colors['--color-text-muted']} 68%, transparent)`,
    lineSoft: `color-mix(in srgb, ${colors['--color-text-muted']} 42%, transparent)`,
    accent: `linear-gradient(90deg, ${colors['--color-primary']} 0%, ${colors['--color-primary-hover']} 100%)`,
    accentSoft: `linear-gradient(90deg, ${colors['--color-primary-light']} 0%, color-mix(in srgb, ${colors['--color-primary']} 26%, ${colors['--color-primary-light']} 74%) 100%)`,
    dot: colors['--color-primary'],
    dotSecondary: colors['--color-success'],
    dotTertiary: colors['--color-warning']
  }
}

function splitPreviewBackground(lightValue: string, darkValue: string, angle = '90deg'): string {
  if (lightValue === darkValue) return lightValue
  return `linear-gradient(${angle}, ${lightValue} 50%, ${darkValue} 50%)`
}

function mixPreviewColor(lightValue: string, darkValue: string): string {
  if (lightValue === darkValue) return lightValue
  return `color-mix(in srgb, ${lightValue} 50%, ${darkValue} 50%)`
}

function getThemePreviewStyle(themeMode: ThemeMode): Record<string, string> {
  const preset = activeThemePreset.value

  if (themeMode === 'system') {
    const lightPalette = buildThemePreviewPalette(preset.colors.light)
    const darkPalette = buildThemePreviewPalette(preset.colors.dark)

    return {
      '--preview-shell-bg': splitPreviewBackground(lightPalette.shellBg, darkPalette.shellBg, '135deg'),
      '--preview-canvas-bg': splitPreviewBackground(lightPalette.canvasBg, darkPalette.canvasBg, '135deg'),
      '--preview-bar-bg': splitPreviewBackground(lightPalette.barBg, darkPalette.barBg),
      '--preview-border': mixPreviewColor(lightPalette.border, darkPalette.border),
      '--preview-card-bg': splitPreviewBackground(lightPalette.cardBg, darkPalette.cardBg),
      '--preview-card-border': mixPreviewColor(lightPalette.cardBorder, darkPalette.cardBorder),
      '--preview-card-primary-bg': splitPreviewBackground(lightPalette.cardPrimaryBg, darkPalette.cardPrimaryBg),
      '--preview-card-primary-border': mixPreviewColor(lightPalette.cardPrimaryBorder, darkPalette.cardPrimaryBorder),
      '--preview-card-secondary-bg': splitPreviewBackground(lightPalette.cardSecondaryBg, darkPalette.cardSecondaryBg),
      '--preview-line-bg': splitPreviewBackground(lightPalette.lineBg, darkPalette.lineBg),
      '--preview-line-soft': splitPreviewBackground(lightPalette.lineSoft, darkPalette.lineSoft),
      '--preview-accent': splitPreviewBackground(lightPalette.accent, darkPalette.accent),
      '--preview-accent-soft': splitPreviewBackground(lightPalette.accentSoft, darkPalette.accentSoft),
      '--preview-dot': splitPreviewBackground(lightPalette.dot, darkPalette.dot),
      '--preview-dot-secondary': splitPreviewBackground(lightPalette.dotSecondary, darkPalette.dotSecondary),
      '--preview-dot-tertiary': splitPreviewBackground(lightPalette.dotTertiary, darkPalette.dotTertiary)
    }
  }

  const palette = buildThemePreviewPalette(preset.colors[themeMode])

  return {
    '--preview-shell-bg': palette.shellBg,
    '--preview-canvas-bg': palette.canvasBg,
    '--preview-bar-bg': palette.barBg,
    '--preview-border': palette.border,
    '--preview-card-bg': palette.cardBg,
    '--preview-card-border': palette.cardBorder,
    '--preview-card-primary-bg': palette.cardPrimaryBg,
    '--preview-card-primary-border': palette.cardPrimaryBorder,
    '--preview-card-secondary-bg': palette.cardSecondaryBg,
    '--preview-line-bg': palette.lineBg,
    '--preview-line-soft': palette.lineSoft,
    '--preview-accent': palette.accent,
    '--preview-accent-soft': palette.accentSoft,
    '--preview-dot': palette.dot,
    '--preview-dot-secondary': palette.dotSecondary,
    '--preview-dot-tertiary': palette.dotTertiary
  }
}

async function loadSettings() {
  isLoading.value = true
  try {
    const result = await window.api.configGetAll()
    if (result) {
      settings.value = {
        theme: result.theme ?? 'system',
        language: result.language ?? 'zh-CN',
        autoMemory: result.autoMemory ?? true,
        storageRootPath: result.storageRootPath ?? '',
        defaultModel: result.defaultModel ?? '',
        defaultImageModel: result.defaultImageModel ?? '',
        botName: result.botName ?? 'GoRabbit',
        brandName: result.brandName ?? 'GoRabbit',
        brandSubtitle: result.brandSubtitle ?? '你的本地助理',
        selfLearning: result.selfLearning ?? false,
        selfLearningInterval: result.selfLearningInterval ?? 24,
        clockEnabled: result.clockEnabled ?? true,
        clockStyle: result.clockStyle ?? 'digital',
        clockHourFormat: result.clockHourFormat ?? 'system',
        clockShowSeconds: result.clockShowSeconds ?? true,
        clockShowDate: result.clockShowDate ?? true,
        clockShowWeekday: result.clockShowWeekday ?? true,
        agentTimeout: result.agentTimeout ?? 300,
        agentMaxIterations: result.agentMaxIterations ?? 20,
        minimizeToTray: result.minimizeToTray ?? true,
        maxPermissionMode: result.maxPermissionMode ?? false
      }
      currentThemePreset.value = result.themePreset ?? getCurrentPresetId()
    }
  } catch (e) {
    console.error('Failed to load settings:', e)
  } finally {
    isLoading.value = false
  }
}

async function loadVersionInfo() {
  try {
    defaultStorageRootPath.value = await window.api.configGetDefaultStorageRoot() || ''
  } catch {
    // ignore
  }
}

async function saveSettings() {
  isSaving.value = true
  try {
    await window.api.configSet('language', settings.value.language)
    await window.api.configSet('autoMemory', settings.value.autoMemory)
    await window.api.configSet('storageRootPath', settings.value.storageRootPath.trim())
    await window.api.configSet('defaultModel', settings.value.defaultModel)
    await window.api.configSet('defaultImageModel', settings.value.defaultImageModel)
    await window.api.configSet('botName', settings.value.botName)
    await window.api.configSet('brandName', settings.value.brandName)
    await window.api.configSet('brandSubtitle', settings.value.brandSubtitle)
    await window.api.configSet('selfLearning', settings.value.selfLearning)
    await window.api.configSet('selfLearningInterval', settings.value.selfLearningInterval)
    await window.api.configSet('clockEnabled', settings.value.clockEnabled)
    await window.api.configSet('clockStyle', settings.value.clockStyle)
    await window.api.configSet('clockHourFormat', settings.value.clockHourFormat)
    await window.api.configSet('clockShowSeconds', settings.value.clockShowSeconds)
    await window.api.configSet('clockShowDate', settings.value.clockShowDate)
    await window.api.configSet('clockShowWeekday', settings.value.clockShowWeekday)
    await window.api.configSet('agentTimeout', settings.value.agentTimeout)
    await window.api.configSet('agentMaxIterations', settings.value.agentMaxIterations)
    await window.api.configSet('minimizeToTray', settings.value.minimizeToTray)
    await window.api.configSet('maxPermissionMode', settings.value.maxPermissionMode)
    appStore.config.storageRootPath = settings.value.storageRootPath.trim()
    appStore.config.defaultModel = settings.value.defaultModel
    appStore.config.defaultImageModel = settings.value.defaultImageModel
    appStore.config.botName = settings.value.botName
    appStore.config.brandName = settings.value.brandName
    appStore.config.brandSubtitle = settings.value.brandSubtitle
    appStore.config.clockEnabled = settings.value.clockEnabled
    appStore.config.clockStyle = settings.value.clockStyle
    appStore.config.clockHourFormat = settings.value.clockHourFormat
    appStore.config.clockShowSeconds = settings.value.clockShowSeconds
    appStore.config.clockShowDate = settings.value.clockShowDate
    appStore.config.clockShowWeekday = settings.value.clockShowWeekday
    toast.success('设置已保存')
  } catch (e) {
    console.error('Failed to save settings:', e)
    toast.error('保存失败')
  } finally {
    isSaving.value = false
  }
}

async function setTheme(theme: ThemeMode) {
  settings.value.theme = theme
  await appStore.setTheme(theme)
  await nextTick()
  applyCurrentPreset()
  toast.success('主题已切换')
}

async function selectThemePreset(presetId: string) {
  currentThemePreset.value = presetId
  applyPreset(presetId)
  try {
    await window.api.configSet('themePreset', presetId)
    toast.success('配色方案已切换')
  } catch (e) {
    console.error('Failed to save theme preset:', e)
    toast.error('保存配色方案失败')
  }
}

function selectClockStyle(style: ClockDisplayStyle) {
  settings.value.clockStyle = style
  void saveSettings()
}

async function pickStorageRootPath() {
  try {
    const selectedPath = await window.api.configPickDirectory(effectiveStorageRootPath.value !== '未设置' ? effectiveStorageRootPath.value : undefined)
    if (!selectedPath) return
    settings.value.storageRootPath = selectedPath
    await saveSettings()
  } catch (e) {
    console.error('Failed to pick storage root path:', e)
    toast.error('选择资源目录失败')
  }
}

async function openStorageRootPath() {
  const result = await window.api.configOpenDirectory(effectiveStorageRootPath.value !== '未设置' ? effectiveStorageRootPath.value : undefined)
  if (!result.success) {
    toast.error(result.message || '打开目录失败')
  }
}

async function resetStorageRootPath() {
  settings.value.storageRootPath = ''
  await saveSettings()
}

async function loadLearningStatus() {
  try {
    const status = await window.api.learningStatus()
    if (status) {
      isLearningRunning.value = status.isRunning
      lastLearningTime.value = status.lastRun
    }
  } catch {
    // ignore
  }
}

async function triggerLearning() {
  isTriggering.value = true
  try {
    await window.api.learningTrigger()
    toast.success('学习完成')
    await loadLearningStatus()
  } catch (e) {
    console.error('Failed to trigger learning:', e)
    toast.error('触发学习失败')
  } finally {
    isTriggering.value = false
  }
}

function formatLearningTime(timestamp: number | null): string {
  if (!timestamp) return '从未运行'
  const date = new Date(timestamp)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

async function clearConversations() {
  if (!await confirm({ title: '清除对话记录', message: '确定要清除所有对话记录吗？此操作不可恢复。', type: 'danger', confirmText: '清除' })) return
  isClearing.value = true
  try {
    const conversations = await window.api.chatListConversations()
    if (conversations && Array.isArray(conversations)) {
      for (const conv of conversations) {
        await window.api.chatDeleteConversation(conv.id)
      }
    }
    toast.success('对话记录已清除')
  } catch (e) {
    console.error('Failed to clear conversations:', e)
    toast.error('清除对话失败')
  } finally {
    isClearing.value = false
  }
}

async function clearMemory() {
  if (!await confirm({ title: '清除记忆数据', message: '确定要清除所有记忆数据吗？此操作不可恢复。', type: 'danger', confirmText: '清除' })) return
  isClearing.value = true
  try {
    const layers = ['conversation', 'session', 'semantic', 'user_profile', 'global'] as const
    for (const layer of layers) {
      await window.api.memoryClearLayer(layer)
    }
    toast.success('记忆数据已清除')
  } catch (e) {
    console.error('Failed to clear memory:', e)
    toast.error('清除记忆失败')
  } finally {
    isClearing.value = false
  }
}

async function clearAllData() {
  if (!await confirm({ title: '清除所有数据', message: '这将删除对话、记忆、配置等所有数据，此操作不可恢复。', type: 'danger', confirmText: '清除全部' })) return
  isClearing.value = true
  try {
    const conversations = await window.api.chatListConversations()
    if (conversations && Array.isArray(conversations)) {
      for (const conv of conversations) {
        await window.api.chatDeleteConversation(conv.id)
      }
    }
    const layers = ['conversation', 'session', 'semantic', 'user_profile', 'global'] as const
    for (const layer of layers) {
      await window.api.memoryClearLayer(layer)
    }
    toast.success('所有数据已清除')
  } catch (e) {
    console.error('Failed to clear all data:', e)
    toast.error('清除数据失败')
  } finally {
    isClearing.value = false
  }
}

onMounted(() => {
  loadSettings()
  modelStore.loadProviders()
  loadVersionInfo()
  loadLearningStatus()
})

async function exportData() {
  try {
    const result = await window.api.dataExport()
    if (result.success) {
      toast.success('数据已导出')
    } else if (result.error) {
      toast.error(`导出失败: ${result.error}`)
    }
  } catch (e: any) {
    toast.error(e.message || '导出失败')
  }
}

async function importData() {
  if (!await confirm({
    title: '导入数据',
    message: '导入将覆盖当前所有数据（对话、记忆、Agent、技能等），此操作不可恢复，确定继续？',
    type: 'danger',
    confirmText: '导入'
  })) return
  try {
    const result = await window.api.dataImport()
    if (result.success) {
      toast.success('数据导入成功，即将刷新…')
      setTimeout(() => window.location.reload(), 1500)
    } else {
      toast.error(result.error || '导入失败')
    }
  } catch (e: any) {
    toast.error(e.message || '导入失败')
  }
}

function generateApiKey() {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
  let key = ''
  for (let i = 0; i < 32; i++) {
    key += chars.charAt(Math.floor(Math.random() * chars.length))
  }
  settings.value.apiServerKey = key
  saveSettings()
  toast.success('API 密钥已生成')
}

async function copyApiKey() {
  try {
    await navigator.clipboard.writeText(settings.value.apiServerKey)
    toast.success('API 密钥已复制到剪贴板')
  } catch (e) {
    toast.error('复制失败')
  }
}

async function copyApiExample() {
  const example = `curl -X POST http://localhost:${settings.value.apiServerPort}/api/chat \\
  -H "Authorization: Bearer ${settings.value.apiServerKey || 'YOUR_API_KEY'}" \\
  -H "Content-Type: application/json" \\
  -d '{"message": "你好"}'`

  try {
    await navigator.clipboard.writeText(example)
    toast.success('使用示例已复制到剪贴板')
  } catch (e) {
    toast.error('复制失败')
  }
}
</script>

<template>
  <div class="settings-view workspace-page">
    <div class="view-header workspace-hero">
      <div class="header-info workspace-hero-copy">
        <h2 class="view-title">设置</h2>
        <p class="view-desc">统一管理主题、语言、记忆与工作偏好</p>
      </div>
    </div>

    <div v-if="isLoading" class="loading-hint">加载中...</div>

    <div v-else class="settings-sections">
      <!-- Theme Preset Gallery -->
      <section class="settings-section">
        <h3 class="section-title">配色方案</h3>
        <p class="section-desc">选择预设配色方案，改变应用的整体色彩风格</p>
        <ThemeGallery
          :current-preset="currentThemePreset"
          @select="selectThemePreset"
        />
      </section>

      <!-- Theme -->
      <section class="settings-section">
        <h3 class="section-title">外观主题</h3>
        <p class="section-desc">选择应用的显示主题</p>
        <div class="theme-options">
          <button
            v-for="opt in themeOptions"
            :key="opt.value"
            class="theme-btn"
            :class="{ active: settings.theme === opt.value }"
            type="button"
            @click="setTheme(opt.value)"
          >
            <div class="theme-preview" :style="getThemePreviewStyle(opt.value)">
              <div class="preview-bar">
                <span class="preview-dot" />
                <span class="preview-dot preview-dot-secondary" />
                <span class="preview-dot preview-dot-tertiary" />
                <span class="preview-chip" />
              </div>
              <div class="preview-content">
                <div class="preview-card preview-card-primary">
                  <div class="preview-line" />
                  <div class="preview-line short" />
                </div>
                <div class="preview-card preview-card-secondary">
                  <div class="preview-line subtle" />
                </div>
              </div>
            </div>
            <span class="theme-label">{{ opt.label }}</span>
          </button>
        </div>
      </section>

      <!-- Language -->
      <section class="settings-section">
        <h3 class="section-title">语言</h3>
        <p class="section-desc">选择界面语言</p>
        <UiNativeSelect
          v-model="settings.language"
          class="settings-select"
          width="100%"
          min-width="100%"
          :options="languageOptions"
          @change="saveSettings"
        />
      </section>

      <!-- Auto Memory -->
      <section class="settings-section">
        <div class="setting-row">
          <div class="setting-info">
            <h3 class="section-title">自动记忆</h3>
            <p class="section-desc">自动从对话中提取和存储记忆</p>
          </div>
          <label class="toggle-switch">
            <input
              type="checkbox"
              v-model="settings.autoMemory"
              @change="saveSettings"
            />
            <span class="toggle-slider" />
          </label>
        </div>
      </section>

      <!-- Bot Name -->
      <section class="settings-section">
        <h3 class="section-title">机器人名称</h3>
        <p class="section-desc">自定义 AI 助手的名称，将显示在聊天界面和问候语中</p>
        <input
          v-model="settings.botName"
          class="form-input"
          type="text"
          maxlength="20"
          placeholder="GoRabbit"
          @change="saveSettings"
        />
      </section>

      <section class="settings-section">
        <h3 class="section-title">品牌文案</h3>
        <p class="section-desc">用于侧边栏、顶部品牌区和底部说明，默认显示为 GoRabbit，你的本地助理</p>
        <div class="about-grid">
          <div class="form-group">
            <label class="section-desc">品牌名称</label>
            <input
              v-model="settings.brandName"
              class="form-input"
              type="text"
              maxlength="24"
              placeholder="GoRabbit"
              @change="saveSettings"
            />
          </div>
          <div class="form-group">
            <label class="section-desc">品牌副标题</label>
            <input
              v-model="settings.brandSubtitle"
              class="form-input"
              type="text"
              maxlength="32"
              placeholder="你的本地助理"
              @change="saveSettings"
            />
          </div>
        </div>
      </section>

      <!-- Resource Storage -->
      <section class="settings-section">
        <h3 class="section-title">资源存储</h3>
        <p class="section-desc">统一管理截图、导出文件、附件、日志、缓存与文档的本地落盘目录，并按类型 / 日期 / 任务来源自动归类</p>

        <div class="storage-root-panel">
          <div class="storage-root-copy">
            <span class="storage-root-label">当前生效目录</span>
            <div class="storage-path-input">{{ effectiveStorageRootPath }}</div>
            <p class="setting-hint">未自定义时默认使用系统文档目录下的 `GoRabbit` 文件夹。</p>
          </div>
          <div class="storage-actions">
            <button class="btn-data primary" @click="pickStorageRootPath">选择目录</button>
            <button class="btn-data" @click="openStorageRootPath">打开目录</button>
            <button class="btn-data" @click="resetStorageRootPath">恢复默认</button>
          </div>
        </div>

        <div class="storage-preview-card">
          <div class="storage-preview-header">
            <span class="storage-preview-title">自动归类示例</span>
            <span class="storage-preview-meta">按类型 / 日期 / 来源分层组织</span>
          </div>
          <div class="storage-preview-list">
            <div
              v-for="item in storagePreviewExamples"
              :key="item.label"
              class="storage-preview-item"
            >
              <span class="storage-preview-item-label">{{ item.label }}</span>
              <code class="storage-preview-path">{{ item.path }}</code>
            </div>
          </div>
        </div>
      </section>

      <!-- Time Display -->
      <section class="settings-section">
        <h3 class="section-title">时间展示</h3>
        <p class="section-desc">配置顶部桌面时钟的显示风格、时制与日期信息，自动适配当前主题</p>

        <div class="clock-preview-panel" :class="{ disabled: !settings.clockEnabled }">
          <div class="clock-preview-copy">
            <span class="clock-preview-label">当前预览</span>
            <p class="setting-hint">会实时同步到顶部桌面时钟区域，适配浅色 / 深色主题风格。</p>
          </div>
          <ClockDisplay
            :style-variant="settings.clockStyle"
            :hour-format="settings.clockHourFormat"
            :show-seconds="settings.clockShowSeconds"
            :show-date="settings.clockShowDate"
            :show-weekday="settings.clockShowWeekday"
            :locale="clockLocale"
          />
        </div>

        <div class="setting-row">
          <div class="setting-info">
            <h4 class="section-title section-title-sm">顶部时钟</h4>
            <p class="section-desc">控制桌面头部区域是否显示时间组件</p>
          </div>
          <label class="toggle-switch">
            <input
              type="checkbox"
              v-model="settings.clockEnabled"
              @change="saveSettings"
            />
            <span class="toggle-slider" />
          </label>
        </div>

        <div class="clock-style-grid" :class="{ disabled: !settings.clockEnabled }">
          <button
            v-for="opt in clockStyleOptions"
            :key="opt.value"
            type="button"
            class="clock-style-card"
            :class="{ active: settings.clockStyle === opt.value }"
            :disabled="!settings.clockEnabled"
            @click="selectClockStyle(opt.value)"
          >
            <div class="clock-style-copy">
              <span class="clock-style-name">{{ opt.label }}</span>
              <span class="clock-style-desc">{{ opt.description }}</span>
            </div>
            <div class="clock-style-demo">
              <ClockDisplay
                compact
                :style-variant="opt.value"
                :hour-format="settings.clockHourFormat"
                :show-seconds="settings.clockShowSeconds"
                :show-date="settings.clockShowDate"
                :show-weekday="settings.clockShowWeekday"
                :locale="clockLocale"
              />
            </div>
          </button>
        </div>

        <div class="clock-setting-grid" :class="{ disabled: !settings.clockEnabled }">
          <div class="form-group">
            <label class="section-desc">时间制式</label>
            <UiNativeSelect
              v-model="settings.clockHourFormat"
              class="settings-select"
              width="100%"
              min-width="100%"
              :options="clockHourFormatOptions"
              :disabled="!settings.clockEnabled"
              @change="saveSettings"
            />
          </div>

          <div class="setting-row setting-row-inline">
            <div class="setting-info">
              <h4 class="section-title section-title-sm">显示秒</h4>
              <p class="section-desc">启用后按秒更新，适合更强实时感</p>
            </div>
            <label class="toggle-switch">
              <input
                type="checkbox"
                v-model="settings.clockShowSeconds"
                :disabled="!settings.clockEnabled"
                @change="saveSettings"
              />
              <span class="toggle-slider" />
            </label>
          </div>

          <div class="setting-row setting-row-inline">
            <div class="setting-info">
              <h4 class="section-title section-title-sm">显示日期</h4>
              <p class="section-desc">时间下方联动展示当前日期</p>
            </div>
            <label class="toggle-switch">
              <input
                type="checkbox"
                v-model="settings.clockShowDate"
                :disabled="!settings.clockEnabled"
                @change="saveSettings"
              />
              <span class="toggle-slider" />
            </label>
          </div>

          <div class="setting-row setting-row-inline">
            <div class="setting-info">
              <h4 class="section-title section-title-sm">显示星期</h4>
              <p class="section-desc">与日期联动，补充星期信息</p>
            </div>
            <label class="toggle-switch">
              <input
                type="checkbox"
                v-model="settings.clockShowWeekday"
                :disabled="!settings.clockEnabled || !settings.clockShowDate"
                @change="saveSettings"
              />
              <span class="toggle-slider" />
            </label>
          </div>
        </div>
      </section>

      <!-- Minimize to Tray -->
      <section class="settings-section">
        <div class="setting-row">
          <div class="setting-info">
            <h3 class="section-title">关闭时最小化到托盘</h3>
            <p class="section-desc">关闭窗口时保持后台运行，可从系统托盘重新打开</p>
          </div>
          <label class="toggle-switch">
            <input
              type="checkbox"
              v-model="settings.minimizeToTray"
              @change="saveSettings"
            />
            <span class="toggle-slider" />
          </label>
        </div>
      </section>

      <!-- Max Permission Mode -->
      <section class="settings-section">
        <div class="setting-row">
          <div class="setting-info">
            <h3 class="section-title">最大权限模式</h3>
            <p class="section-desc">允许远程机器人对话直接执行本地系统工具。仅建议在可信环境开启。</p>
          </div>
          <label class="toggle-switch">
            <input
              type="checkbox"
              v-model="settings.maxPermissionMode"
              @change="saveSettings"
            />
            <span class="toggle-slider" />
          </label>
        </div>
      </section>

      <!-- Self Learning -->
      <section class="settings-section">
        <div class="setting-row">
          <div class="setting-info">
            <h3 class="section-title">自主学习</h3>
            <p class="section-desc">允许机器人从对话中自动提取经验和知识，定期整理到记忆系统中</p>
          </div>
          <label class="toggle-switch">
            <input
              type="checkbox"
              v-model="settings.selfLearning"
              @change="saveSettings"
            />
            <span class="toggle-slider" />
          </label>
        </div>

        <div v-if="settings.selfLearning" class="learning-options">
          <div class="learning-option-row learning-option-row-select">
            <label class="learning-label">学习频率</label>
            <UiNativeSelect
              v-model="settings.selfLearningInterval"
              class="settings-select settings-select-sm"
              width="100%"
              min-width="140px"
              :options="learningIntervalOptions"
              @change="saveSettings"
            />
          </div>

          <div class="learning-option-row">
            <label class="learning-label">上次学习时间</label>
            <span class="learning-status-text">{{ formatLearningTime(lastLearningTime) }}</span>
          </div>

          <div class="learning-option-row">
            <label class="learning-label">手动触发</label>
            <button
              class="btn-learning-trigger"
              :disabled="isTriggering || isLearningRunning"
              @click="triggerLearning"
            >
              {{ isTriggering ? '学习中...' : '立即学习' }}
            </button>
          </div>
        </div>
      </section>

      <!-- Default Model -->
      <section class="settings-section">
        <h3 class="section-title">默认模型</h3>
        <p class="section-desc">新对话默认使用的 AI 模型</p>
        <UiNativeSelect
          v-model="settings.defaultModel"
          class="settings-select"
          width="100%"
          min-width="100%"
          :options="defaultModelOptions"
          @change="saveSettings"
        />
        <p v-if="modelStore.allModels.length === 0" class="setting-hint">
          请先在模型配置页面添加供应商
        </p>
      </section>


      <section class="settings-section">
        <h3 class="section-title">默认生图模型</h3>
        <p class="section-desc">未在聊天中手动指定时，生图优先使用这里配置的模型（数据来自已启用的模型列表）</p>
        <UiNativeSelect
          v-model="settings.defaultImageModel"
          class="settings-select"
          width="100%"
          min-width="100%"
          :options="defaultImageModelOptions"
          @change="saveSettings"
        />
        <p v-if="modelStore.allModels.length === 0" class="setting-hint">
          请先在模型配置页面添加供应商
        </p>
        <p v-else-if="!hasLikelyImageModels" class="setting-hint">
          当前未检测到明显支持生图的模型，请先在模型配置中添加图片模型
        </p>
        <p v-else class="setting-hint">
          建议选择支持生图的模型；未配置时会尝试从当前供应商自动识别
        </p>
      </section>

      <!-- Execution Config -->
      <section class="settings-section">
        <h3 class="section-title">执行配置</h3>
        <p class="section-desc">智能体任务的超时与最大迭代次数（实际值取此处设置与任务估算的较大者）</p>
        <div class="exec-config">
          <div class="exec-row">
            <label class="exec-label">超时时长：<b>{{ Math.round(settings.agentTimeout / 60) }} 分钟</b></label>
            <input
              type="range"
              class="exec-slider"
              min="60" max="1800" step="60"
              v-model.number="settings.agentTimeout"
              @change="saveSettings"
            />
            <div class="exec-ticks"><span>1m</span><span>5m</span><span>10m</span><span>20m</span><span>30m</span></div>
          </div>
          <div class="exec-row">
            <label class="exec-label">最大迭代次数：<b>{{ settings.agentMaxIterations }}</b></label>
            <input
              type="range"
              class="exec-slider"
              min="5" max="50" step="5"
              v-model.number="settings.agentMaxIterations"
              @change="saveSettings"
            />
            <div class="exec-ticks"><span>5</span><span>20</span><span>35</span><span>50</span></div>
          </div>
        </div>
      </section>

      <!-- API Server -->
      <section class="settings-section">
        <div class="setting-row">
          <div class="setting-info">
            <h3 class="section-title">开放 API 接口</h3>
            <p class="section-desc">启用 HTTP API 服务器，允许外部应用通过 API 控制 GoRabbit</p>
          </div>
          <label class="toggle-switch">
            <input
              type="checkbox"
              v-model="settings.apiServerEnabled"
              @change="saveSettings"
            />
            <span class="toggle-slider" />
          </label>
        </div>

        <div v-if="settings.apiServerEnabled" class="api-config">
          <div class="api-field">
            <label class="api-label">端口号</label>
            <input
              type="number"
              class="api-input"
              v-model.number="settings.apiServerPort"
              min="1024"
              max="65535"
              @change="saveSettings"
            />
          </div>

          <div class="api-field">
            <label class="api-label">API 密钥</label>
            <div class="api-key-row">
              <input
                type="text"
                class="api-input"
                v-model="settings.apiServerKey"
                placeholder="设置 API 密钥"
                @change="saveSettings"
              />
              <button
                class="btn-data primary"
                @click="generateApiKey"
              >
                生成
              </button>
              <button
                v-if="settings.apiServerKey"
                class="btn-data"
                @click="copyApiKey"
              >
                复制
              </button>
            </div>
          </div>

          <div class="api-info">
            <p class="api-info-text">
              <strong>API 地址：</strong>
              <code>http://localhost:{{ settings.apiServerPort }}</code>
            </p>
            <p class="api-info-text">
              <strong>使用示例：</strong>
            </p>
            <div class="api-example-wrapper">
              <pre class="api-example">curl -X POST http://localhost:{{ settings.apiServerPort }}/api/chat \
  -H "Authorization: Bearer {{ settings.apiServerKey || 'YOUR_API_KEY' }}" \
  -H "Content-Type: application/json" \
  -d '{"message": "你好"}'</pre>
              <button class="btn-copy-example" @click="copyApiExample">
                复制
              </button>
            </div>
            <p class="api-info-hint">
              ⚠️ 修改配置后需要重启应用才能生效
            </p>
          </div>
        </div>
      </section>

      <!-- Data Management -->
      <section class="settings-section">
        <h3 class="section-title">数据管理</h3>
        <p class="section-desc">管理应用数据，清除操作不可恢复</p>
        <div class="data-actions">
          <button class="btn-data primary" @click="exportData">导出数据</button>
          <button class="btn-data primary" @click="importData">导入数据</button>
          <button
            class="btn-data"
            :disabled="isClearing"
            @click="clearConversations"
          >
            清除对话记录
          </button>
          <button
            class="btn-data"
            :disabled="isClearing"
            @click="clearMemory"
          >
            清除记忆数据
          </button>
          <button
            class="btn-data danger"
            :disabled="isClearing"
            @click="clearAllData"
          >
            清除所有数据
          </button>
        </div>
      </section>
      <!-- About -->
      <section class="settings-section about-section">
        <h3 class="section-title">关于</h3>
        <div class="about-panel">
          <div class="about-head">
            <div class="about-head-copy">
              <span class="about-kicker">GoRabbit</span>
              <p class="about-summary">GoRabbit 是一款面向个人效率与团队协作的 AI 智能体桌面工作台，支持多模型接入、Agent 协同、工具调用、知识库与工作流执行。</p>
            </div>
            <span class="about-badge">当前版本 v{{ appVersion }}</span>
          </div>
          <div class="about-meta">
            <div class="about-item">
              <span class="about-label">产品定位</span>
              <span class="about-value">让 AI 从对话回答进一步走向任务承接与结果交付</span>
            </div>
            <div class="about-item">
              <span class="about-label">技术支持</span>
              <span class="about-value">NeoVerseAi &amp; krTalk</span>
            </div>
          </div>
          <p class="about-copy">适合文档写作、知识整理、代码协作、自动化执行和业务流程串联等场景，帮助你在一个桌面工作区内完成从输入需求到推进执行的闭环。</p>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.settings-view {
  padding: 24px;
  max-width: 680px;
  margin: 0 auto;
}

.view-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 28px;
}

.view-title {
  font-size: 20px;
  font-weight: 600;
  color: var(--color-text);
}

/* ===== Settings Sections ===== */
.settings-sections {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.settings-section {
  padding: 20px;
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
}

.section-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--color-text);
  margin-bottom: 2px;
}

.section-desc {
  font-size: 13px;
  color: var(--color-text-secondary);
  margin-bottom: 14px;
}

/* ===== Theme Options ===== */
.theme-options {
  display: flex;
  gap: 12px;
}

.theme-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 4px;
  border-radius: var(--radius);
  background: transparent;
  border: 2px solid transparent;
  transition: all var(--transition);
}

.theme-btn:hover {
  border-color: var(--color-border);
}

.theme-btn.active {
  border-color: var(--color-primary);
}

.theme-preview {
  width: 100px;
  height: 64px;
  border-radius: 6px;
  overflow: hidden;
  border: 1px solid var(--preview-border);
  background: var(--preview-shell-bg);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.16),
    0 10px 18px color-mix(in srgb, var(--color-primary) 10%, transparent);
}

.preview-bar {
  height: 14px;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 0 6px;
  background: var(--preview-bar-bg);
  border-bottom: 1px solid var(--preview-border);
}

.preview-content {
  padding: 6px 8px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  background: var(--preview-canvas-bg);
}

.preview-dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: var(--preview-dot);
  flex-shrink: 0;
}

.preview-dot-secondary {
  background: var(--preview-dot-secondary);
}

.preview-dot-tertiary {
  background: var(--preview-dot-tertiary);
}

.preview-chip {
  margin-left: auto;
  width: 18px;
  height: 6px;
  border-radius: 999px;
  background: var(--preview-accent);
  opacity: 0.95;
}

.preview-card {
  padding: 6px;
  border-radius: 5px;
  border: 1px solid var(--preview-card-border);
  background: var(--preview-card-bg);
}

.preview-card-primary {
  background: var(--preview-card-primary-bg);
  border-color: var(--preview-card-primary-border);
}

.preview-card-secondary {
  background: var(--preview-card-secondary-bg);
}

.preview-line {
  height: 4px;
  border-radius: 999px;
  width: 100%;
  background: var(--preview-line-bg);
}

.preview-line.short {
  width: 60%;
  margin-top: 4px;
  background: var(--preview-accent-soft);
}

.preview-line.subtle {
  width: 72%;
  background: var(--preview-line-soft);
}

.theme-label {
  font-size: 12px;
  color: var(--color-text-secondary);
  font-weight: 500;
}

.theme-btn.active .theme-label {
  color: var(--color-primary);
}

/* ===== Form Select ===== */
.form-select {
  padding: 8px 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-bg);
  color: var(--color-text);
  font-size: 14px;
  min-width: 200px;
  cursor: pointer;
  transition: border-color var(--transition);
}

.form-select:focus {
  border-color: var(--color-primary);
  outline: none;
}

.form-input {
  padding: 8px 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-bg);
  color: var(--color-text);
  font-size: 14px;
  min-width: 200px;
  transition: border-color var(--transition);
}

.form-input:focus {
  border-color: var(--color-primary);
  outline: none;
}

.setting-hint {
  font-size: 12px;
  color: var(--color-text-muted);
  margin-top: 6px;
}

/* ===== Setting Row (toggle) ===== */
.setting-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.setting-row-inline {
  gap: 16px;
}

.setting-info .section-desc {
  margin-bottom: 0;
}

.section-title-sm {
  font-size: 14px;
  margin-bottom: 4px;
}

/* ===== Resource Storage ===== */
.storage-root-panel {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 18px;
  padding: 16px 18px;
  border-radius: 16px;
  border: 1px solid var(--color-border);
  background: linear-gradient(180deg, var(--surface-card-strong) 0%, color-mix(in srgb, var(--surface-card-muted) 94%, transparent) 100%);
}

.storage-root-copy {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  flex: 1;
}

.storage-root-label {
  font-size: 12px;
  font-weight: 700;
  color: var(--color-primary);
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.storage-path-input {
  padding: 12px 14px;
  border-radius: 12px;
  border: 1px solid var(--color-border);
  background: var(--color-bg);
  color: var(--color-text);
  font-size: 13px;
  line-height: 1.5;
  word-break: break-all;
}

.storage-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
}

.storage-preview-card {
  margin-top: 16px;
  padding: 16px 18px;
  border-radius: 16px;
  border: 1px solid var(--color-border);
  background: var(--color-bg);
}

.storage-preview-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}

.storage-preview-title {
  font-size: 14px;
  font-weight: 700;
  color: var(--color-text);
}

.storage-preview-meta {
  font-size: 12px;
  color: var(--color-text-muted);
}

.storage-preview-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.storage-preview-item {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.storage-preview-item-label {
  font-size: 12px;
  font-weight: 600;
  color: var(--color-text-secondary);
}

.storage-preview-path {
  padding: 9px 10px;
  border-radius: 10px;
  background: color-mix(in srgb, var(--color-primary) 5%, var(--color-bg-secondary));
  border: 1px dashed color-mix(in srgb, var(--color-primary) 18%, var(--color-border));
  color: var(--color-text);
  font-size: 12px;
  line-height: 1.5;
  word-break: break-all;
}

/* ===== Clock Settings ===== */
.clock-preview-panel {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
  padding: 16px 18px;
  margin-bottom: 16px;
  border-radius: 16px;
  border: 1px solid var(--color-border);
  background: linear-gradient(180deg, var(--surface-card-strong) 0%, color-mix(in srgb, var(--surface-card-muted) 94%, transparent) 100%);
}

.clock-preview-copy {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.clock-preview-label {
  font-size: 12px;
  font-weight: 700;
  color: var(--color-primary);
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.clock-style-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin: 16px 0;
}

.clock-style-card {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 12px;
  padding: 14px;
  border-radius: 16px;
  border: 1px solid var(--color-border);
  background: var(--color-bg);
  text-align: left;
  transition: border-color var(--transition), transform var(--transition), box-shadow var(--transition), background var(--transition);
}

.clock-style-card:hover:not(:disabled) {
  transform: translateY(-1px);
  border-color: color-mix(in srgb, var(--color-primary) 28%, var(--color-border));
  box-shadow: var(--shadow-sm);
}

.clock-style-card.active {
  border-color: var(--color-primary);
  background: color-mix(in srgb, var(--color-primary) 6%, var(--color-bg));
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--color-primary) 12%, transparent);
}

.clock-style-card:disabled {
  opacity: 0.58;
  cursor: not-allowed;
}

.clock-style-copy {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.clock-style-name {
  font-size: 14px;
  font-weight: 700;
  color: var(--color-text);
}

.clock-style-desc {
  font-size: 12px;
  color: var(--color-text-muted);
  line-height: 1.45;
}

.clock-style-demo {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 98px;
  overflow: hidden;
  padding: 16px 18px 18px;
  border-radius: 16px;
  border: 1px solid color-mix(in srgb, var(--color-border) 88%, transparent);
  background: linear-gradient(180deg, color-mix(in srgb, var(--surface-card-strong) 98%, rgba(255, 255, 255, 0.12) 2%) 0%, color-mix(in srgb, var(--surface-card-muted) 96%, transparent) 100%);
}

.clock-style-demo :deep(.clock-display) {
  width: 100%;
}

.clock-style-demo :deep(.clock-display.variant-flip) {
  gap: 10px;
}

.clock-style-demo :deep(.clock-display.variant-flip .clock-main) {
  gap: 12px;
  padding: 0 4px;
}

.clock-style-demo :deep(.clock-display.variant-flip.compact) {
  --clock-digit-size: 16px;
  --clock-separator-size: 14px;
  --clock-subline-size: 10px;
  --clock-main-gap: 7px;
  padding: 4px 2px 2px;
}

.clock-style-demo :deep(.clock-display.variant-flip.compact .clock-segment) {
  min-width: 2.95ch;
}

.clock-style-demo :deep(.clock-display.variant-flip.compact .flip-card) {
  min-width: 2.95ch;
  height: calc(var(--clock-digit-size) * 1.9);
  border-radius: 10px;
}

.clock-style-demo :deep(.clock-display.variant-flip .clock-subline) {
  padding-left: 10px;
  margin-top: 6px;
}

.clock-setting-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px 16px;
  align-items: start;
}

.clock-setting-grid > .setting-row,
.clock-setting-grid > .form-group {
  padding: 14px 16px;
  border-radius: 14px;
  border: 1px solid var(--color-border);
  background: var(--color-bg);
}

.clock-setting-grid > .form-group {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-height: 0;
}

.clock-setting-grid > .form-group > .section-desc {
  margin: 0;
  line-height: 1.4;
}

.clock-setting-grid > .form-group > .settings-select {
  width: 100%;
  min-width: 0;
}

.disabled {
  opacity: 0.62;
}

.toggle-switch input:disabled + .toggle-slider {
  opacity: 0.5;
  cursor: not-allowed;
}

@media (max-width: 760px) {
  .storage-root-panel,
  .clock-preview-panel,
  .clock-style-grid,
  .clock-setting-grid {
    grid-template-columns: 1fr;
  }

  .storage-root-panel,
  .clock-preview-panel {
    flex-direction: column;
    align-items: flex-start;
  }

  .storage-actions {
    justify-content: flex-start;
  }

  .storage-preview-header {
    flex-direction: column;
    align-items: flex-start;
  }

  .learning-option-row {
    grid-template-columns: 1fr;
    gap: 10px;
  }

  .learning-status-text,
  .btn-learning-trigger {
    justify-self: start;
  }
}

/* ===== Learning Options ===== */
.learning-options {
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px solid var(--color-border);
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.learning-option-row {
  display: grid;
  grid-template-columns: 112px minmax(0, 1fr);
  gap: 14px 18px;
  align-items: center;
  padding: 12px 14px;
  border-radius: 14px;
  border: 1px solid var(--color-border);
  background: var(--color-bg);
}

.learning-option-row-select {
  align-items: center;
}

.learning-label {
  margin: 0;
  min-width: 0;
  align-self: center;
  font-size: 13px;
  line-height: 1.45;
  color: var(--color-text-secondary);
}

.learning-option-row > .settings-select {
  width: 100%;
  min-width: 0;
}

.learning-status-text,
.btn-learning-trigger {
  justify-self: end;
}

.learning-status-text {
  font-size: 13px;
  color: var(--color-text-muted);
  font-family: monospace;
}

.settings-select-sm {
  min-width: 0;
}

.btn-learning-trigger {
  padding: 6px 16px;
  border-radius: var(--radius);
  background: var(--color-primary);
  border: 1px solid transparent;
  color: #fff;
  font-size: 13px;
  cursor: pointer;
  transition: all var(--transition);
}

.btn-learning-trigger:hover:not(:disabled) {
  opacity: 0.9;
}

.btn-learning-trigger:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

/* ===== Toggle Switch ===== */
.toggle-switch {
  position: relative;
  display: inline-block;
  width: 44px;
  height: 24px;
  cursor: pointer;
  flex-shrink: 0;
}

.toggle-switch input {
  opacity: 0;
  width: 0;
  height: 0;
  position: absolute;
}

.toggle-slider {
  position: absolute;
  inset: 0;
  background: var(--color-bg-tertiary);
  border-radius: 12px;
  transition: background var(--transition);
}

.toggle-slider::before {
  content: '';
  position: absolute;
  width: 18px;
  height: 18px;
  left: 3px;
  bottom: 3px;
  background: #fff;
  border-radius: 50%;
  transition: transform var(--transition);
}

.toggle-switch input:checked + .toggle-slider {
  background: var(--color-primary);
}

.toggle-switch input:checked + .toggle-slider::before {
  transform: translateX(20px);
}

/* ===== Data Actions ===== */
.data-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.btn-data {
  padding: 8px 16px;
  border-radius: var(--radius);
  background: var(--color-bg);
  border: 1px solid var(--color-border);
  color: var(--color-text-secondary);
  font-size: 13px;
  transition: all var(--transition);
}

.btn-data:hover:not(:disabled) {
  border-color: var(--color-text-muted);
  color: var(--color-text);
}

.btn-data.primary {
  border-color: var(--color-primary);
  color: var(--color-primary);
}

.btn-data.primary:hover {
  background: var(--color-primary-light);
}

.btn-data.danger:hover:not(:disabled) {
  border-color: var(--color-danger);
  color: var(--color-danger);
  background: rgba(239, 68, 68, 0.05);
}

.btn-data:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

/* ===== Exec Config ===== */
.exec-config {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.exec-row {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.exec-label {
  font-size: 13px;
  color: var(--color-text-secondary);
}

.exec-label b {
  color: var(--color-primary);
  font-weight: 600;
}

.exec-slider {
  width: 100%;
  accent-color: var(--color-primary);
  cursor: pointer;
}

.exec-ticks {
  display: flex;
  justify-content: space-between;
  font-size: 11px;
  color: var(--color-text-muted);
}

/* ===== About ===== */
.about-panel {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.about-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}

.about-head-copy {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
  flex: 1 1 360px;
}

.about-kicker {
  display: inline-flex;
  align-items: center;
  width: fit-content;
  padding: 6px 10px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--color-primary) 14%, var(--color-border));
  background: color-mix(in srgb, var(--color-primary) 8%, var(--color-bg));
  color: var(--color-primary);
  font-size: 12px;
  font-weight: 700;
}

.about-summary {
  margin: 0;
  color: var(--color-text);
  font-size: 15px;
  line-height: 1.75;
}

.about-badge {
  display: inline-flex;
  align-items: center;
  min-height: 34px;
  padding: 0 12px;
  border-radius: 999px;
  background: var(--color-bg);
  border: 1px solid var(--color-border);
  color: var(--color-text);
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
}

.about-meta {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.about-item {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 14px 16px;
  border-radius: 16px;
  border: 1px solid var(--color-border);
  background: var(--color-bg);
}

.about-label {
  font-size: 11px;
  color: var(--color-text-muted);
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.about-value {
  font-size: 14px;
  font-weight: 500;
  color: var(--color-text);
  line-height: 1.6;
}

.about-copy {
  margin: 0;
  color: var(--color-text-secondary);
  font-size: 13px;
  line-height: 1.7;
}

@media (max-width: 760px) {
  .about-meta {
    grid-template-columns: 1fr;
  }
}

/* ===== Loading ===== */
.loading-hint {
  padding: 48px;
  text-align: center;
  color: var(--color-text-muted);
  font-size: 14px;
}

/* ===== API Server ===== */
.api-config {
  margin-top: 16px;
  padding-top: 16px;
  border-top: 1px solid var(--color-border);
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.api-field {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.api-label {
  font-size: 13px;
  font-weight: 500;
  color: var(--color-text);
}

.api-input {
  padding: 10px 14px;
  border-radius: var(--radius);
  border: 1px solid var(--color-border);
  background: var(--color-bg);
  color: var(--color-text);
  font-size: 13px;
  font-family: inherit;
  transition: all var(--transition);
}

.api-input:focus {
  outline: none;
  border-color: var(--color-primary);
}

.api-key-row {
  display: flex;
  gap: 8px;
}

.api-key-row .api-input {
  flex: 1;
}

.api-info {
  padding: 16px;
  border-radius: var(--radius);
  background: var(--color-bg);
  border: 1px solid var(--color-border);
}

.api-info-text {
  margin: 0 0 12px 0;
  font-size: 13px;
  color: var(--color-text-secondary);
}

.api-info-text strong {
  color: var(--color-text);
}

.api-info-text code {
  padding: 2px 6px;
  border-radius: 4px;
  background: var(--color-bg-secondary);
  color: var(--color-primary);
  font-family: monospace;
  font-size: 12px;
}

.api-example-wrapper {
  position: relative;
}

.api-example {
  margin: 8px 0;
  padding: 12px 60px 12px 12px;
  border-radius: var(--radius);
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border);
  font-family: monospace;
  font-size: 11px;
  color: var(--color-text-secondary);
  overflow-x: auto;
  white-space: pre;
}

.btn-copy-example {
  position: absolute;
  top: 16px;
  right: 8px;
  padding: 6px 12px;
  border-radius: var(--radius);
  border: 1px solid var(--color-border);
  background: var(--color-bg);
  color: var(--color-text);
  font-size: 12px;
  cursor: pointer;
  transition: all var(--transition);
}

.btn-copy-example:hover {
  background: var(--color-bg-secondary);
  border-color: var(--color-primary);
}

.api-info-hint {
  margin: 12px 0 0 0;
  font-size: 12px;
  color: var(--color-warning);
}
</style>
