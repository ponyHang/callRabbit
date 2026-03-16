<script setup lang="ts">
import { computed, inject, onMounted, onUnmounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../../stores/app.store'

defineProps<{
  sidebarOpen: boolean
}>()

const emit = defineEmits<{ (e: 'close'): void }>()

const router = useRouter()
const route = useRoute()
const appStore = useAppStore()
const closeSidebar = inject<() => void>('closeSidebar', () => undefined)
const isNarrow = ref(false)
const logoImage = new URL('../../../../resources/assets/GoRabbitLogo.png', import.meta.url).href
const brandName = computed(() => appStore.config.brandName?.trim() || 'GoRabbit')
const brandSubtitle = computed(() => appStore.config.brandSubtitle?.trim() || '\u4f60\u7684\u672c\u5730\u52a9\u7406')
const footerCopy = computed(() => `${brandName.value}\uFF0C${brandSubtitle.value}`)

function updateBreakpoint() {
  isNarrow.value = window.innerWidth < 900
}

const contextMenu = ref<{ visible: boolean; x: number; y: number; path: string }>({
  visible: false,
  x: 0,
  y: 0,
  path: ''
})

function showContextMenu(event: MouseEvent, path: string) {
  contextMenu.value = { visible: true, x: event.clientX, y: event.clientY, path }
}

function hideContextMenu() {
  contextMenu.value.visible = false
}

function handleRefresh() {
  const path = contextMenu.value.path
  hideContextMenu()
  if (route.path === path) {
    window.dispatchEvent(new CustomEvent('page-refresh'))
    return
  }
  void router.push(path)
}

function onDocumentClick() {
  hideContextMenu()
}

function requestCloseSidebar() {
  closeSidebar()
  emit('close')
}

const iconSvgs = {
  chat: '<svg xmlns="http://www.w3.org/2000/svg" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22z"/></svg>',
  cpu: '<svg xmlns="http://www.w3.org/2000/svg" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M15 2v2"/><path d="M15 20v2"/><path d="M2 15h2"/><path d="M2 9h2"/><path d="M20 15h2"/><path d="M20 9h2"/><path d="M9 2v2"/><path d="M9 20v2"/></svg>',
  users: '<svg xmlns="http://www.w3.org/2000/svg" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  database: '<svg xmlns="http://www.w3.org/2000/svg" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5"/><path d="M3 12a9 3 0 0 0 18 0"/></svg>',
  link: '<svg xmlns="http://www.w3.org/2000/svg" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>',
  skills: '<svg xmlns="http://www.w3.org/2000/svg" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>',
  terminal: '<svg xmlns="http://www.w3.org/2000/svg" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 17 10 11 4 5"/><line x1="12" x2="20" y1="19" y2="19"/></svg>',
  shield: '<svg xmlns="http://www.w3.org/2000/svg" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/></svg>',
  settings: '<svg xmlns="http://www.w3.org/2000/svg" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><line x1="4" x2="4" y1="21" y2="14"/><line x1="4" x2="4" y1="10" y2="3"/><line x1="12" x2="12" y1="21" y2="12"/><line x1="12" x2="12" y1="8" y2="3"/><line x1="20" x2="20" y1="21" y2="16"/><line x1="20" x2="20" y1="12" y2="3"/><line x1="2" x2="6" y1="14" y2="14"/><line x1="10" x2="14" y1="8" y2="8"/><line x1="18" x2="22" y1="16" y2="16"/></svg>',
  agent: '<svg xmlns="http://www.w3.org/2000/svg" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 8V4H8"/><rect width="16" height="12" x="4" y="8" rx="2"/><path d="M2 14h2"/><path d="M20 14h2"/><path d="M15 13v2"/><path d="M9 13v2"/></svg>',
  workflow: '<svg xmlns="http://www.w3.org/2000/svg" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="6" height="6" rx="1"/><rect x="15" y="3" width="6" height="6" rx="1"/><rect x="9" y="15" width="6" height="6" rx="1"/><path d="M6 9v3a3 3 0 0 0 3 3h6a3 3 0 0 0 3-3V9"/><path d="M12 9v6"/></svg>',
  dispatch: '<svg xmlns="http://www.w3.org/2000/svg" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>',
  book: '<svg xmlns="http://www.w3.org/2000/svg" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>',
  platform: '<svg xmlns="http://www.w3.org/2000/svg" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/></svg>'
} as const

type IconName = keyof typeof iconSvgs

interface NavItem {
  path: string
  label: string
  icon: IconName
  accent: string
}

interface NavGroup {
  label?: string
  items: NavItem[]
}

const navGroups: NavGroup[] = [
  {
    label: '\u5de5\u4f5c\u53f0',
    items: [{ path: '/', label: '\u804a\u5929', icon: 'chat', accent: '#2f95ff' }]
  },
  {
    label: '\u80fd\u529b\u914d\u7f6e',
    items: [
      { path: '/models', label: '\u6a21\u578b', icon: 'cpu', accent: '#8e8dff' },
      { path: '/roles', label: '\u89d2\u8272', icon: 'users', accent: '#ff7f6b' },
      { path: '/memory', label: '\u8bb0\u5fc6', icon: 'database', accent: '#34c759' },
      { path: '/integrations', label: '\u96c6\u6210', icon: 'link', accent: '#00bcd4' },
      { path: '/skills', label: '\u6280\u80fd', icon: 'skills', accent: '#ff2d55' },
      { path: '/platforms', label: '\u5f00\u653e\u5e73\u53f0', icon: 'platform', accent: '#ff6b35' },
      { path: '/agents', label: '\u667a\u80fd\u4f53', icon: 'agent', accent: '#5e5ce6' },
      { path: '/workflows', label: '\u5de5\u4f5c\u6d41', icon: 'workflow', accent: '#00c2a8' },
      { path: '/knowledge', label: '\u77e5\u8bc6\u5e93', icon: 'book', accent: '#ff9f0a' },
      { path: '/dispatch-center', label: '\u4efb\u52a1\u4e2d\u5fc3', icon: 'dispatch', accent: '#0a84ff' }
    ]
  },
  {
    label: '\u7cfb\u7edf',
    items: [
      { path: '/setup', label: '\u73af\u5883', icon: 'terminal', accent: '#7d7d84' },
      { path: '/safety', label: '\u5b89\u5168', icon: 'shield', accent: '#ff453a' },
      { path: '/settings', label: '\u8bbe\u7f6e', icon: 'settings', accent: '#8e8e93' }
    ]
  }
]

function navigate(path: string) {
  if (route.path !== path) {
    void router.push(path)
  }
  if (isNarrow.value) requestCloseSidebar()
}

function isActive(path: string): boolean {
  return route.path === path
}

onMounted(() => {
  updateBreakpoint()
  window.addEventListener('resize', updateBreakpoint)
  document.addEventListener('click', onDocumentClick)
})

onUnmounted(() => {
  window.removeEventListener('resize', updateBreakpoint)
  document.removeEventListener('click', onDocumentClick)
})
</script>

<template>
  <aside class="sidebar" :class="{ narrow: isNarrow, 'narrow-open': isNarrow && sidebarOpen }">
    <div class="sidebar-inner">
      <div class="sidebar-top">
        <div class="sidebar-brand">
          <div class="brand-logo-wrap">
            <img
              :src="logoImage"
              :alt="brandName"
              class="brand-logo"
              @error="($event.target as HTMLImageElement).style.display = 'none'"
            />
          </div>

          <div class="brand-copy">
            <span class="brand-title">{{ brandName }}</span>
            <span class="brand-subtitle">{{ brandSubtitle }}</span>
          </div>
        </div>

        <button
          v-if="isNarrow"
          type="button"
          class="mobile-close"
          aria-label="Close sidebar"
          @pointerdown.stop.prevent="requestCloseSidebar"
          @click.stop.prevent="requestCloseSidebar"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>

      <nav class="sidebar-nav">
        <section v-for="(group, groupIndex) in navGroups" :key="groupIndex" class="nav-section">
          <div v-if="group.label" class="nav-group-label">{{ group.label }}</div>

          <div class="nav-card">
            <button
              v-for="item in group.items"
              :key="item.path"
              class="nav-item"
              :class="{ active: isActive(item.path) }"
              @click="navigate(item.path)"
              @contextmenu.prevent="showContextMenu($event, item.path)"
            >
              <span class="nav-icon-wrap" :style="{ '--item-accent': item.accent }">
                <span class="nav-icon" v-html="iconSvgs[item.icon]" />
              </span>

              <span class="nav-copy">
                <span class="nav-label">{{ item.label }}</span>
              </span>

              <span class="nav-chevron" aria-hidden="true">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="m9 18 6-6-6-6" />
                </svg>
              </span>
            </button>
          </div>
        </section>
      </nav>

      <div class="sidebar-footer">
        <span class="footer-copy">{{ footerCopy }}</span>
      </div>
    </div>
  </aside>

  <Teleport to="body">
    <div
      v-if="contextMenu.visible"
      class="context-menu"
      :style="{ left: contextMenu.x + 'px', top: contextMenu.y + 'px' }"
    >
      <button class="context-menu-item" @click="handleRefresh">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="23 4 23 10 17 10" />
          <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
        </svg>
        <span>&#x5237;&#x65B0;</span>
      </button>
    </div>
  </Teleport>
</template>

<style scoped>
.sidebar {
  position: relative;
  z-index: 220;
  display: flex;
  width: var(--sidebar-width);
  min-width: var(--sidebar-width);
  border-radius: 30px;
  border: none;
  background: linear-gradient(180deg, var(--surface-card-strong) 0%, color-mix(in srgb, var(--surface-card-muted) 92%, transparent) 100%);
  box-shadow: 0 18px 36px rgba(var(--color-shadow-rgb), 0.08);
  overflow: hidden;
}

.sidebar-inner {
  display: flex;
  flex: 1;
  min-height: 0;
  flex-direction: column;
  padding: 18px 14px 16px;
}

.sidebar-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 4px 4px 14px;
}

