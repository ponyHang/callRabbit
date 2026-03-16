<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import type { EnvCheckResult } from '../../shared/types'
import { useToast } from '../composables/useToast'

const toast = useToast()

interface SecurityCheckDefinition {
  name: string
  label: string
  category: string
}

interface SecurityCheck extends SecurityCheckDefinition {
  status: 'pending' | 'checking' | 'pass' | 'warn' | 'fail'
  message: string
  detail?: string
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
}

const CHECK_DEFINITIONS: SecurityCheckDefinition[] = [
  { name: 'network', label: '网络连接', category: '网络' },
  { name: 'dns', label: 'DNS 解析', category: '网络' },
  { name: 'proxy', label: '代理设置', category: '网络' },
  { name: 'api_openai', label: 'OpenAI API', category: 'API' },
  { name: 'api_anthropic', label: 'Anthropic API', category: 'API' },
  { name: 'api_deepseek', label: 'DeepSeek API', category: 'API' },
  { name: 'file_permissions', label: '敏感文件权限', category: '安全' },
  { name: 'data_directory', label: '数据目录', category: '安全' },
  { name: 'key_encryption', label: '密钥加密', category: '安全' },
  { name: 'db_integrity', label: '数据库完整性', category: '安全' }
]

const STATUS_MAP: Record<EnvCheckResult['status'], SecurityCheck['status']> = {
  ok: 'pass',
  warning: 'warn',
  error: 'fail'
}

const STATUS_META: Record<SecurityCheck['status'], { label: string; tone: string }> = {
  pending: { label: '待扫描', tone: 'is-muted' },
  checking: { label: '扫描中', tone: 'is-primary' },
  pass: { label: '正常', tone: 'is-success' },
  warn: { label: '警告', tone: 'is-warning' },
  fail: { label: '异常', tone: 'is-danger' }
}

function createChecks(): SecurityCheck[] {
  return CHECK_DEFINITIONS.map(definition => ({
    ...definition,
    status: 'pending',
    message: '等待扫描',
    detail: ''
  }))
}

const checks = ref<SecurityCheck[]>(createChecks())
const isScanning = ref(false)
const lastScanTime = ref('')
const systemInfo = ref<SystemInfo | null>(null)

const groupedChecks = computed(() => {
  const groups = new Map<string, SecurityCheck[]>()
  for (const item of checks.value) {
    const existing = groups.get(item.category) || []
    existing.push(item)
    groups.set(item.category, existing)
  }

  return Array.from(groups.entries()).map(([category, items]) => ({ category, items }))
})

const summary = computed(() => ({
  pass: checks.value.filter(item => item.status === 'pass').length,
  warn: checks.value.filter(item => item.status === 'warn').length,
  fail: checks.value.filter(item => item.status === 'fail').length,
  total: checks.value.length
}))

