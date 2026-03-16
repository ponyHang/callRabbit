<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../../stores/app.store'
import { evaluateGoRabbitHealth } from '../../utils/goRabbitHealth'
import ClockDisplay from '../common/ClockDisplay.vue'

const emit = defineEmits<{ (e: 'toggle-sidebar'): void }>()

const route = useRoute()
const router = useRouter()
const appStore = useAppStore()
const isMaximized = ref(false)
const healthSnapshot = ref(evaluateGoRabbitHealth([], [], {}))
let healthPollingTimer: ReturnType<typeof setInterval> | null = null

const brandName = computed(() => appStore.config.brandName?.trim() || 'GoRabbit')
const brandSubtitle = computed(() => appStore.config.brandSubtitle?.trim() || '你的本地助理')
const clockEnabled = computed(() => appStore.config.clockEnabled ?? true)
const clockStyle = computed(() => appStore.config.clockStyle ?? 'digital')
const clockHourFormat = computed(() => appStore.config.clockHourFormat ?? 'system')
const clockShowSeconds = computed(() => appStore.config.clockShowSeconds ?? true)
const clockShowDate = computed(() => appStore.config.clockShowDate ?? true)
const clockShowWeekday = computed(() => appStore.config.clockShowWeekday ?? true)
const clockLocale = computed(() => appStore.config.language ?? 'zh-CN')

const shortcutTitle = computed(() => (route.path === '/settings' ? '返回聊天' : '打开设置'))
const brandStatusTitle = computed(() => `GoRabbit ${healthSnapshot.value.label} · ${healthSnapshot.value.detail}`)

function emitPageRefresh() {
  window.dispatchEvent(new Event('page-refresh'))
  window.dispatchEvent(new Event('gorabbit-health-refresh'))
}

function navigateTo(path: string) {
  if (route.path === path) return
  void router.push(path)
}

async function syncWindowState() {
  try {
    isMaximized.value = await window.api.windowIsMaximized()
  } catch {
    isMaximized.value = false
  }
}

async function syncHealthStatus() {
  try {
    const [integrations, mcpServers] = await Promise.all([
      window.api.integrationList(),
      window.api.mcpList()
    ])

    const botIntegrations = (integrations ?? []).filter(item => item.type === 'dingtalk' || item.type === 'feishu')
    const botStatusEntries = await Promise.all(botIntegrations.map(async (item) => {
      try {
        const status = await window.api.integrationBotStatus(item.id)
        return [item.id, status] as const
      } catch {
        return [item.id, { status: 'error', lastHeartbeat: 0 }] as const
      }
    }))

    healthSnapshot.value = evaluateGoRabbitHealth(
      integrations ?? [],
      mcpServers ?? [],
      Object.fromEntries(botStatusEntries)
    )
  } catch {
    healthSnapshot.value = {
      status: 'critical',
      label: '异常',
      hint: '暂时无法读取接入层健康状态，请检查本地服务和 IPC 通信。',
      detail: '健康状态同步失败'
    }
  }
}

function minimizeWindow() {
  void window.api.windowMinimize()
}

async function toggleMaximizeWindow() {
  try {
    isMaximized.value = await window.api.windowToggleMaximize()
  } catch {
    isMaximized.value = false
  }
}

function closeWindow() {
  void window.api.windowClose()
}

onMounted(() => {
  window.addEventListener('resize', syncWindowState)
  window.addEventListener('gorabbit-health-refresh', syncHealthStatus)
  void syncWindowState()
  void syncHealthStatus()
  healthPollingTimer = setInterval(() => {
    void syncHealthStatus()
  }, 15000)
})

onUnmounted(() => {
  window.removeEventListener('resize', syncWindowState)
  window.removeEventListener('gorabbit-health-refresh', syncHealthStatus)
  if (healthPollingTimer) {
    clearInterval(healthPollingTimer)
    healthPollingTimer = null
  }
})
</script>