.sidebar-brand {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.brand-logo-wrap {
  width: 42px;
  height: 42px;
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 14px;
  border: none;
  background: linear-gradient(180deg, var(--surface-card-strong) 0%, color-mix(in srgb, var(--surface-card-muted) 92%, transparent) 100%);
  box-shadow: 0 10px 20px rgba(var(--color-shadow-rgb), 0.06);
}

.brand-logo {
  width: 28px;
  height: 28px;
  object-fit: contain;
}

.brand-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.brand-title {
  font-size: 20px;
  font-weight: 700;
  letter-spacing: -0.03em;
  color: var(--color-text);
}

.brand-subtitle {
  font-size: 12px;
  color: var(--color-text-muted);
}

.mobile-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  position: relative;
  z-index: 2;
  width: 34px;
  height: 34px;
  flex-shrink: 0;
  border-radius: 999px;
  border: none;
  background: color-mix(in srgb, var(--surface-card) 96%, transparent);
  color: var(--color-text-secondary);
  -webkit-app-region: no-drag;
  touch-action: manipulation;
  box-shadow: 0 8px 18px rgba(var(--color-shadow-rgb), 0.05);
}

.sidebar-nav {
  flex: 1;
  min-height: 0;
  overflow: auto;
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding-right: 4px;
}