function applyResults(results: EnvCheckResult[]) {
  const resultMap = new Map(results.map(result => [result.name, result]))

  checks.value = checks.value.map(item => {
    const result = resultMap.get(item.name)
    if (!result) {
      return {
        ...item,
        status: 'warn',
        message: '当前扫描未返回该项结果',
        detail: ''
      }
    }

    return {
      ...item,
      status: STATUS_MAP[result.status],
      message: result.message,
      detail: result.details || ''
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

async function runSecurityScan(silent = false) {
  isScanning.value = true

  checks.value = checks.value.map(item => ({
    ...item,
    status: 'checking',
    message: '正在扫描...',
    detail: ''
  }))

  try {
    const results = await window.api.envCheckAll()
    applyResults(results)
    await loadSystemInfo()
    lastScanTime.value = new Date().toLocaleString('zh-CN')

    if (!silent) {
      if (summary.value.fail === 0 && summary.value.warn === 0) {
        toast.success('安全扫描通过')
      } else if (summary.value.fail > 0) {
        toast.warning(`安全扫描完成，${summary.value.fail} 项异常`)
      } else {
        toast.info(`安全扫描完成，${summary.value.warn} 项需要关注`)
      }
    }
  } catch (error) {
    console.error('Security scan failed:', error)
    checks.value = checks.value.map(item => ({
      ...item,
      status: item.status === 'checking' ? 'fail' : item.status,
      message: item.status === 'checking' ? '扫描失败' : item.message
    }))

    if (!silent) {
      toast.error('安全扫描失败')
    }
  } finally {
    isScanning.value = false
  }
}

function getCategoryHint(category: string): string {
  switch (category) {
    case '网络':
      return '关注基础连通性、DNS 与代理环境。'
    case 'API':
      return '4xx 多数是未携带认证信息，并不一定是网络故障。'
    case '安全':
      return '检查数据目录、敏感文件权限和数据库健康度。'
    default:
      return ''
  }
}

function getNodeSourceText(info: SystemInfo): string {
  return info.nodeSource === 'system'
    ? '系统 Node.js CLI 已识别，环境与运行时信息基本一致。'
    : '当前显示的是 GoRabbit 内置运行时，若系统检测缺少 Node.js，请前往环境检测页修复。'
}

onMounted(() => {
  void loadSystemInfo()
  void runSecurityScan(true)
})
</script>

<template>
  <div class="safety-view workspace-page">
    <section class="hero-shell">
      <div class="hero-copy">
        <span class="hero-kicker">Safety</span>
        <h2 class="view-title">安全扫描</h2>
        <p class="view-desc">检查网络、API 可达性、敏感文件权限与数据库健康状态，快速定位当前运行风险。</p>
      </div>

      <div class="hero-actions">
        <div class="hero-progress">
          <span class="progress-pill is-success">{{ summary.pass }} 正常</span>
          <span class="progress-pill is-warning">{{ summary.warn }} 警告</span>
          <span class="progress-pill is-danger">{{ summary.fail }} 异常</span>
        </div>

        <div class="hero-button-row">
          <span v-if="lastScanTime" class="scan-time">上次扫描：{{ lastScanTime }}</span>
          <button class="btn-primary" :disabled="isScanning" @click="runSecurityScan()">
            {{ isScanning ? '扫描中...' : '重新扫描' }}
          </button>
        </div>
      </div>
    </section>

    <div class="summary-grid">
      <article class="summary-card">
        <span class="summary-label">通过项</span>
        <strong class="summary-value is-success">{{ summary.pass }}</strong>
      </article>
      <article class="summary-card">
        <span class="summary-label">警告项</span>
        <strong class="summary-value is-warning">{{ summary.warn }}</strong>
      </article>
      <article class="summary-card">
        <span class="summary-label">异常项</span>
        <strong class="summary-value is-danger">{{ summary.fail }}</strong>
      </article>
      <article class="summary-card">
        <span class="summary-label">扫描项</span>
        <strong class="summary-value">{{ summary.total }}</strong>
      </article>
    </div>

    <section
      v-for="group in groupedChecks"
      :key="group.category"
      class="panel-shell"
    >
      <div class="panel-head">
        <h3 class="section-title">{{ group.category }}</h3>
        <span class="section-tip">{{ getCategoryHint(group.category) }}</span>
      </div>

      <div class="check-grid">
        <article
          v-for="item in group.items"
          :key="item.name"
          class="check-card"
          :class="`is-${item.status}`"
        >
          <div class="check-card-head">
            <span class="status-pill" :class="STATUS_META[item.status].tone">
              {{ STATUS_META[item.status].label }}
            </span>
            <h4 class="check-name">{{ item.label }}</h4>
          </div>

          <p class="check-message">{{ item.message }}</p>
          <pre v-if="item.detail" class="check-detail">{{ item.detail }}</pre>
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
          <span class="info-caption">用于系统级依赖检测</span>
        </article>

        <article class="info-card">
          <span class="info-label">运行时 Node.js</span>
          <strong class="info-value">{{ systemInfo.runtimeNodeVersion }}</strong>
          <span class="info-caption">当前 Electron 内置版本</span>
        </article>

        <article class="info-card">
          <span class="info-label">Electron</span>
          <strong class="info-value">{{ systemInfo.electronVersion }}</strong>
          <span class="info-caption">桌面运行容器</span>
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
          <span class="info-caption">设备标识</span>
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
.safety-view {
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
  align-items: center;
  gap: 10px;
}

.progress-pill,
.status-pill {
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

.scan-time,
.section-tip,
.info-caption {
  font-size: 12px;
  line-height: 1.6;
  color: var(--color-text-muted);
}

.btn-primary {
  min-height: 40px;
  padding: 0 18px;
  border: none;
  border-radius: 999px;
  background: linear-gradient(180deg, var(--color-primary) 0%, var(--color-primary-hover) 100%);
  color: #fff;
  font-size: 13px;
  font-weight: 700;
  box-shadow: 0 16px 30px color-mix(in srgb, var(--color-primary) 26%, transparent);
  transition:
    transform 0.18s ease,
    opacity 0.18s ease;
}

.btn-primary:hover:not(:disabled) {
  transform: translateY(-1px);
}

.btn-primary:disabled {
  opacity: 0.58;
  cursor: not-allowed;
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
  padding: 18px;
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

.check-card-head {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 10px;
}

.check-name {
  margin: 0;
  font-size: 16px;
  font-weight: 800;
  color: var(--color-text);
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

  .panel-head {
    flex-direction: column;
    align-items: flex-start;
  }
}

@media (max-width: 640px) {
  .safety-view {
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

  .check-card-head {
    flex-direction: column;
    align-items: flex-start;
  }
}
</style>