<template>
  <header class="app-header">
    <div class="header-side header-left no-drag">
      <button class="icon-btn hamburger-btn" aria-label="切换侧边栏" @click="emit('toggle-sidebar')">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round">
          <line x1="3" y1="6" x2="21" y2="6" />
          <line x1="3" y1="12" x2="21" y2="12" />
          <line x1="3" y1="18" x2="21" y2="18" />
        </svg>
      </button>

      <div class="app-brand" :title="brandStatusTitle">
        <span class="brand-mark" :class="`is-${healthSnapshot.status}`">
          <span class="brand-mark-core" />
        </span>
        <div class="brand-copy">
          <span class="brand-name">{{ brandName }}</span>
          <span class="brand-subtitle">{{ brandSubtitle }}</span>
        </div>
      </div>
    </div>

    <div class="header-side header-right no-drag">
      <div v-if="clockEnabled" class="header-clock-shell">
        <ClockDisplay
          compact
          :style-variant="clockStyle"
          :hour-format="clockHourFormat"
          :show-seconds="clockShowSeconds"
          :show-date="clockShowDate"
          :show-weekday="clockShowWeekday"
          :locale="clockLocale"
        />
      </div>

      <button class="icon-btn utility-btn" title="刷新当前页面" @click="emitPageRefresh">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">
          <path d="M21 12a9 9 0 1 1-2.64-6.36" />
          <path d="M21 3v6h-6" />
        </svg>
      </button>

      <button class="icon-btn utility-btn" :title="shortcutTitle" @click="route.path === '/settings' ? navigateTo('/') : navigateTo('/settings')">
        <svg
          v-if="route.path === '/settings'"
          width="17"
          height="17"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.85"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M3 10.5 12 3l9 7.5" />
          <path d="M5 9.5V21h14V9.5" />
        </svg>
        <svg
          v-else
          width="17"
          height="17"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.85"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 8a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 8.92 4.6H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 8c.36.49.83.79 1.51.79H21a2 2 0 1 1 0 4h-.09c-.68 0-1.15.3-1.51.79Z" />
        </svg>
      </button>

      <div class="window-controls">
        <button class="window-btn" title="最小化" @click="minimizeWindow">
          <span class="window-dot window-dot--minimize" />
        </button>
        <button class="window-btn" :title="isMaximized ? '还原' : '最大化'" @click="toggleMaximizeWindow">
          <span class="window-dot window-dot--maximize" />
        </button>
        <button class="window-btn" title="关闭" @click="closeWindow">
          <span class="window-dot window-dot--close" />
        </button>
      </div>
    </div>
  </header>
</template>

<style scoped>
.app-header {
  position: relative;
  display: grid;
  grid-template-columns: minmax(220px, 1fr) minmax(220px, 1fr);
  align-items: center;
  gap: 16px;
  min-height: 80px;
  padding: 18px 22px 16px;
  border-bottom: none;
  background: color-mix(in srgb, var(--surface-card-muted) 92%, transparent);
  -webkit-app-region: drag;
}

.app-header::after {
  display: none;
}

.no-drag {
  -webkit-app-region: no-drag;
}

