<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import type { EnvCheckResult } from '../../shared/types'
import { useToast } from '../composables/useToast'

const toast = useToast()

interface CheckDefinition {
  name: string
  label: string
  autoActionLabel?: string
}

interface CheckItem extends CheckDefinition {
  status: 'pending' | 'checking' | 'pass' | 'warn' | 'fail'
  message: string
  details?: string
  fixable: boolean
  fixing?: boolean
}

interface SystemInfo {
  platform: string
  arch: string
  nodeVersion: string
  runtimeNodeVersion: string
  systemNodeVersion: string
  nodeSource: 'system' | 'runtime' | string
  electronVersion: string
  totalMemory: string
  freeMemory: string
  cpus: string
  hostname: string
  uptime: string
  osRelease?: string
}

const CHECK_DEFINITIONS: CheckDefinition[] = [
  { name: 'nodejs', label: 'Node.js 运行时', autoActionLabel: '自动安装' },
  { name: 'dependencies', label: '依赖完整性', autoActionLabel: '自动安装' },
  { name: 'network', label: '网络连接' },
  { name: 'dns', label: 'DNS 解析' },
  { name: 'disk', label: '内存余量' },
  { name: 'permissions', label: '数据目录权限', autoActionLabel: '自动修复' },
  { name: 'database', label: '数据库连接', autoActionLabel: '重建数据库' },
  { name: 'proxy', label: '代理设置' }
]

const STATUS_MAP: Record<EnvCheckResult['status'], CheckItem['status']> = {
  ok: 'pass',
  warning: 'warn',
  error: 'fail'
}

const STATUS_META: Record<CheckItem['status'], { label: string; tone: string }> = {
  pending: { label: '待检测', tone: 'is-muted' },
  checking: { label: '检测中', tone: 'is-primary' },
  pass: { label: '正常', tone: 'is-success' },
  warn: { label: '警告', tone: 'is-warning' },
  fail: { label: '异常', tone: 'is-danger' }
}

function createChecks(): CheckItem[] {
  return CHECK_DEFINITIONS.map(definition => ({
    ...definition,
    status: 'pending',
    message: '等待检测',
    details: '',
    fixable: false,
    fixing: false
  }))
}

const checks = ref<CheckItem[]>(createChecks())
const isRunning = ref(false)
const isFixingAll = ref(false)
const guideLoadingNames = ref(new Set<string>())
const progressText = ref('')
const systemInfo = ref<SystemInfo | null>(null)
let removeProgressListener: (() => void) | null = null

const passCount = computed(() => checks.value.filter(item => item.status === 'pass').length)
const warnCount = computed(() => checks.value.filter(item => item.status === 'warn').length)
const failCount = computed(() => checks.value.filter(item => item.status === 'fail').length)
const hasAutoFixableFailures = computed(() =>
  checks.value.some(item => item.fixable && (item.status === 'fail' || item.status === 'warn'))
)

function applyResults(results: EnvCheckResult[]) {
  const resultMap = new Map(results.map(result => [result.name, result]))

  checks.value = checks.value.map(item => {
    const result = resultMap.get(item.name)
    if (!result) {
      return {
        ...item,
        status: 'warn',
        message: '当前检测未返回该项结果',
        details: '',
        fixable: false
      }
    }

    return {
      ...item,
      status: STATUS_MAP[result.status],
      message: result.message,
      details: result.details || '',
      fixable: result.fixable
    }
  })
}

async function loadSystemInfo() {
  try {
    systemInfo.value = await window.api.envGetSystemInfo() as unknown as SystemInfo
  } catch (error) {
    console.error('Failed to get system info:', error)
  }
}

async function runAllChecks(silent = false) {
  isRunning.value = true
  progressText.value = '准备检测环境...'

  checks.value = checks.value.map(item => ({
    ...item,
    status: 'checking',
    message: '正在检测...',
    details: ''
  }))

  try {
    const results = await window.api.envCheckAll()
    applyResults(results)
    await loadSystemInfo()

    if (!silent) {
      if (failCount.value === 0 && warnCount.value === 0) {
        toast.success('环境检测全部通过')
      } else if (failCount.value > 0) {
        toast.warning(`检测完成，${failCount.value} 项异常需要处理`)
      } else {
        toast.info(`检测完成，${warnCount.value} 项需要关注`)
      }
    }
  } catch (error) {
    console.error('Environment check failed:', error)
    checks.value = checks.value.map(item => ({
      ...item,
      status: item.status === 'checking' ? 'fail' : item.status,
      message: item.status === 'checking' ? '检测失败' : item.message
    }))

    if (!silent) {
      toast.error('环境检测失败')
    }
  } finally {
    isRunning.value = false
    progressText.value = ''
  }
}