.sidebar-nav::-webkit-scrollbar {
  width: 6px;
}

.sidebar-nav::-webkit-scrollbar-thumb {
  border-radius: 999px;
  background: color-mix(in srgb, var(--color-text-muted) 20%, transparent);
}

.nav-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.nav-group-label {
  padding: 0 10px;
  font-size: 12px;
  font-weight: 600;
  color: var(--color-text-muted);
}

.nav-card {
  overflow: hidden;
  padding: 6px;
  border-radius: 20px;
  border: none;
  background: linear-gradient(180deg, var(--surface-card-strong) 0%, color-mix(in srgb, var(--surface-card-muted) 92%, transparent) 100%);
  box-shadow: 0 10px 22px rgba(var(--color-shadow-rgb), 0.04);
}

.nav-item {
  position: relative;
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 56px;
  padding: 10px 14px;
  border: none;
  border-radius: 16px;
  background: transparent;
  color: var(--color-text);
  cursor: pointer;
  text-align: left;
  transition:
    background var(--transition),
    border-color var(--transition),
    box-shadow var(--transition),
    color var(--transition),
    transform var(--transition);
}

.nav-item + .nav-item {
  margin-top: 4px;
}

.nav-item + .nav-item::before {
  display: none;
}

.nav-item:hover {
  background: var(--control-surface-hover);
  box-shadow: 0 12px 24px rgba(var(--color-shadow-rgb), 0.08);
  transform: translateX(2px);
}

.nav-item.active {
  background: var(--control-surface-active);
  box-shadow: 0 16px 28px color-mix(in srgb, var(--color-primary) 14%, transparent);
}

.nav-item:active {
  transform: translateX(1px) scale(0.995);
}

.nav-item:focus-visible {
  outline: none;
  box-shadow: var(--control-ring-primary);
}

.nav-icon-wrap {
  --item-accent: var(--color-primary);

  width: 32px;
  height: 32px;
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 10px;
  background: linear-gradient(180deg, color-mix(in srgb, var(--item-accent) 88%, white 12%) 0%, color-mix(in srgb, var(--item-accent) 96%, black 4%) 100%);
  color: white;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.28),
    0 10px 18px color-mix(in srgb, var(--item-accent) 24%, transparent);
}