.header-side {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.header-left {
  justify-self: start;
}

.header-right {
  justify-self: end;
}

.header-clock-shell {
  display: inline-flex;
  align-items: center;
  min-width: 0;
  margin-right: 2px;
  padding-right: 4px;
  border-right: none;
}

.app-brand {
  display: inline-flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.brand-mark {
  position: relative;
  width: 36px;
  height: 36px;
  flex-shrink: 0;
  overflow: visible;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 14px;
  border: none;
  background:
    linear-gradient(180deg, color-mix(in srgb, var(--surface-card-strong) 98%, rgba(255, 255, 255, 0.22) 2%) 0%, color-mix(in srgb, var(--surface-card-muted) 92%, transparent) 100%);
  box-shadow: 0 10px 20px rgba(var(--color-shadow-rgb), 0.08);
  backdrop-filter: blur(18px) saturate(145%);
  -webkit-backdrop-filter: blur(18px) saturate(145%);
}

.brand-mark::before,
.brand-mark::after {
  content: '';
  position: absolute;
  border-radius: 999px;
  pointer-events: none;
}

.brand-mark::before {
  inset: 6px;
  background: radial-gradient(circle, color-mix(in srgb, white 18%, var(--brand-health-color, #ff9a45) 82%) 0%, color-mix(in srgb, var(--brand-health-color, #ff9a45) 42%, transparent) 64%, rgba(255, 255, 255, 0) 100%);
  filter: blur(10px);
  opacity: 0.26;
  animation: brandGlow 3.1s ease-in-out infinite;
}

.brand-mark::after {
  inset: 2px;
  border: 1px solid color-mix(in srgb, white 22%, var(--brand-health-color, #ff9a45) 78%);
  opacity: 0.16;
  animation: brandRing 3.1s ease-out infinite;
}

.brand-mark.is-healthy {
  --brand-health-color: #28c76f;
}

.brand-mark.is-attention {
  --brand-health-color: #f6bd42;
}

.brand-mark.is-critical {
  --brand-health-color: #f46b63;
}

.brand-mark-core {
  width: 14px;
  height: 14px;
  border-radius: 999px;
  background:
    radial-gradient(circle at 30% 26%, rgba(255, 255, 255, 0.9) 0%, rgba(255, 255, 255, 0.42) 24%, rgba(255, 255, 255, 0) 32%),
    radial-gradient(circle at 32% 30%, color-mix(in srgb, white 70%, var(--brand-health-color, #ff9a45) 30%) 0%, var(--brand-health-color, #ff9a45) 60%, color-mix(in srgb, var(--brand-health-color, #ff9a45) 74%, black 26%) 100%);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.54),
    0 0 18px color-mix(in srgb, var(--brand-health-color, #ff9a45) 26%, transparent);
  animation: brandPulse 2.6s ease-in-out infinite;
}

@keyframes brandPulse {
  0%,
  100% {
    transform: scale(0.96);
    opacity: 0.9;
  }

  50% {
    transform: scale(1.04);
    opacity: 1;
  }
}

@keyframes brandGlow {
  0%,
  100% {
    transform: scale(0.94);
    opacity: 0.16;
  }

  50% {
    transform: scale(1.18);
    opacity: 0.34;
  }
}

@keyframes brandRing {
  0% {
    transform: scale(0.92);
    opacity: 0;
  }

  28% {
    opacity: 0.18;
  }

  100% {
    transform: scale(1.36);
    opacity: 0;
  }
}

.brand-copy {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.brand-name {
  font-size: 17px;
  font-weight: 700;
  color: var(--color-text);
  line-height: 1.2;
}

.brand-subtitle {
  font-size: 12px;
  color: var(--color-text-muted);
  line-height: 1.2;
}

.icon-btn,
.window-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  flex-shrink: 0;
  border-radius: 999px;
  border: none;
  background: color-mix(in srgb, var(--surface-card) 96%, transparent);
  color: var(--color-text-secondary);
  box-shadow: 0 8px 18px rgba(var(--color-shadow-rgb), 0.05);
  transition:
    color var(--transition),
    border-color var(--transition),
    background var(--transition),
    transform var(--transition);
}

.icon-btn:hover,
.window-btn:hover {
  color: var(--color-text);
  background: color-mix(in srgb, var(--color-primary) 8%, var(--surface-card));
  transform: translateY(-1px);
}

.utility-btn {
  color: var(--color-text-secondary);
}

.hamburger-btn {
  display: none;
}

.window-controls {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-left: 4px;
  padding-left: 4px;
  border-left: none;
}

.window-dot {
  width: 12px;
  height: 12px;
  border-radius: 999px;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.46);
}

.window-dot--minimize {
  background: linear-gradient(180deg, #ffd66b 0%, #f6bd42 100%);
}

.window-dot--maximize {
  background: linear-gradient(180deg, #75df8a 0%, #4ac36a 100%);
}

.window-dot--close {
  background: linear-gradient(180deg, #ff8d83 0%, #f46b63 100%);
}

:global([data-theme='dark']) .app-header {
  background: color-mix(in srgb, var(--surface-base) 92%, #101725 8%);
}

:global([data-theme='dark']) .app-header::after {
  background: color-mix(in srgb, var(--border-strong) 90%, transparent);
}

:global([data-theme='dark']) .brand-mark,
:global([data-theme='dark']) .icon-btn,
:global([data-theme='dark']) .window-btn {
  background: color-mix(in srgb, var(--surface-card) 96%, transparent);
  box-shadow: 0 8px 18px rgba(0, 0, 0, 0.18);
}

:global([data-theme='dark']) .icon-btn:hover,
:global([data-theme='dark']) .window-btn:hover {
  background: color-mix(in srgb, var(--color-primary) 12%, var(--surface-card));
}

@media (max-width: 1260px) {
  .header-clock-shell :deep(.clock-subline) {
    display: none;
  }
}

@media (max-width: 1120px) {
  .header-clock-shell {
    display: none;
  }
}

@media (max-width: 1024px) {
  .app-header {
    grid-template-columns: auto 1fr;
  }

  .hamburger-btn {
    display: inline-flex;
  }
}

@media (max-width: 720px) {
  .app-header {
    padding: 14px 16px;
    min-height: 72px;
  }

  .brand-subtitle {
    display: none;
  }

  .window-controls {
    gap: 6px;
    margin-left: 0;
    padding-left: 10px;
  }
}

@media (max-width: 560px) {
  .brand-copy {
    display: none;
  }

  .icon-btn,
  .window-btn {
    width: 34px;
    height: 34px;
  }
}
</style>