function getAutoFixButtonLabel(item: CheckItem): string {
  if (item.fixing) {
    return item.autoActionLabel ? `${item.autoActionLabel}中...` : '修复中...'
  }

  return item.autoActionLabel || '自动修复'
}

function mergeGuideDetails(current: string | undefined, next: string | undefined): string {
  if (!next?.trim()) return current || ''
  if (!current?.trim()) return next
  if (current.includes(next)) return current
  return `${current}\n\n${next}`
}

async function requestManualGuide(item: CheckItem) {
  const next = new Set(guideLoadingNames.value)
  next.add(item.name)
  guideLoadingNames.value = next

  try {
    const result = await window.api.envFixItem(item.name, 'manual')
    item.details = mergeGuideDetails(item.details, result.details)
    toast.info(result.message)
  } catch (error) {
    console.error('Failed to load manual guide:', error)
    toast.error('获取手动处理指引失败')
  } finally {
    const updated = new Set(guideLoadingNames.value)
    updated.delete(item.name)
    guideLoadingNames.value = updated
  }
}

async function fixItem(item: CheckItem, rerunAfterFix = true) {
  item.fixing = true
  item.status = 'checking'
  item.message = item.name === 'dependencies'
    ? '正在自动安装 GoRabbit 缺失依赖...'
    : item.name === 'nodejs'
      ? '正在自动准备系统 Node.js...'
      : '正在自动修复...'
  item.details = ''

  try {
    const result = await window.api.envFixItem(item.name, 'auto')
    item.message = result.message
    item.details = result.details || ''

    if (result.success) {
      toast.success(`${item.label} 处理完成`)
      await loadSystemInfo()
      if (rerunAfterFix) {
        await runAllChecks(true)
      }
    } else {
      item.status = 'fail'
      toast.error(result.message)
    }
  } catch (error) {
    console.error('Failed to fix environment item:', error)
    item.status = 'fail'
    item.message = '修复异常'
    item.details = String(error)
    toast.error(`${item.label} 修复异常`)
  } finally {
    item.fixing = false
  }
}

async function fixAll() {
  const fixableItems = checks.value.filter(item => item.fixable && (item.status === 'fail' || item.status === 'warn'))
  if (fixableItems.length === 0) return

  isFixingAll.value = true
  progressText.value = '正在依次执行自动修复...'

  try {
    for (const item of fixableItems) {
      await fixItem(item, false)
    }

    await runAllChecks(true)
  } finally {
    isFixingAll.value = false
    progressText.value = ''
  }
}

function isGuideLoading(name: string): boolean {
  return guideLoadingNames.value.has(name)
}

function getNodeSourceText(info: SystemInfo): string {
  return info.nodeSource === 'system'
    ? '已识别系统 Node.js CLI，可直接用于依赖安装与构建。'
    : '当前显示的是 GoRabbit 内置运行时；若要安装依赖，仍建议补齐系统 Node.js CLI。'
}

onMounted(() => {
  removeProgressListener = window.api.onEnvCheckProgress(progress => {
    progressText.value = `正在检测：${progress.item}（${progress.current}/${progress.total}）`
  })

  void loadSystemInfo()
  void runAllChecks(true)
})

onUnmounted(() => {
  removeProgressListener?.()
  removeProgressListener = null
})
</script>