.nav-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.nav-copy {
  min-width: 0;
  flex: 1;
}

.nav-label {
  display: block;
  font-size: 15px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.nav-chevron {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--color-text-muted);
  transition: color var(--transition), transform var(--transition);
}

.nav-item:hover .nav-chevron,
.nav-item.active .nav-chevron {
  transform: translateX(1px);
}

.nav-item.active .nav-chevron {
  color: color-mix(in srgb, var(--color-primary) 58%, var(--color-text));
}

.sidebar-footer {
  padding: 14px 10px 0;
}

.footer-copy {
  font-size: 12px;
  color: var(--color-text-muted);
}

.context-menu {
  position: fixed;
  z-index: 400;
  min-width: 148px;
  padding: 6px;
  border-radius: 16px;
  border: 1px solid var(--border-float);
  background: linear-gradient(180deg, var(--surface-card-strong) 0%, color-mix(in srgb, var(--surface-card-muted) 94%, transparent) 100%);
  box-shadow: var(--shadow-card-medium);
  backdrop-filter: blur(16px);
}

.context-menu-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 10px 12px;
  border: none;
  border-radius: 12px;
  background: transparent;
  color: var(--color-text-secondary);
  font-size: 13px;
  font-weight: 600;
}

.context-menu-item:hover {
  background: color-mix(in srgb, var(--color-primary) 8%, var(--surface-card));
  color: var(--color-text);
}

.sidebar.narrow {
  position: fixed;
  left: 12px;
  top: 12px;
  bottom: 12px;
  width: min(340px, calc(100vw - 24px));
  min-width: 0;
  transform: translateX(-112%);
  transition: transform var(--transition-spring);
}

.sidebar.narrow:not(.narrow-open) {
  pointer-events: none;
}

.sidebar.narrow-open {
  transform: translateX(0);
}

:global([data-theme='dark']) .sidebar {
  background: color-mix(in srgb, var(--surface-base) 92%, #0f1826 8%);
}

:global([data-theme='dark']) .brand-logo-wrap,
:global([data-theme='dark']) .mobile-close,
:global([data-theme='dark']) .nav-card,
:global([data-theme='dark']) .context-menu {
  background: linear-gradient(180deg, var(--surface-card-strong) 0%, color-mix(in srgb, var(--surface-card-muted) 94%, transparent) 100%);
  box-shadow: 0 10px 22px rgba(0, 0, 0, 0.18);
}

:global([data-theme='dark']) .nav-item + .nav-item::before {
  background: color-mix(in srgb, var(--border-strong) 88%, transparent);
}

:global([data-theme='dark']) .nav-item:hover {
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--surface-card-strong) 88%, rgba(255, 255, 255, 0.08) 12%) 0%,
    color-mix(in srgb, var(--color-primary) 12%, var(--surface-card)) 56%,
    color-mix(in srgb, var(--color-primary) 16%, var(--surface-card-muted)) 100%
  );
  box-shadow: 0 16px 30px rgba(0, 0, 0, 0.28);
}

:global([data-theme='dark']) .nav-item {
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.015) 0%, rgba(255, 255, 255, 0.01) 100%);
}

:global([data-theme='dark']) .nav-item.active {
  border-color: color-mix(in srgb, var(--color-primary) 28%, var(--control-border));
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--surface-card-strong) 84%, rgba(255, 255, 255, 0.08) 16%) 0%,
    color-mix(in srgb, var(--color-primary) 16%, var(--surface-card)) 54%,
    color-mix(in srgb, var(--color-primary) 22%, var(--surface-card-muted)) 100%
  );
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.1),
    inset 0 -1px 0 rgba(0, 0, 0, 0.38),
    0 18px 32px rgba(0, 0, 0, 0.34),
    0 0 0 1px color-mix(in srgb, var(--color-primary) 10%, transparent);
}

:global([data-theme='dark']) .nav-icon-wrap {
  background: linear-gradient(
    180deg,
    color-mix(in srgb, white 16%, var(--item-accent) 84%) 0%,
    color-mix(in srgb, black 12%, var(--item-accent) 88%) 100%
  );
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.22),
    0 12px 22px color-mix(in srgb, var(--item-accent) 22%, transparent);
}

@media (max-width: 560px) {
  .sidebar {
    border-radius: 24px;
  }

  .sidebar-inner {
    padding: 16px 12px 14px;
  }
}
</style>