<template>
  <div class="setup-view workspace-page">
    <section class="hero-shell">
      <div class="hero-copy">
        <span class="hero-kicker">Environment</span>
        <h2 class="view-title">环境检测</h2>
        <p class="view-desc">检查 GoRabbit 当前运行环境，支持在应用内自动安装缺失依赖，并为异常项提供手动处理指引。</p>
      </div>

      <div class="hero-actions">
        <div class="hero-progress">
          <span class="progress-pill is-success">{{ passCount }} 正常</span>
          <span class="progress-pill is-warning">{{ warnCount }} 警告</span>
          <span class="progress-pill is-danger">{{ failCount }} 异常</span>
          <span v-if="progressText" class="progress-text">{{ progressText }}</span>
        </div>

        <div class="hero-button-row">
          <button
            v-if="hasAutoFixableFailures"
            class="btn-secondary btn-warm"
            :disabled="isFixingAll || isRunning"
            @click="fixAll"
          >
            {{ isFixingAll ? '修复中...' : '一键自动修复' }}
          </button>

          <button class="btn-primary" :disabled="isRunning || isFixingAll" @click="runAllChecks()">
            {{ isRunning ? '检测中...' : '重新检测' }}
          </button>
        </div>
      </div>
    </section>

    <div class="summary-grid">
      <article class="summary-card">
        <span class="summary-label">通过项</span>
        <strong class="summary-value is-success">{{ passCount }}</strong>
      </article>
      <article class="summary-card">
        <span class="summary-label">警告项</span>
        <strong class="summary-value is-warning">{{ warnCount }}</strong>
      </article>
      <article class="summary-card">
        <span class="summary-label">异常项</span>
        <strong class="summary-value is-danger">{{ failCount }}</strong>
      </article>
      <article class="summary-card">
        <span class="summary-label">检测项</span>
        <strong class="summary-value">{{ checks.length }}</strong>
      </article>
    </div>

    <section class="panel-shell">
      <div class="panel-head">
        <h3 class="section-title">检测结果</h3>
        <span class="section-tip">自动修复优先处理 Node.js、依赖、目录权限和数据库问题。</span>
      </div>

      <div class="check-grid">
        <article
          v-for="item in checks"
          :key="item.name"
          class="check-card"
          :class="[`is-${item.status}`, { 'is-fixing': item.fixing }]"
        >
          <div class="check-card-head">
            <div class="check-card-meta">
              <span class="status-pill" :class="STATUS_META[item.status].tone">
                {{ STATUS_META[item.status].label }}
              </span>
              <span v-if="item.fixable" class="auto-chip">支持自动处理</span>
            </div>

            <h4 class="check-name">{{ item.label }}</h4>
          </div>

          <p class="check-message">{{ item.message }}</p>
          <pre v-if="item.details" class="check-detail">{{ item.details }}</pre>

          <div class="check-actions">
            <button
              v-if="item.fixable && (item.status === 'fail' || item.status === 'warn')"
              class="btn-secondary btn-accent"
              :disabled="item.fixing || isFixingAll || isRunning"
              @click="fixItem(item)"
            >
              {{ getAutoFixButtonLabel(item) }}
            </button>

            <button
              v-if="item.status === 'fail' || item.status === 'warn'"
              class="btn-ghost"
              :disabled="isGuideLoading(item.name) || item.fixing || isFixingAll"
              @click="requestManualGuide(item)"
            >
              {{ isGuideLoading(item.name) ? '加载中...' : '手动指引' }}
            </button>
          </div>
        </article>
      </div>
    </section>

    <section v-if="systemInfo" class="panel-shell">
      <div class="panel-head">
        <h3 class="section-title">系统信息</h3>
        <span class="section-tip">{{ getNodeSourceText(systemInfo) }}</span>
      </div>

      <div class="info-grid">
        <article class="info-card info-card--highlight">
          <span class="info-label">系统 Node.js</span>
          <strong class="info-value">{{ systemInfo.systemNodeVersion }}</strong>
          <span class="info-caption">用于依赖安装与构建</span>
        </article>

        <article class="info-card">
          <span class="info-label">运行时 Node.js</span>
          <strong class="info-value">{{ systemInfo.runtimeNodeVersion }}</strong>
          <span class="info-caption">当前 Electron 内置版本</span>
        </article>

        <article class="info-card">
          <span class="info-label">Electron</span>
          <strong class="info-value">{{ systemInfo.electronVersion }}</strong>
          <span class="info-caption">桌面容器版本</span>
        </article>

        <article class="info-card">
          <span class="info-label">平台</span>
          <strong class="info-value">{{ systemInfo.platform }} ({{ systemInfo.arch }})</strong>
          <span class="info-caption">系统与架构</span>
        </article>

        <article class="info-card">
          <span class="info-label">内存</span>
          <strong class="info-value">{{ systemInfo.totalMemory }}</strong>
          <span class="info-caption">可用 {{ systemInfo.freeMemory }}</span>
        </article>

        <article class="info-card">
          <span class="info-label">CPU</span>
          <strong class="info-value">{{ systemInfo.cpus }}</strong>
          <span class="info-caption">处理器信息</span>
        </article>

        <article class="info-card">
          <span class="info-label">主机名</span>
          <strong class="info-value">{{ systemInfo.hostname }}</strong>
          <span class="info-caption">运行设备标识</span>
        </article>

        <article class="info-card">
          <span class="info-label">运行时长</span>
          <strong class="info-value">{{ systemInfo.uptime }}</strong>
          <span class="info-caption">系统已运行时间</span>
        </article>
      </div>
    </section>
  </div>
</template>

<style scoped>
.setup-view {
  --panel-surface: linear-gradient(180deg, rgba(255, 255, 255, 0.96) 0%, rgba(246, 249, 255, 0.88) 100%);
  --panel-shadow: 0 24px 56px rgba(114, 143, 184, 0.12);
  --panel-shadow-soft: 0 18px 40px rgba(148, 163, 184, 0.12);
  --panel-inset: inset 0 1px 0 rgba(255, 255, 255, 0.86);
  padding: 24px;
  max-width: 1120px;
  margin: 0 auto;
}

.hero-shell,
.panel-shell {
  position: relative;
  overflow: hidden;
  border-radius: 28px;
  background: var(--panel-surface);
  box-shadow: var(--panel-inset), var(--panel-shadow);
}

.hero-shell {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 24px;
  padding: 28px;
  margin-bottom: 18px;
}

.hero-shell::before,
.panel-shell::before {
  content: '';
  position: absolute;
  inset: 0 auto auto 0;
  width: 100%;
  height: 1px;
  background: linear-gradient(90deg, rgba(255, 255, 255, 0.8), transparent);
}

.hero-copy,
.hero-actions,
.panel-head {
  position: relative;
  z-index: 1;
}

.hero-kicker {
  display: inline-flex;
  align-items: center;
  height: 28px;
  padding: 0 12px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--color-primary) 12%, white);
  color: var(--color-primary);
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.view-title {
  margin: 12px 0 8px;
  font-size: 28px;
  font-weight: 800;
  color: var(--color-text);
}

.view-desc {
  max-width: 620px;
  margin: 0;
  font-size: 14px;
  line-height: 1.75;
  color: var(--color-text-secondary);
}

.hero-actions {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 14px;
  min-width: 320px;
}

.hero-progress,
.hero-button-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 10px;
}

.progress-pill,
.status-pill,
.auto-chip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 32px;
  padding: 0 14px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;
}

.progress-pill.is-success,
.status-pill.is-success {
  background: rgba(22, 163, 74, 0.12);
  color: #148043;
}

.progress-pill.is-warning,
.status-pill.is-warning {
  background: rgba(234, 141, 36, 0.14);
  color: #c46d17;
}

.progress-pill.is-danger,
.status-pill.is-danger {
  background: rgba(225, 29, 72, 0.12);
  color: #c1184b;
}

.status-pill.is-primary {
  background: color-mix(in srgb, var(--color-primary) 12%, white);
  color: var(--color-primary);
}

.status-pill.is-muted {
  background: rgba(148, 163, 184, 0.12);
  color: var(--color-text-muted);
}

.progress-text,
.section-tip,
.info-caption {
  font-size: 12px;
  line-height: 1.6;
  color: var(--color-text-muted);
}

.btn-primary,
.btn-secondary,
.btn-ghost {
  min-height: 40px;
  padding: 0 18px;
  border: none;
  border-radius: 999px;
  font-size: 13px;
  font-weight: 700;
  transition:
    transform 0.18s ease,
    opacity 0.18s ease,
    box-shadow 0.18s ease,
    background 0.18s ease,
    color 0.18s ease;
}

.btn-primary:hover:not(:disabled),
.btn-secondary:hover:not(:disabled),
.btn-ghost:hover:not(:disabled) {
  transform: translateY(-1px);
}

.btn-primary:disabled,
.btn-secondary:disabled,
.btn-ghost:disabled {
  opacity: 0.58;
  cursor: not-allowed;
}

.btn-primary {
  background: linear-gradient(180deg, var(--color-primary) 0%, var(--color-primary-hover) 100%);
  color: #fff;
  box-shadow: 0 16px 30px color-mix(in srgb, var(--color-primary) 26%, transparent);
}

.btn-secondary {
  background: rgba(21, 114, 255, 0.1);
  color: var(--color-primary);
}

.btn-secondary.btn-warm {
  background: linear-gradient(180deg, #f7bb58 0%, #eb9432 100%);
  color: #fff;
  box-shadow: 0 16px 30px rgba(235, 148, 50, 0.26);
}

.btn-secondary.btn-accent {
  background: rgba(16, 105, 255, 0.11);
  color: var(--color-primary);
}

.btn-ghost {
  background: rgba(255, 255, 255, 0.68);
  color: var(--color-text-secondary);
  box-shadow: var(--panel-inset);
}

.summary-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 18px;
}

.summary-card,
.check-card,
.info-card {
  position: relative;
  overflow: hidden;
  border-radius: 24px;
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.94) 0%, rgba(246, 249, 255, 0.88) 100%);
  box-shadow: var(--panel-inset), var(--panel-shadow-soft);
}

.summary-card {
  padding: 18px 20px;
}

.summary-label {
  display: block;
  margin-bottom: 10px;
  font-size: 12px;
  color: var(--color-text-muted);
}

.summary-value {
  font-size: 30px;
  line-height: 1;
  color: var(--color-text);
}

.summary-value.is-success {
  color: #148043;
}

.summary-value.is-warning {
  color: #c46d17;
}

.summary-value.is-danger {
  color: #c1184b;
}

.panel-shell {
  padding: 22px;
  margin-bottom: 18px;
}

.panel-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;
}

.section-title {
  margin: 0;
  font-size: 18px;
  font-weight: 800;
  color: var(--color-text);
}

.check-grid {
  display: grid;
  gap: 14px;
}

.check-card {
  padding: 18px 18px 16px;
}

.check-card::after {
  content: '';
  position: absolute;
  inset: 0 auto auto 0;
  width: 100%;
  height: 4px;
  background: rgba(148, 163, 184, 0.14);
}

.check-card.is-pass::after {
  background: linear-gradient(90deg, rgba(22, 163, 74, 0.78), rgba(22, 163, 74, 0.18));
}

.check-card.is-warn::after {
  background: linear-gradient(90deg, rgba(234, 141, 36, 0.84), rgba(234, 141, 36, 0.18));
}

.check-card.is-fail::after {
  background: linear-gradient(90deg, rgba(225, 29, 72, 0.82), rgba(225, 29, 72, 0.16));
}

.check-card.is-checking::after {
  background: linear-gradient(90deg, rgba(16, 105, 255, 0.82), rgba(16, 105, 255, 0.18));
}

.check-card-head,
.check-card-meta,
.check-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}

.check-card-head {
  justify-content: space-between;
  margin-bottom: 10px;
}

.check-card-meta {
  flex-wrap: wrap;
}

.check-name {
  margin: 0;
  font-size: 16px;
  font-weight: 800;
  color: var(--color-text);
}

.auto-chip {
  background: rgba(16, 105, 255, 0.08);
  color: var(--color-primary);
}

.check-message {
  margin: 0;
  font-size: 14px;
  line-height: 1.75;
  color: var(--color-text-secondary);
}

.check-detail {
  margin: 12px 0 0;
  padding: 14px 16px;
  border-radius: 18px;
  background: rgba(242, 246, 253, 0.88);
  white-space: pre-wrap;
  word-break: break-word;
  font-family: inherit;
  font-size: 12px;
  line-height: 1.72;
  color: var(--color-text-muted);
}

.check-actions {
  justify-content: flex-end;
  flex-wrap: wrap;
  margin-top: 14px;
}

.info-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 14px;
}

.info-card {
  padding: 18px;
}

.info-card--highlight {
  background: linear-gradient(180deg, rgba(236, 244, 255, 0.96) 0%, rgba(247, 250, 255, 0.9) 100%);
}

.info-label {
  display: block;
  margin-bottom: 10px;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.04em;
  color: var(--color-text-muted);
  text-transform: uppercase;
}

.info-value {
  display: block;
  font-size: 18px;
  line-height: 1.45;
  color: var(--color-text);
}

@media (max-width: 960px) {
  .hero-shell {
    flex-direction: column;
  }

  .hero-actions {
    align-items: flex-start;
    min-width: 0;
  }

  .hero-progress,
  .hero-button-row {
    justify-content: flex-start;
  }

  .summary-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .panel-head,
  .check-card-head {
    flex-direction: column;
    align-items: flex-start;
  }

  .check-actions {
    justify-content: flex-start;
  }
}

@media (max-width: 640px) {
  .setup-view {
    padding: 16px;
  }

  .hero-shell,
  .panel-shell {
    padding: 18px;
    border-radius: 24px;
  }

  .summary-grid {
    grid-template-columns: 1fr;
  }

  .view-title {
    font-size: 24px;
  }
}
</style>
