<script setup lang="ts">
import { nextTick, onMounted, watch } from 'vue'
import AppLayout from './components/layout/AppLayout.vue'
import AppToast from './components/common/AppToast.vue'
import AppConfirmDialog from './components/common/AppConfirmDialog.vue'
import { useAppStore } from './stores/app.store'
import { useThemePreset } from './composables/useThemePreset'

const appStore = useAppStore()
const { applyCurrentPreset, applyPreset } = useThemePreset()

onMounted(async () => {
  await appStore.loadConfig()

  try {
    const presetId = await window.api.configGet('themePreset')
    applyPreset(typeof presetId === 'string' ? presetId : 'default')
  } catch {
    applyCurrentPreset()
  }
})

watch(
  () => appStore.theme,
  async () => {
    await nextTick()
    applyCurrentPreset()
  },
  { flush: 'post' }
)
</script>

<template>
  <AppLayout />
  <AppToast />
  <AppConfirmDialog />
</template>

<style>
:root {
  --color-bg: #f4f7fb;
  --color-bg-secondary: #ffffff;
  --color-bg-tertiary: #e9eef6;
  --color-text: #162235;
  --color-text-secondary: #4b5e78;
  --color-text-muted: #7f90a8;
  --color-border: #d7e0ec;
  --color-primary: #2274d8;
  --color-primary-hover: #195fb3;
  --color-primary-light: #e9f2ff;
  --color-success: #1fa678;
  --color-warning: #d58a27;
  --color-danger: #d94f5e;
  --color-primary-rgb: 34 116 216;
  --color-shadow-rgb: 13 38 76;
  --color-overlay: rgba(12, 26, 46, 0.56);

  --surface-base: #f7f9fc;
  --surface-muted: rgba(255, 255, 255, 0.76);
  --surface-elevated: rgba(255, 255, 255, 0.92);
  --surface-glass: linear-gradient(180deg, rgba(255, 255, 255, 0.88) 0%, rgba(248, 250, 255, 0.82) 100%);
  --border-soft: rgba(126, 148, 175, 0.16);
  --border-strong: rgba(126, 148, 175, 0.24);

  --sidebar-width: 304px;
  --header-height: 60px;
  --page-max-width: 1280px;
  --page-padding: clamp(18px, 1.8vw, 24px);

  --radius-sm: 8px;
  --radius: 10px;
  --radius-lg: 12px;
  --radius-xl: 14px;
  --radius-2xl: 16px;
  --radius-3xl: 20px;

  --shadow-sm: 0 4px 12px rgba(var(--color-shadow-rgb), 0.06);
  --shadow: 0 12px 32px rgba(var(--color-shadow-rgb), 0.1);
  --shadow-lg: 0 20px 48px rgba(var(--color-shadow-rgb), 0.14);
  --focus-ring: 0 0 0 3px rgba(var(--color-primary-rgb), 0.16);
  --transition: 0.2s ease;
  --transition-spring: 0.35s cubic-bezier(0.4, 0, 0.2, 1);
  --transition-smooth: 0.25s cubic-bezier(0.4, 0, 0.2, 1);
}

@media (max-width: 1199px) {
  :root {
    --sidebar-width: 292px;
    --page-padding: 18px;
  }
}

@media (max-width: 899px) {
  :root {
    --sidebar-width: 0px;
    --page-padding: 14px;
  }
}

[data-theme='dark'] {
  --color-bg: #0b1320;
  --color-bg-secondary: #111d2d;
  --color-bg-tertiary: #1a2a3d;
  --color-text: #dae5f7;
  --color-text-secondary: #9aafc8;
  --color-text-muted: #6f839d;
  --color-border: #26384f;
  --color-primary: #4ba3ff;
  --color-primary-hover: #2e94ff;
  --color-primary-light: #11253a;
  --color-success: #2ac592;
  --color-warning: #f2a53f;
  --color-danger: #f17080;
  --color-primary-rgb: 75 163 255;
  --color-shadow-rgb: 0 0 0;
  --color-overlay: rgba(1, 8, 17, 0.72);

  --surface-base: #0f1a2a;
  --surface-muted: rgba(14, 23, 36, 0.8);
  --surface-elevated: rgba(17, 29, 45, 0.9);
  --surface-glass: linear-gradient(180deg, rgba(17, 29, 45, 0.92) 0%, rgba(12, 22, 36, 0.86) 100%);
  --border-soft: rgba(99, 118, 143, 0.22);
  --border-strong: rgba(110, 130, 156, 0.3);

  --shadow-sm: 0 6px 16px rgba(0, 0, 0, 0.2);
  --shadow: 0 14px 34px rgba(0, 0, 0, 0.28);
  --shadow-lg: 0 22px 52px rgba(0, 0, 0, 0.38);
  --focus-ring: 0 0 0 3px rgba(var(--color-primary-rgb), 0.24);
}

* {
  margin: 0;
  padding: 0;
  box-sizing: border-box;
}

html,
body {
  height: 100%;
}

body {
  font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Segoe UI', Roboto, 'Helvetica Neue', Arial, 'Noto Sans SC', sans-serif;
  color: var(--color-text);
  line-height: 1.55;
  overflow: hidden;
  height: 100%;
  background:
    radial-gradient(circle at top right, color-mix(in srgb, var(--color-primary) 9%, transparent) 0%, transparent 30%),
    linear-gradient(180deg, color-mix(in srgb, var(--surface-base) 98%, transparent) 0%, var(--color-bg) 100%);
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  user-select: none;
  -webkit-user-select: none;
}

#app {
  height: 100%;
  display: flex;
}

::selection {
  background: color-mix(in srgb, var(--color-primary) 24%, transparent);
}

input,
textarea,
select,
[contenteditable='true'],
.chat-view .message-content,
.chat-view .message-content *,
.chat-view .message-content::before,
.chat-view .message-content::after {
  user-select: text;
  -webkit-user-select: text;
}

::-webkit-scrollbar {
  width: 8px;
  height: 8px;
}

::-webkit-scrollbar-track {
  background: transparent;
}

::-webkit-scrollbar-thumb {
  background: color-mix(in srgb, var(--color-text-muted) 42%, transparent);
  border-radius: 999px;
  border: 2px solid transparent;
  background-clip: padding-box;
  transition: background var(--transition-smooth);
}

::-webkit-scrollbar-thumb:hover {
  background: color-mix(in srgb, var(--color-text-muted) 72%, transparent);
}

button {
  cursor: pointer;
  border: none;
  font-family: inherit;
  border-radius: var(--radius);
  transition:
    transform var(--transition-smooth),
    box-shadow var(--transition-smooth),
    background-color var(--transition-smooth),
    color var(--transition-smooth),
    border-color var(--transition-smooth),
    opacity var(--transition-smooth);
}

button:focus-visible {
  outline: none;
  box-shadow: var(--focus-ring);
}

button:disabled {
  opacity: 0.58;
  cursor: not-allowed;
}

input,
textarea,
select {
  font-family: inherit;
  -webkit-appearance: none;
  appearance: none;
  border: 1px solid color-mix(in srgb, var(--color-primary) 12%, var(--color-border));
  border-radius: 12px;
  background: color-mix(in srgb, var(--surface-elevated) 96%, transparent);
  color: var(--color-text);
  box-shadow: none;
  transition:
    border-color var(--transition-smooth),
    box-shadow var(--transition-smooth),
    background-color var(--transition-smooth);
}

input::placeholder,
textarea::placeholder {
  color: color-mix(in srgb, var(--color-text-muted) 85%, transparent);
}

input:hover:not(:disabled),
textarea:hover:not(:disabled),
select:hover:not(:disabled) {
  border-color: color-mix(in srgb, var(--color-primary) 22%, var(--color-border));
}

input:focus,
textarea:focus,
select:focus {
  outline: none;
  border-color: color-mix(in srgb, var(--color-primary) 70%, white 30%);
  box-shadow: var(--focus-ring);
}

select {
  background-image: url("data:image/svg+xml,%3Csvg width='12' height='8' viewBox='0 0 12 8' fill='none' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='M1 1.5L6 6.5L11 1.5' stroke='%23888' stroke-width='1.75' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 12px center;
  padding-right: 34px !important;
}

input[type='checkbox'],
input[type='radio'] {
  accent-color: var(--color-primary);
}

[data-theme='dark'] select {
  background-image: url("data:image/svg+xml,%3Csvg width='12' height='8' viewBox='0 0 12 8' fill='none' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='M1 1.5L6 6.5L11 1.5' stroke='%239ab0cb' stroke-width='1.75' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
}

a {
  color: var(--color-primary);
  text-decoration: none;
  transition: color var(--transition-smooth);
}

a:hover {
  color: var(--color-primary-hover);
}

:where(.modal-overlay, .dialog-overlay, .gallery-overlay, .confirm-overlay, .form-overlay, .modal-backdrop, .kb-dialog-overlay) {
  position: fixed !important;
  inset: 0 !important;
  display: flex !important;
  align-items: center !important;
  justify-content: center !important;
  padding: clamp(16px, 3vh, 24px) !important;
  overflow: hidden !important;
  background: color-mix(in srgb, var(--color-overlay) 92%, transparent) !important;
  backdrop-filter: blur(12px);
  z-index: 1000 !important;
}

:where(.modal, .dialog-content, .form-panel, .kb-dialog-card) {
  --dialog-width: 720px;
  --dialog-height: min(76vh, 720px);
  --dialog-min-height: 380px;
  width: min(var(--dialog-width), calc(100vw - 32px)) !important;
  max-width: calc(100vw - 32px) !important;
  min-height: min(var(--dialog-min-height), calc(100vh - 32px)) !important;
  height: min(var(--dialog-height), calc(100vh - 32px)) !important;
  max-height: calc(100vh - 32px) !important;
  display: flex !important;
  flex-direction: column !important;
  overflow: hidden !important;
  background: color-mix(in srgb, var(--surface-elevated) 98%, transparent) !important;
  border: 1px solid var(--border-soft) !important;
  border-radius: var(--radius-2xl) !important;
  box-shadow: var(--shadow-lg) !important;
}

:where(.gallery-modal, .confirm-dialog) {
  background: color-mix(in srgb, var(--surface-elevated) 98%, transparent) !important;
  border: 1px solid var(--border-soft) !important;
  border-radius: var(--radius-2xl) !important;
  box-shadow: var(--shadow-lg) !important;
}

:where(.form-panel.compact-panel, .modal.compact-panel, .dialog-content.compact-panel, .kb-dialog-card.compact-panel) {
  --dialog-width: 560px;
  --dialog-height: min(54vh, 360px);
  --dialog-min-height: 260px;
}

:where(.form-panel.editor-panel, .modal.editor-panel, .dialog-content.editor-panel, .kb-dialog-card.editor-panel) {
  --dialog-width: 920px;
  --dialog-height: min(84vh, 860px);
  --dialog-min-height: 600px;
}

:where(.form-panel.wide-panel, .modal.dialog-wide, .dialog-content.dialog-wide, .kb-dialog-card.dialog-wide) {
  --dialog-width: 860px;
  --dialog-height: min(82vh, 820px);
  --dialog-min-height: 420px;
}

:where(.form-panel.xl-panel, .modal.dialog-xl, .dialog-content.dialog-xl, .kb-dialog-card.dialog-xl) {
  --dialog-width: 1040px;
  --dialog-height: min(86vh, 900px);
  --dialog-min-height: 520px;
}

:where(.form-header, .modal-header, .dialog-header, .kb-dialog-header) {
  flex: 0 0 auto !important;
  padding: 16px 18px !important;
  border-bottom: 1px solid color-mix(in srgb, var(--border-soft) 88%, transparent) !important;
}

:where(.form-body, .modal-body, .dialog-body, .kb-dialog-body) {
  flex: 1 1 auto !important;
  min-height: 0 !important;
  overflow-y: auto !important;
  overflow-x: hidden !important;
  overscroll-behavior: contain;
  padding: 16px 18px !important;
}

:where(.form-group, .form-row, .modal-row, .dialog-row) {
  min-width: 0 !important;
}

:where(.form-row, .modal-row, .dialog-row) > * {
  min-width: 0 !important;
}

:where(.form-input, .form-textarea, .form-select, .modal-input, .modal-textarea, .modal-select) {
  width: 100% !important;
  max-width: 100% !important;
  min-width: 0 !important;
  box-sizing: border-box !important;
}

:where(.form-footer, .modal-footer, .dialog-footer, .kb-dialog-footer) {
  flex: 0 0 auto !important;
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  flex-wrap: wrap;
  padding: 14px 18px !important;
  border-top: 1px solid color-mix(in srgb, var(--border-soft) 88%, transparent) !important;
}

:where(.form-validation-tip, .dialog-validation-tip) {
  flex: 0 0 auto !important;
  margin: 0 18px;
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid color-mix(in srgb, var(--color-warning) 28%, var(--border-soft));
  background: color-mix(in srgb, var(--color-warning) 10%, var(--surface-elevated));
  color: color-mix(in srgb, var(--color-warning) 78%, var(--color-text));
  font-size: 12px;
  line-height: 1.6;
}

@media (max-width: 640px) {
  :where(.modal-overlay, .dialog-overlay, .gallery-overlay, .confirm-overlay, .form-overlay, .modal-backdrop, .kb-dialog-overlay) {
    padding: 12px !important;
  }

  :where(.modal, .dialog-content, .form-panel, .kb-dialog-card) {
    width: calc(100vw - 24px) !important;
    max-width: calc(100vw - 24px) !important;
    min-height: min(var(--dialog-min-height), calc(100vh - 24px)) !important;
    height: min(var(--dialog-height), calc(100vh - 24px)) !important;
    max-height: calc(100vh - 24px) !important;
  }
}

.workspace-page {
  max-width: var(--page-max-width) !important;
  margin: 0 auto !important;
  padding: var(--page-padding) !important;
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.workspace-hero-copy {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.workspace-hero-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

#app .app-content-shell .workspace-page > .workspace-hero {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  padding: 18px 20px !important;
  margin-bottom: 0 !important;
  border: 1px solid color-mix(in srgb, var(--color-primary) 8%, var(--border-strong));
  border-radius: var(--radius-2xl);
  background: color-mix(in srgb, var(--surface-elevated) 96%, transparent);
  box-shadow: var(--shadow-sm);
}

#app .app-content-shell .workspace-page :is(.view-title, .dc-title, .kb-title) {
  font-size: clamp(24px, 2.5vw, 28px) !important;
  font-weight: 720 !important;
  line-height: 1.15;
  letter-spacing: -0.03em;
  color: var(--color-text);
  margin: 0 !important;
}

#app .app-content-shell .workspace-page :is(.view-desc, .dc-desc, .kb-subtitle) {
  margin: 0 !important;
  font-size: 13px !important;
  line-height: 1.65;
  color: var(--color-text-secondary) !important;
}

#app .app-content-shell .workspace-page :is(.check-progress, .scan-time) {
  display: inline-flex;
  align-items: center;
  height: 36px;
  padding: 0 12px;
  border-radius: 10px;
  border: 1px solid var(--border-soft);
  background: color-mix(in srgb, var(--surface-elevated) 92%, transparent);
  color: var(--color-text-secondary);
  font-size: 12px;
  font-weight: 600;
}

#app .app-content-shell .workspace-page :is(.btn-primary, .btn-fix-all, .btn-bot-start) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 38px;
  padding: 0 14px !important;
  border-radius: 12px !important;
  border: 1px solid color-mix(in srgb, var(--color-primary) 24%, transparent);
  background: linear-gradient(180deg, color-mix(in srgb, var(--color-primary) 98%, white 2%) 0%, color-mix(in srgb, var(--color-primary) 84%, black 16%) 100%) !important;
  color: #fff !important;
  font-size: 13px !important;
  font-weight: 700 !important;
  box-shadow: 0 8px 20px color-mix(in srgb, var(--color-primary) 18%, transparent);
}

#app .app-content-shell .workspace-page :is(.btn-primary, .btn-fix-all, .btn-bot-start):hover {
  transform: translateY(-1px);
}

#app .app-content-shell .workspace-page :is(.btn-secondary, .btn-search, .btn-refresh, .btn-test, .btn-bot-stop, .btn-action, .btn-fix, .btn-preset, .btn-delete, .btn-icon, .icon-btn, .btn-link) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 36px;
  padding: 0 12px !important;
  border-radius: 10px !important;
  border: 1px solid var(--border-soft);
  background: color-mix(in srgb, var(--surface-elevated) 96%, transparent) !important;
  color: var(--color-text-secondary) !important;
  box-shadow: none;
}

#app .app-content-shell .workspace-page :is(.btn-secondary, .btn-search, .btn-refresh, .btn-test, .btn-bot-stop, .btn-action, .btn-fix, .btn-preset, .btn-delete, .btn-icon, .icon-btn, .btn-link):hover {
  color: var(--color-text) !important;
  border-color: color-mix(in srgb, var(--color-primary) 16%, var(--border-soft));
  background: color-mix(in srgb, var(--color-primary) 5%, var(--surface-elevated)) !important;
}

#app .app-content-shell .workspace-page :is(.btn-refresh, .btn-icon, .icon-btn, .btn-close, .search-clear) {
  width: 36px;
  min-width: 36px;
  height: 36px;
  padding: 0 !important;
  border-radius: 10px !important;
}

#app .app-content-shell .workspace-page :is(.search-bar, .kb-header-right, .training-actions, .header-actions) {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

#app .app-content-shell .workspace-page :is(.search-input-wrapper, .kb-search) {
  border-radius: 12px !important;
  border: 1px solid var(--border-soft) !important;
  background: color-mix(in srgb, var(--surface-elevated) 96%, transparent) !important;
  box-shadow: none;
}

#app .app-content-shell .workspace-page :is(.provider-grid, .role-grid, .cards-grid, .check-grid, .info-grid, .about-grid, .sys-info-grid, .kb-grid, .summary-row) {
  gap: 14px !important;
}

#app .app-content-shell .workspace-page .summary-row {
  display: grid !important;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
}

#app .app-content-shell .workspace-page :is(.memory-list, .settings-sections, .check-groups, .plans-list, .runs-list, .training-list) {
  display: flex;
  flex-direction: column;
  gap: 14px !important;
}

#app .app-content-shell .workspace-page :is(.provider-card, .role-card, .memory-card, .int-card, .check-card, .summary-card, .settings-section, .about-section, .system-info-section, .check-group, .run-card, .training-panel, .kb-main-panel, .kb-card, .training-file) {
  border-radius: 16px !important;
  border: 1px solid var(--border-soft) !important;
  background: color-mix(in srgb, var(--surface-elevated) 96%, transparent) !important;
  box-shadow: var(--shadow-sm);
}

#app .app-content-shell .workspace-page :is(.training-result, .test-result, .kb-state, .loading-state, .loading-hint, .empty-state) {
  border-radius: 14px !important;
  border: 1px solid var(--border-soft) !important;
  background: color-mix(in srgb, var(--surface-elevated) 92%, transparent) !important;
  box-shadow: none;
}

#app .app-content-shell .workspace-page :is(.loading-hint, .kb-state) {
  padding: 28px 20px !important;
  text-align: center;
  color: var(--color-text-muted);
}

#app .app-content-shell .workspace-page .empty-state {
  padding: 32px 20px !important;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
}

#app .app-content-shell .workspace-page :is(.empty-text, .empty-desc, .kb-state) {
  color: var(--color-text-muted) !important;
}

#app .app-content-shell .workspace-page :is(.provider-footer, .memory-footer, .kb-card-footer, .card-actions, .bot-section, .form-footer, .modal-footer, .kb-dialog-footer) {
  border-top-color: color-mix(in srgb, var(--border-soft) 88%, transparent) !important;
}

#app .app-content-shell .workspace-page :is(.type-badge, .built-in-badge, .layer-badge, .status-badge, .run-status, .tab-badge, .tab-count, .kb-form-tag, .tag-chip) {
  border-radius: 10px !important;
  border: 1px solid color-mix(in srgb, var(--color-primary) 10%, var(--border-soft));
  background: color-mix(in srgb, var(--color-primary) 6%, transparent) !important;
  color: var(--color-primary) !important;
  font-weight: 700 !important;
}

#app .app-content-shell .workspace-page :is(.layer-tabs, .dc-tabs, .filter-row, .tag-filter) {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 6px;
  border-radius: 12px;
  border: 1px solid var(--border-soft);
  background: color-mix(in srgb, var(--surface-elevated) 96%, transparent);
  box-shadow: none;
}

#app .app-content-shell .workspace-page :is(.tab-btn, .filter-btn, .tag-chip) {
  min-height: 34px;
  padding: 0 12px !important;
  border-radius: 10px !important;
  border: 1px solid transparent;
  background: transparent !important;
  color: var(--color-text-secondary) !important;
  font-weight: 600 !important;
}

#app .app-content-shell .workspace-page :is(.tab-btn:hover, .filter-btn:hover, .tag-chip:hover) {
  color: var(--color-text) !important;
  background: color-mix(in srgb, var(--color-primary) 5%, var(--surface-elevated)) !important;
  border-color: color-mix(in srgb, var(--color-primary) 10%, var(--border-soft));
}

#app .app-content-shell .workspace-page :is(.tab-btn.active, .filter-btn.active, .tag-chip.active) {
  color: var(--color-primary) !important;
  background: color-mix(in srgb, var(--color-primary) 8%, transparent) !important;
  border-color: color-mix(in srgb, var(--color-primary) 14%, var(--border-soft));
}

#app .app-content-shell .workspace-page :is(.tab-btn.active::after, .nav-item.active::after) {
  display: none !important;
}

#app .app-content-shell .workspace-page .settings-view .theme-btn {
  border: 1px solid var(--border-soft);
  border-radius: 14px;
  background: color-mix(in srgb, var(--surface-elevated) 96%, transparent);
  box-shadow: none;
}

#app .app-content-shell .workspace-page .settings-view .theme-btn.active {
  border-color: color-mix(in srgb, var(--color-primary) 16%, var(--border-soft));
  background: color-mix(in srgb, var(--color-primary) 6%, var(--surface-elevated));
}

#app .app-content-shell .workspace-page .settings-view :is(.about-item, .info-item, .sys-info-item, .setting-row, .learning-option-row, .exec-row) {
  border-radius: 12px;
  border: 1px solid var(--border-soft);
  background: color-mix(in srgb, var(--surface-elevated) 94%, transparent);
}

#app .app-content-shell .workspace-page .kb-view :is(.training-file, .kb-card-preview, .kb-dialog-footer-note) {
  border-radius: 12px;
  border: 1px solid var(--border-soft);
  background: color-mix(in srgb, var(--surface-elevated) 94%, transparent);
}

#app .app-content-shell .workspace-page .integration-view :is(.card-brand, .bot-section) {
  border-radius: 12px;
}

#app .app-content-shell .workspace-page :is(.form-panel, .modal, .kb-dialog-card) {
  background: color-mix(in srgb, var(--surface-elevated) 98%, transparent) !important;
  border: 1px solid var(--border-soft) !important;
}

#app .app-content-shell .workspace-page :is(.form-header, .modal-header, .kb-dialog-header) {
  padding: 16px 18px !important;
  border-bottom-color: color-mix(in srgb, var(--border-soft) 88%, transparent) !important;
}

#app .app-content-shell .workspace-page :is(.form-body, .modal-body) {
  padding: 16px 18px !important;
}

#app .app-content-shell .workspace-page :is(.form-footer, .modal-footer, .kb-dialog-footer) {
  padding: 14px 18px !important;
}

@media (max-width: 1024px) {
  #app .app-content-shell .workspace-page > .workspace-hero {
    flex-direction: column;
    align-items: stretch;
  }
}

@media (max-width: 640px) {
  #app .app-content-shell .workspace-page {
    gap: 14px;
  }

  #app .app-content-shell .workspace-page :is(.view-title, .dc-title, .kb-title) {
    font-size: 22px !important;
  }

  #app .app-content-shell .workspace-page :is(.btn-primary, .btn-secondary, .btn-search, .btn-fix-all, .btn-test, .btn-bot-start, .btn-bot-stop) {
    width: 100%;
  }
}

/* === PREMIUM_THEME_OVERRIDE_START === */
:root {
  --color-bg: #f6f8f5;
  --color-bg-secondary: #ffffff;
  --color-bg-tertiary: #edf3ef;
  --color-text: #17231d;
  --color-text-secondary: #52645b;
  --color-text-muted: #8a9b93;
  --color-border: #dae5de;
  --color-primary: #56b18a;
  --color-primary-hover: #39966f;
  --color-primary-light: #e8f4ee;
  --color-success: #23a972;
  --color-warning: #cf973f;
  --color-danger: #d76a72;
  --color-primary-rgb: 86 177 138;
  --color-shadow-rgb: 20 36 28;
  --color-overlay: rgba(10, 23, 18, 0.54);

  --surface-base: #f8faf7;
  --surface-muted: rgba(255, 255, 255, 0.78);
  --surface-elevated: rgba(255, 255, 255, 0.92);
  --surface-glass: linear-gradient(180deg, rgba(255, 255, 255, 0.88) 0%, rgba(249, 251, 249, 0.82) 100%);
  --border-soft: rgba(124, 145, 135, 0.16);
  --border-strong: rgba(124, 145, 135, 0.24);
}

[data-theme='dark'] {
  --color-bg: #0f1714;
  --color-bg-secondary: #131d19;
  --color-bg-tertiary: #1b2822;
  --color-text: #e4eee8;
  --color-text-secondary: #a0b5aa;
  --color-text-muted: #71847a;
  --color-border: #293832;
  --color-primary: #70d0a5;
  --color-primary-hover: #5cc494;
  --color-primary-light: #173229;
  --color-success: #3ac188;
  --color-warning: #e0ab55;
  --color-danger: #ef8d93;
  --color-primary-rgb: 112 208 165;
  --color-shadow-rgb: 0 0 0;
  --color-overlay: rgba(2, 10, 8, 0.72);

  --surface-base: #101814;
  --surface-muted: rgba(19, 30, 25, 0.82);
  --surface-elevated: rgba(19, 30, 25, 0.9);
  --surface-glass: linear-gradient(180deg, rgba(20, 31, 26, 0.92) 0%, rgba(15, 24, 20, 0.86) 100%);
  --border-soft: rgba(102, 122, 113, 0.22);
  --border-strong: rgba(102, 122, 113, 0.3);
}

body {
  background:
    radial-gradient(circle at 12% -8%, color-mix(in srgb, var(--color-primary) 14%, transparent) 0%, transparent 42%),
    radial-gradient(circle at 95% 10%, color-mix(in srgb, var(--color-primary) 12%, white 88%) 0%, transparent 38%),
    radial-gradient(circle at 16% 108%, color-mix(in srgb, var(--color-success) 10%, transparent) 0%, transparent 34%),
    linear-gradient(180deg, color-mix(in srgb, var(--surface-base) 96%, white 4%) 0%, var(--color-bg) 100%);
}

#app .app-content-shell .workspace-page > .workspace-hero {
  background:
    linear-gradient(180deg, color-mix(in srgb, var(--surface-elevated) 98%, white 2%) 0%, color-mix(in srgb, var(--color-primary) 4%, var(--surface-base)) 100%);
  border-color: color-mix(in srgb, var(--color-primary) 10%, var(--border-strong));
  box-shadow: 0 18px 42px rgba(var(--color-shadow-rgb), 0.08);
}

#app .app-content-shell .workspace-page :is(.btn-primary, .btn-fix-all, .btn-bot-start) {
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--color-primary) 96%, white 4%) 0%,
    color-mix(in srgb, var(--color-primary) 82%, black 18%) 100%
  ) !important;
  box-shadow: 0 10px 24px color-mix(in srgb, var(--color-primary) 18%, transparent);
}

#app .app-content-shell .workspace-page :is(.provider-card, .role-card, .memory-card, .int-card, .check-card, .summary-card, .settings-section, .about-section, .system-info-section, .check-group, .run-card, .training-panel, .kb-main-panel, .kb-card, .training-file) {
  background: linear-gradient(180deg, color-mix(in srgb, var(--surface-elevated) 98%, white 2%) 0%, color-mix(in srgb, var(--surface-base) 100%, transparent) 100%) !important;
  box-shadow: 0 12px 28px rgba(var(--color-shadow-rgb), 0.05);
}

[data-theme='dark'] #app .app-content-shell .workspace-page > .workspace-hero,
[data-theme='dark'] #app .app-content-shell .workspace-page :is(.provider-card, .role-card, .memory-card, .int-card, .check-card, .summary-card, .settings-section, .about-section, .system-info-section, .check-group, .run-card, .training-panel, .kb-main-panel, .kb-card, .training-file) {
  box-shadow: 0 14px 32px rgba(0, 0, 0, 0.18);
}
/* === PREMIUM_THEME_OVERRIDE_END === */

/* === IOS_SYSTEM_UI_OVERRIDE_START === */
:root {
  --surface-page:
    radial-gradient(circle at 14% -8%, color-mix(in srgb, var(--color-primary) 10%, transparent) 0%, transparent 40%),
    radial-gradient(circle at 100% 0%, color-mix(in srgb, var(--color-primary) 14%, white 86%) 0%, transparent 34%),
    linear-gradient(180deg, color-mix(in srgb, white 86%, var(--color-bg) 14%) 0%, color-mix(in srgb, white 74%, var(--color-bg) 26%) 100%);
  --surface-card: color-mix(in srgb, var(--surface-elevated) 93%, white 7%);
  --surface-card-strong: color-mix(in srgb, white 98%, var(--surface-base) 2%);
  --surface-card-muted: color-mix(in srgb, var(--surface-base) 88%, white 12%);
  --surface-group: color-mix(in srgb, var(--color-bg) 84%, white 16%);
  --border-float: color-mix(in srgb, var(--border-soft) 82%, white 18%);
  --shadow-card-soft: 0 12px 30px rgba(var(--color-shadow-rgb), 0.045);
  --shadow-card-medium: 0 22px 46px rgba(var(--color-shadow-rgb), 0.085);
  --shadow-card-strong: 0 30px 62px rgba(var(--color-shadow-rgb), 0.13);
  --radius-group: 22px;
  --radius-card: 24px;
  --control-height-xs: 32px;
  --control-height-sm: 36px;
  --control-height-md: 40px;
  --control-height-lg: 44px;
  --control-radius-sm: 14px;
  --control-radius: 16px;
  --control-radius-lg: 18px;
  --control-radius-xl: 22px;
  --control-border: color-mix(in srgb, white 34%, var(--border-float) 66%);
  --control-border-hover: color-mix(in srgb, var(--color-primary) 24%, var(--control-border));
  --control-border-active: color-mix(in srgb, var(--color-primary) 34%, var(--control-border));
  --control-placeholder: color-mix(in srgb, var(--color-text-muted) 82%, transparent);
  --control-surface: linear-gradient(180deg, color-mix(in srgb, var(--surface-card-strong) 86%, rgba(255, 255, 255, 0.82) 14%) 0%, color-mix(in srgb, white 18%, var(--surface-card) 82%) 52%, color-mix(in srgb, var(--color-primary) 4%, var(--surface-card-muted) 96%) 100%);
  --control-surface-hover: linear-gradient(180deg, color-mix(in srgb, var(--surface-card-strong) 82%, rgba(255, 255, 255, 0.92) 18%) 0%, color-mix(in srgb, white 14%, var(--surface-card) 86%) 46%, color-mix(in srgb, var(--color-primary) 9%, var(--surface-card-muted) 91%) 100%);
  --control-surface-active: linear-gradient(180deg, color-mix(in srgb, var(--surface-card-strong) 78%, rgba(255, 255, 255, 0.72) 22%) 0%, color-mix(in srgb, var(--color-primary) 7%, var(--surface-card) 93%) 44%, color-mix(in srgb, var(--color-primary) 14%, var(--surface-card-muted) 86%) 100%);
  --control-surface-disabled: linear-gradient(180deg, color-mix(in srgb, var(--surface-card-muted) 88%, white 12%) 0%, color-mix(in srgb, var(--surface-group) 92%, transparent) 100%);
  --control-shadow-soft: inset 0 1px 0 rgba(255, 255, 255, 0.74), inset 0 -1px 0 rgba(var(--color-shadow-rgb), 0.045), 0 1px 0 rgba(255, 255, 255, 0.44), 0 12px 24px rgba(var(--color-shadow-rgb), 0.07);
  --control-shadow-hover: inset 0 1px 0 rgba(255, 255, 255, 0.86), inset 0 -1px 0 rgba(var(--color-shadow-rgb), 0.06), 0 1px 0 rgba(255, 255, 255, 0.48), 0 16px 32px rgba(var(--color-shadow-rgb), 0.09);
  --control-shadow-pressed: inset 0 2px 4px rgba(var(--color-shadow-rgb), 0.1), inset 0 1px 0 rgba(255, 255, 255, 0.28), 0 7px 16px rgba(var(--color-shadow-rgb), 0.05);
  --control-shadow-primary: 0 16px 34px color-mix(in srgb, var(--color-primary) 28%, transparent), 0 4px 0 color-mix(in srgb, var(--color-primary) 48%, transparent);
  --control-shadow-primary-hover: 0 20px 40px color-mix(in srgb, var(--color-primary) 34%, transparent), 0 5px 0 color-mix(in srgb, var(--color-primary) 52%, transparent);
  --control-shadow-primary-pressed: inset 0 2px 4px rgba(0, 0, 0, 0.12), 0 10px 20px color-mix(in srgb, var(--color-primary) 24%, transparent);
  --control-ring-primary: 0 0 0 4px color-mix(in srgb, var(--color-primary) 20%, transparent);
  --control-ring-danger: 0 0 0 4px color-mix(in srgb, var(--color-danger) 20%, transparent);
  --button-highlight: linear-gradient(180deg, rgba(255, 255, 255, 0.78) 0%, rgba(255, 255, 255, 0.2) 68%, transparent 100%);
  --button-highlight-strong: linear-gradient(180deg, rgba(255, 255, 255, 0.42) 0%, rgba(255, 255, 255, 0.08) 58%, transparent 100%);
  --button-rim: inset 0 1px 0 rgba(255, 255, 255, 0.62), inset 0 -1px 0 rgba(var(--color-shadow-rgb), 0.06);
  --button-depth-shadow: 0 3px 0 rgba(var(--color-shadow-rgb), 0.08);
  --button-primary-rim: inset 0 1px 0 rgba(255, 255, 255, 0.36), inset 0 -1px 0 color-mix(in srgb, black 22%, var(--color-primary) 78%);
  --button-primary-surface: linear-gradient(180deg, color-mix(in srgb, white 18%, var(--color-primary) 82%) 0%, color-mix(in srgb, white 8%, var(--color-primary) 92%) 46%, color-mix(in srgb, black 16%, var(--color-primary) 84%) 100%);
  --button-primary-surface-hover: linear-gradient(180deg, color-mix(in srgb, white 22%, var(--color-primary) 78%) 0%, color-mix(in srgb, white 10%, var(--color-primary) 90%) 44%, color-mix(in srgb, black 12%, var(--color-primary) 88%) 100%);
  --button-primary-surface-active: linear-gradient(180deg, color-mix(in srgb, white 12%, var(--color-primary) 88%) 0%, color-mix(in srgb, black 4%, var(--color-primary) 96%) 44%, color-mix(in srgb, black 18%, var(--color-primary) 82%) 100%);
  --toggle-track: linear-gradient(180deg, color-mix(in srgb, var(--color-text-muted) 22%, white 78%) 0%, color-mix(in srgb, var(--color-text-muted) 28%, transparent) 100%);
  --toggle-track-active: linear-gradient(180deg, color-mix(in srgb, var(--color-success) 92%, white 8%) 0%, color-mix(in srgb, var(--color-success) 80%, black 20%) 100%);
  --toggle-thumb: linear-gradient(180deg, rgba(255, 255, 255, 0.98) 0%, rgba(247, 249, 255, 0.96) 100%);
}

[data-theme='dark'] {
  --surface-page:
    radial-gradient(circle at 14% -8%, color-mix(in srgb, var(--color-primary) 16%, transparent) 0%, transparent 44%),
    radial-gradient(circle at 100% 0%, color-mix(in srgb, var(--color-primary) 18%, black 82%) 0%, transparent 36%),
    linear-gradient(180deg, color-mix(in srgb, var(--surface-base) 98%, white 2%) 0%, color-mix(in srgb, var(--color-bg) 98%, black 2%) 100%);
  --surface-card: color-mix(in srgb, var(--surface-elevated) 92%, var(--color-bg) 8%);
  --surface-card-strong: color-mix(in srgb, var(--surface-elevated) 95%, rgba(255, 255, 255, 0.04) 5%);
  --surface-card-muted: color-mix(in srgb, var(--surface-base) 90%, var(--color-bg-secondary) 10%);
  --surface-group: color-mix(in srgb, var(--surface-base) 88%, var(--color-bg) 12%);
  --border-float: color-mix(in srgb, var(--border-strong) 94%, rgba(255, 255, 255, 0.04) 6%);
  --shadow-card-soft: 0 14px 32px rgba(0, 0, 0, 0.22);
  --shadow-card-medium: 0 22px 46px rgba(0, 0, 0, 0.32);
  --shadow-card-strong: 0 32px 62px rgba(0, 0, 0, 0.42);
  --control-border: color-mix(in srgb, rgba(255, 255, 255, 0.14) 28%, var(--border-float) 72%);
  --control-border-hover: color-mix(in srgb, var(--color-primary) 28%, var(--control-border));
  --control-border-active: color-mix(in srgb, var(--color-primary) 38%, var(--control-border));
  --control-placeholder: color-mix(in srgb, var(--color-text-muted) 82%, transparent);
  --control-surface: linear-gradient(180deg, color-mix(in srgb, var(--surface-card-strong) 88%, rgba(255, 255, 255, 0.12) 12%) 0%, color-mix(in srgb, rgba(255, 255, 255, 0.04) 8%, var(--surface-card) 92%) 48%, color-mix(in srgb, var(--color-primary) 5%, var(--surface-card-muted) 95%) 100%);
  --control-surface-hover: linear-gradient(180deg, color-mix(in srgb, var(--surface-card-strong) 84%, rgba(255, 255, 255, 0.16) 16%) 0%, color-mix(in srgb, rgba(255, 255, 255, 0.06) 10%, var(--surface-card) 90%) 46%, color-mix(in srgb, var(--color-primary) 11%, var(--surface-card-muted) 89%) 100%);
  --control-surface-active: linear-gradient(180deg, color-mix(in srgb, var(--surface-card-strong) 80%, rgba(255, 255, 255, 0.1) 20%) 0%, color-mix(in srgb, var(--color-primary) 9%, var(--surface-card) 91%) 44%, color-mix(in srgb, var(--color-primary) 16%, var(--surface-card-muted) 84%) 100%);
  --control-surface-disabled: linear-gradient(180deg, color-mix(in srgb, var(--surface-card-muted) 88%, rgba(255, 255, 255, 0.04) 12%) 0%, color-mix(in srgb, var(--surface-base) 92%, transparent) 100%);
  --control-shadow-soft: inset 0 1px 0 rgba(255, 255, 255, 0.1), inset 0 -1px 0 rgba(0, 0, 0, 0.34), 0 12px 24px rgba(0, 0, 0, 0.26);
  --control-shadow-hover: inset 0 1px 0 rgba(255, 255, 255, 0.14), inset 0 -1px 0 rgba(0, 0, 0, 0.42), 0 18px 34px rgba(0, 0, 0, 0.32);
  --control-shadow-pressed: inset 0 2px 4px rgba(0, 0, 0, 0.42), inset 0 1px 0 rgba(255, 255, 255, 0.06), 0 10px 20px rgba(0, 0, 0, 0.24);
  --control-shadow-primary: 0 18px 36px color-mix(in srgb, var(--color-primary) 28%, transparent), 0 4px 0 color-mix(in srgb, var(--color-primary) 44%, transparent);
  --control-shadow-primary-hover: 0 22px 42px color-mix(in srgb, var(--color-primary) 34%, transparent), 0 5px 0 color-mix(in srgb, var(--color-primary) 48%, transparent);
  --control-shadow-primary-pressed: inset 0 2px 5px rgba(0, 0, 0, 0.28), 0 12px 22px color-mix(in srgb, var(--color-primary) 22%, transparent);
  --button-highlight: linear-gradient(180deg, rgba(255, 255, 255, 0.14) 0%, rgba(255, 255, 255, 0.02) 68%, transparent 100%);
  --button-highlight-strong: linear-gradient(180deg, rgba(255, 255, 255, 0.24) 0%, rgba(255, 255, 255, 0.06) 58%, transparent 100%);
  --button-rim: inset 0 1px 0 rgba(255, 255, 255, 0.12), inset 0 -1px 0 rgba(0, 0, 0, 0.36);
  --button-depth-shadow: 0 3px 0 rgba(0, 0, 0, 0.22);
  --button-primary-rim: inset 0 1px 0 rgba(255, 255, 255, 0.18), inset 0 -1px 0 color-mix(in srgb, black 34%, var(--color-primary) 66%);
  --button-primary-surface: linear-gradient(180deg, color-mix(in srgb, white 14%, var(--color-primary) 86%) 0%, color-mix(in srgb, white 5%, var(--color-primary) 95%) 46%, color-mix(in srgb, black 22%, var(--color-primary) 78%) 100%);
  --button-primary-surface-hover: linear-gradient(180deg, color-mix(in srgb, white 18%, var(--color-primary) 82%) 0%, color-mix(in srgb, white 8%, var(--color-primary) 92%) 44%, color-mix(in srgb, black 18%, var(--color-primary) 82%) 100%);
  --button-primary-surface-active: linear-gradient(180deg, color-mix(in srgb, white 8%, var(--color-primary) 92%) 0%, color-mix(in srgb, black 2%, var(--color-primary) 98%) 44%, color-mix(in srgb, black 24%, var(--color-primary) 76%) 100%);
  --toggle-track: linear-gradient(180deg, color-mix(in srgb, var(--color-text-muted) 22%, #233247 78%) 0%, color-mix(in srgb, var(--color-text-muted) 30%, transparent) 100%);
  --toggle-thumb: linear-gradient(180deg, rgba(255, 255, 255, 0.96) 0%, rgba(222, 233, 247, 0.92) 100%);
}

body {
  background: var(--surface-page);
}

#app .app-route-view:is(.agent-center-view, .skills-hub-view, .skills-module-view, .skills-view) {
  max-width: var(--page-max-width);
  margin: 0 auto;
  padding: var(--page-padding);
  display: flex;
  flex-direction: column;
  gap: 18px;
}

#app .app-route-view.skills-module-view {
  max-width: 100%;
}

#app .skills-module-view .module-shell {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

#app :is(
  .hero-panel,
  .module-hero,
  .toolbar-panel,
  .tab-shell,
  .workspace-panel,
  .list-panel,
  .detail-panel,
  .state-panel,
  .summary-card,
  .metric-card,
  .provider-card,
  .role-card,
  .memory-card,
  .int-card,
  .check-card,
  .agent-card,
  .hub-card,
  .package-card,
  .skill-card,
  .detail-tool-card,
  .settings-section,
  .about-section,
  .system-info-section,
  .training-panel,
  .kb-main-panel,
  .kb-card,
  .history-summary-card,
  .run-card,
  .task-plan-card,
  .wf-progress-card,
  .tool-card,
  .long-task-panel,
  .approval-dialog,
  .map-panel,
  .theme-card,
  .dialog-panel,
  .form-panel,
  .compact-panel
) {
  border-radius: var(--radius-card) !important;
  border: 1px solid var(--border-float) !important;
  background: linear-gradient(180deg, var(--surface-card-strong) 0%, color-mix(in srgb, var(--surface-card-muted) 88%, transparent) 100%) !important;
  box-shadow: var(--shadow-card-soft) !important;
}

#app :is(.hero-panel, .module-hero, .workspace-page > .workspace-hero, .toolbar-panel) {
  padding: 22px 24px !important;
}

#app :is(
  .summary-card,
  .metric-card,
  .provider-card,
  .role-card,
  .memory-card,
  .int-card,
  .check-card,
  .agent-card,
  .hub-card,
  .package-card,
  .skill-card,
  .detail-tool-card,
  .run-card,
  .quick-action-card,
  .in-chat-action-card,
  .kb-card,
  .palette-card,
  .wf-list-item,
  .task-plan-card,
  .wf-progress-card,
  .tool-card
):hover {
  border-color: color-mix(in srgb, var(--color-primary) 14%, var(--border-float)) !important;
  box-shadow: var(--shadow-card-medium) !important;
  transform: translateY(-2px);
}

#app :is(
  .hero-kicker,
  .panel-badge,
  .metric-chip,
  .summary-pill,
  .draft-pill,
  .source-badge,
  .status-chip,
  .info-chip,
  .skill-chip,
  .tag-chip,
  .built-in-badge,
  .status-badge,
  .plan-status-badge,
  .step-status-badge,
  .tb-badge,
  .history-badge,
  .footer-pill
) {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 28px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--color-primary) 14%, transparent);
  background: color-mix(in srgb, var(--color-primary) 8%, transparent);
  color: color-mix(in srgb, var(--color-primary) 70%, var(--color-text));
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.02em;
}

#app :is(.hero-kicker, .page-section, .panel-section-title, .draft-section-label) {
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

#app :is(.state-panel, .empty-panel, .empty-state) {
  padding: 24px !important;
}

#app :is(.state-title, .empty-title, .empty-text) {
  font-size: 18px;
  font-weight: 700;
  color: var(--color-text);
}

#app :is(.state-desc, .empty-desc, .empty-hint, .empty-hint, .footer-copy) {
  color: var(--color-text-secondary);
}

#app :is(.tab-shell, .tab-bar, .tab-bar-shell, .layer-tabs, .dc-tabs, .filter-row, .tag-filter) {
  display: inline-flex !important;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  padding: 6px;
  border-radius: var(--control-radius-xl);
  border: 1px solid var(--control-border);
  background: color-mix(in srgb, var(--surface-card) 90%, rgba(255, 255, 255, 0.18) 10%);
  box-shadow: var(--control-shadow-soft);
  backdrop-filter: blur(18px) saturate(145%);
  -webkit-backdrop-filter: blur(18px) saturate(145%);
}

#app :is(.tab-btn, .tab, .filter-btn) {
  display: inline-flex !important;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: var(--control-height-md);
  padding: 0 16px !important;
  border-radius: var(--control-radius);
  border: 1px solid transparent !important;
  background: transparent !important;
  color: var(--color-text-secondary) !important;
  font-size: 13px;
  font-weight: 650 !important;
  letter-spacing: -0.01em;
  box-shadow: none !important;
  transition:
    transform var(--transition-smooth),
    box-shadow var(--transition-smooth),
    background var(--transition-smooth),
    border-color var(--transition-smooth),
    color var(--transition-smooth);
}

#app :is(.tab-btn, .tab, .filter-btn):hover {
  color: var(--color-text) !important;
  border-color: color-mix(in srgb, var(--color-primary) 8%, var(--control-border));
  background: color-mix(in srgb, var(--color-primary) 6%, rgba(255, 255, 255, 0.22)) !important;
}

#app :is(.tab-btn, .tab, .filter-btn):active {
  transform: translateY(1px) scale(0.99);
}

#app :is(.tab-btn, .tab, .filter-btn):focus-visible {
  box-shadow: var(--control-ring-primary) !important;
}

#app :is(.tab-btn.active, .tab.active, .filter-btn.active) {
  border-color: var(--control-border-active) !important;
  background: var(--control-surface-active) !important;
  color: var(--color-text) !important;
  box-shadow: var(--control-shadow-soft) !important;
}

#app :is(.theme-btn, .btn-secondary, .btn-search, .btn-refresh, .btn-test, .btn-action, .btn-fix, .btn-preset, .btn-delete, .btn-link, .tb-btn, .draft-action, .btn-empty-action, .btn-clear-history, .btn-stop, .btn-bot-stop) {
  display: inline-flex !important;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: var(--control-height-md);
  padding: 0 14px !important;
  border-radius: var(--control-radius) !important;
  border: 1px solid var(--control-border) !important;
  background: var(--control-surface) !important;
  color: var(--color-text-secondary) !important;
  box-shadow: var(--button-rim), var(--button-depth-shadow), var(--control-shadow-soft) !important;
  backdrop-filter: blur(16px) saturate(140%);
  -webkit-backdrop-filter: blur(16px) saturate(140%);
  transition:
    transform var(--transition-smooth),
    box-shadow var(--transition-smooth),
    background var(--transition-smooth),
    border-color var(--transition-smooth),
    color var(--transition-smooth),
    filter var(--transition-smooth) !important;
}

#app :is(.theme-btn, .btn-secondary, .btn-search, .btn-refresh, .btn-test, .btn-action, .btn-fix, .btn-preset, .btn-delete, .btn-link, .tb-btn, .draft-action, .btn-empty-action, .btn-clear-history, .btn-stop, .btn-bot-stop):hover {
  color: var(--color-text) !important;
  border-color: var(--control-border-hover) !important;
  background: var(--control-surface-hover) !important;
  box-shadow: var(--button-rim), var(--button-depth-shadow), var(--control-shadow-hover) !important;
  transform: translateY(-1px);
  filter: saturate(1.02);
}

#app :is(.theme-btn, .btn-secondary, .btn-search, .btn-refresh, .btn-test, .btn-action, .btn-fix, .btn-preset, .btn-delete, .btn-link, .tb-btn, .draft-action, .btn-empty-action, .btn-clear-history, .btn-stop, .btn-bot-stop):active {
  transform: translateY(1px) scale(0.99);
  background: var(--control-surface-active) !important;
  box-shadow: var(--button-rim), var(--button-depth-shadow), var(--control-shadow-pressed) !important;
}

#app :is(.theme-btn, .btn-secondary, .btn-search, .btn-refresh, .btn-test, .btn-action, .btn-fix, .btn-preset, .btn-delete, .btn-link, .tb-btn, .draft-action, .btn-empty-action, .btn-clear-history, .btn-stop, .btn-bot-stop):focus-visible {
  box-shadow: var(--control-ring-primary), var(--button-rim), var(--button-depth-shadow), var(--control-shadow-hover) !important;
}

#app :is(.theme-btn, .btn-secondary, .btn-search, .btn-refresh, .btn-test, .btn-action, .btn-fix, .btn-preset, .btn-delete, .btn-link, .tb-btn, .draft-action, .btn-empty-action, .btn-clear-history, .btn-stop, .btn-bot-stop).danger,
#app :is(.btn-icon, .icon-btn).danger {
  border-color: color-mix(in srgb, var(--color-danger) 16%, var(--control-border)) !important;
  background: linear-gradient(180deg, color-mix(in srgb, var(--surface-card-strong) 94%, rgba(255, 255, 255, 0.24) 6%) 0%, color-mix(in srgb, var(--color-danger) 8%, var(--surface-card-muted)) 100%) !important;
  color: var(--color-danger) !important;
}

#app :is(.theme-btn, .btn-secondary, .btn-search, .btn-refresh, .btn-test, .btn-action, .btn-fix, .btn-preset, .btn-delete, .btn-link, .tb-btn, .draft-action, .btn-empty-action, .btn-clear-history, .btn-stop, .btn-bot-stop).danger:hover,
#app :is(.btn-icon, .icon-btn).danger:hover {
  border-color: color-mix(in srgb, var(--color-danger) 24%, var(--control-border)) !important;
  background: linear-gradient(180deg, color-mix(in srgb, var(--surface-card-strong) 94%, rgba(255, 255, 255, 0.28) 6%) 0%, color-mix(in srgb, var(--color-danger) 12%, var(--surface-card-muted)) 100%) !important;
  color: color-mix(in srgb, var(--color-danger) 90%, var(--color-text) 10%) !important;
}

#app :is(.btn-primary, .btn-bot-start, .btn-send, .btn-new-chat, .btn-approve, .btn-confirm, .install-btn, .tb-btn.primary, .btn-empty-action.primary) {
  display: inline-flex !important;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: var(--control-height-lg);
  padding: 0 16px !important;
  border-radius: 18px !important;
  border: 1px solid color-mix(in srgb, white 10%, var(--color-primary) 90%) !important;
  background: var(--button-primary-surface) !important;
  color: #fff !important;
  box-shadow: var(--button-primary-rim), var(--control-shadow-primary) !important;
  transition:
    transform var(--transition-smooth),
    box-shadow var(--transition-smooth),
    background var(--transition-smooth),
    border-color var(--transition-smooth),
    color var(--transition-smooth),
    filter var(--transition-smooth) !important;
}

#app :is(.btn-primary, .btn-bot-start, .btn-send, .btn-new-chat, .btn-approve, .btn-confirm, .install-btn, .tb-btn.primary, .btn-empty-action.primary):hover {
  transform: translateY(-1px) scale(1.005);
  filter: saturate(1.04);
  background: var(--button-primary-surface-hover) !important;
  box-shadow: var(--button-primary-rim), var(--control-shadow-primary-hover) !important;
}

#app :is(.btn-primary, .btn-bot-start, .btn-send, .btn-new-chat, .btn-approve, .btn-confirm, .install-btn, .tb-btn.primary, .btn-empty-action.primary):active {
  transform: translateY(1px) scale(0.99);
  background: var(--button-primary-surface-active) !important;
  box-shadow: var(--button-primary-rim), var(--control-shadow-primary-pressed) !important;
}

#app :is(.btn-primary, .btn-bot-start, .btn-send, .btn-new-chat, .btn-approve, .btn-confirm, .install-btn, .tb-btn.primary, .btn-empty-action.primary):focus-visible {
  box-shadow: var(--control-ring-primary), var(--button-primary-rim), var(--control-shadow-primary-hover) !important;
}

#app :is(
  .theme-btn,
  .btn-secondary,
  .btn-search,
  .btn-refresh,
  .btn-test,
  .btn-action,
  .btn-fix,
  .btn-preset,
  .btn-delete,
  .btn-link,
  .tb-btn,
  .draft-action,
  .btn-empty-action,
  .btn-clear-history,
  .btn-stop,
  .btn-bot-stop,
  .btn-primary,
  .btn-bot-start,
  .btn-send,
  .btn-new-chat,
  .btn-approve,
  .btn-confirm,
  .install-btn,
  .btn-refresh,
  .btn-icon,
  .icon-btn,
  .btn-close,
  .search-clear,
  .btn-scroll-bottom,
  .tab-btn,
  .filter-btn,
  .tag-chip,
  .icon-option,
  .nav-item,
  .role-card,
  .theme-card
) {
  position: relative;
  overflow: hidden;
  isolation: isolate;
  -webkit-tap-highlight-color: transparent;
  will-change: transform, box-shadow;
}

#app :is(
  .theme-btn,
  .btn-secondary,
  .btn-search,
  .btn-refresh,
  .btn-test,
  .btn-action,
  .btn-fix,
  .btn-preset,
  .btn-delete,
  .btn-link,
  .tb-btn,
  .draft-action,
  .btn-empty-action,
  .btn-clear-history,
  .btn-stop,
  .btn-bot-stop,
  .btn-primary,
  .btn-bot-start,
  .btn-send,
  .btn-new-chat,
  .btn-approve,
  .btn-confirm,
  .install-btn,
  .btn-refresh,
  .btn-icon,
  .icon-btn,
  .btn-close,
  .search-clear,
  .btn-scroll-bottom,
  .tab-btn,
  .filter-btn,
  .tag-chip,
  .icon-option,
  .nav-item
),
#app .el-button:not(.is-text):not(.el-button--text):not(.el-button--link):not(.is-link) {
  position: relative;
  overflow: hidden;
  isolation: isolate;
  -webkit-tap-highlight-color: transparent;
  will-change: transform, box-shadow;
  backface-visibility: hidden;
}

#app :is(
  .theme-btn,
  .btn-secondary,
  .btn-search,
  .btn-refresh,
  .btn-test,
  .btn-action,
  .btn-fix,
  .btn-preset,
  .btn-delete,
  .btn-link,
  .tb-btn,
  .draft-action,
  .btn-empty-action,
  .btn-clear-history,
  .btn-stop,
  .btn-bot-stop,
  .btn-primary,
  .btn-bot-start,
  .btn-send,
  .btn-new-chat,
  .btn-approve,
  .btn-confirm,
  .install-btn,
  .btn-refresh,
  .btn-icon,
  .icon-btn,
  .btn-close,
  .search-clear,
  .btn-scroll-bottom,
  .tab-btn,
  .filter-btn,
  .tag-chip,
  .icon-option,
  .nav-item
):not(:disabled)::before,
#app .el-button:not(.is-text):not(.el-button--text):not(.el-button--link):not(.is-link):not(.is-disabled)::before {
  content: '';
  position: absolute;
  inset: 1px 1px auto 1px;
  height: 56%;
  border-radius: inherit;
  background: var(--button-highlight);
  opacity: 0.88;
  pointer-events: none;
  transition: opacity var(--transition-smooth), transform var(--transition-smooth);
}

#app :is(.btn-primary, .btn-bot-start, .btn-send, .btn-new-chat, .btn-approve, .btn-confirm, .install-btn, .tb-btn.primary, .btn-empty-action.primary):not(:disabled)::before,
#app .el-button--primary:not(.is-disabled)::before {
  background: var(--button-highlight-strong);
  opacity: 0.92;
}

#app :is(
  .theme-btn,
  .btn-secondary,
  .btn-search,
  .btn-refresh,
  .btn-test,
  .btn-action,
  .btn-fix,
  .btn-preset,
  .btn-delete,
  .btn-link,
  .tb-btn,
  .draft-action,
  .btn-empty-action,
  .btn-clear-history,
  .btn-stop,
  .btn-bot-stop,
  .btn-primary,
  .btn-bot-start,
  .btn-send,
  .btn-new-chat,
  .btn-approve,
  .btn-confirm,
  .install-btn,
  .btn-refresh,
  .btn-icon,
  .icon-btn,
  .btn-close,
  .search-clear,
  .btn-scroll-bottom,
  .tab-btn,
  .filter-btn,
  .tag-chip,
  .icon-option,
  .nav-item
):not(:disabled)::after,
#app .el-button:not(.is-text):not(.el-button--text):not(.el-button--link):not(.is-link):not(.is-disabled)::after {
  content: '';
  position: absolute;
  left: 16%;
  right: 16%;
  bottom: 5px;
  height: 8px;
  border-radius: 999px;
  background: radial-gradient(ellipse at center, rgba(var(--color-shadow-rgb), 0.18) 0%, rgba(var(--color-shadow-rgb), 0.06) 58%, transparent 100%);
  opacity: 0.32;
  pointer-events: none;
  transition: opacity var(--transition-smooth), transform var(--transition-smooth);
}

#app :is(
  .theme-btn,
  .btn-secondary,
  .btn-search,
  .btn-refresh,
  .btn-test,
  .btn-action,
  .btn-fix,
  .btn-preset,
  .btn-delete,
  .btn-link,
  .tb-btn,
  .draft-action,
  .btn-empty-action,
  .btn-clear-history,
  .btn-stop,
  .btn-bot-stop,
  .btn-primary,
  .btn-bot-start,
  .btn-send,
  .btn-new-chat,
  .btn-approve,
  .btn-confirm,
  .install-btn,
  .btn-refresh,
  .btn-icon,
  .icon-btn,
  .btn-close,
  .search-clear,
  .btn-scroll-bottom,
  .tab-btn,
  .filter-btn,
  .tag-chip,
  .icon-option,
  .nav-item
):not(:disabled):hover::before,
#app :is(
  .theme-btn,
  .btn-secondary,
  .btn-search,
  .btn-refresh,
  .btn-test,
  .btn-action,
  .btn-fix,
  .btn-preset,
  .btn-delete,
  .btn-link,
  .tb-btn,
  .draft-action,
  .btn-empty-action,
  .btn-clear-history,
  .btn-stop,
  .btn-bot-stop,
  .btn-primary,
  .btn-bot-start,
  .btn-send,
  .btn-new-chat,
  .btn-approve,
  .btn-confirm,
  .install-btn,
  .btn-refresh,
  .btn-icon,
  .icon-btn,
  .btn-close,
  .search-clear,
  .btn-scroll-bottom,
  .tab-btn,
  .filter-btn,
  .tag-chip,
  .icon-option,
  .nav-item
):focus-visible::before,
#app .el-button:not(.is-text):not(.el-button--text):not(.el-button--link):not(.is-link):not(.is-disabled):hover::before,
#app .el-button:not(.is-text):not(.el-button--text):not(.el-button--link):not(.is-link):not(.is-disabled):focus-visible::before {
  opacity: 1;
  transform: translateY(-1px);
}

#app :is(
  .theme-btn,
  .btn-secondary,
  .btn-search,
  .btn-refresh,
  .btn-test,
  .btn-action,
  .btn-fix,
  .btn-preset,
  .btn-delete,
  .btn-link,
  .tb-btn,
  .draft-action,
  .btn-empty-action,
  .btn-clear-history,
  .btn-stop,
  .btn-bot-stop,
  .btn-primary,
  .btn-bot-start,
  .btn-send,
  .btn-new-chat,
  .btn-approve,
  .btn-confirm,
  .install-btn,
  .btn-refresh,
  .btn-icon,
  .icon-btn,
  .btn-close,
  .search-clear,
  .btn-scroll-bottom,
  .tab-btn,
  .filter-btn,
  .tag-chip,
  .icon-option,
  .nav-item
):not(:disabled):hover::after,
#app .el-button:not(.is-text):not(.el-button--text):not(.el-button--link):not(.is-link):not(.is-disabled):hover::after {
  opacity: 0.42;
  transform: translateY(1px) scaleX(1.03);
}

#app :is(
  .theme-btn,
  .btn-secondary,
  .btn-search,
  .btn-refresh,
  .btn-test,
  .btn-action,
  .btn-fix,
  .btn-preset,
  .btn-delete,
  .btn-link,
  .tb-btn,
  .draft-action,
  .btn-empty-action,
  .btn-clear-history,
  .btn-stop,
  .btn-bot-stop,
  .btn-primary,
  .btn-bot-start,
  .btn-send,
  .btn-new-chat,
  .btn-approve,
  .btn-confirm,
  .install-btn,
  .btn-refresh,
  .btn-icon,
  .icon-btn,
  .btn-close,
  .search-clear,
  .btn-scroll-bottom,
  .tab-btn,
  .filter-btn,
  .tag-chip,
  .icon-option,
  .nav-item
):not(:disabled):active::before,
#app .el-button:not(.is-text):not(.el-button--text):not(.el-button--link):not(.is-link):not(.is-disabled):active::before {
  opacity: 0.72;
  transform: translateY(1px);
}

#app :is(
  .theme-btn,
  .btn-secondary,
  .btn-search,
  .btn-refresh,
  .btn-test,
  .btn-action,
  .btn-fix,
  .btn-preset,
  .btn-delete,
  .btn-link,
  .tb-btn,
  .draft-action,
  .btn-empty-action,
  .btn-clear-history,
  .btn-stop,
  .btn-bot-stop,
  .btn-primary,
  .btn-bot-start,
  .btn-send,
  .btn-new-chat,
  .btn-approve,
  .btn-confirm,
  .install-btn,
  .btn-refresh,
  .btn-icon,
  .icon-btn,
  .btn-close,
  .search-clear,
  .btn-scroll-bottom,
  .tab-btn,
  .filter-btn,
  .tag-chip,
  .icon-option,
  .nav-item
):not(:disabled):active::after,
#app .el-button:not(.is-text):not(.el-button--text):not(.el-button--link):not(.is-link):not(.is-disabled):active::after {
  opacity: 0.18;
  transform: translateY(2px) scaleX(0.97);
}

#app :is(.btn-refresh, .btn-icon, .icon-btn, .btn-close, .search-clear, .btn-scroll-bottom)::before {
  display: none !important;
}

#app :is(.btn-refresh, .btn-icon, .icon-btn, .btn-close, .search-clear, .btn-scroll-bottom):hover::before,
#app :is(.btn-refresh, .btn-icon, .icon-btn, .btn-close, .search-clear, .btn-scroll-bottom):focus-visible::before {
  opacity: 0 !important;
  transform: none !important;
}

#app :is(.tab-btn, .filter-btn, .tag-chip, .icon-option, .nav-item, .role-card, .theme-card):hover {
  transform: translateY(-1px);
  filter: saturate(1.02);
  box-shadow: var(--control-shadow-hover) !important;
}

#app :is(.tab-btn, .filter-btn, .tag-chip, .icon-option, .nav-item, .role-card, .theme-card):active {
  transform: translateY(0) scale(0.985);
  box-shadow: var(--control-shadow-pressed) !important;
}

#app :is(.tab-btn, .filter-btn, .tag-chip, .icon-option, .nav-item, .role-card, .theme-card):focus-visible {
  box-shadow: var(--control-ring-primary), var(--control-shadow-hover) !important;
}

#app :is(.btn-primary, .btn-bot-start, .btn-send, .btn-new-chat, .btn-approve, .btn-confirm, .install-btn, .tb-btn.primary, .btn-empty-action.primary):disabled,
#app :is(.theme-btn, .btn-secondary, .btn-search, .btn-refresh, .btn-test, .btn-action, .btn-fix, .btn-preset, .btn-delete, .btn-link, .tb-btn, .draft-action, .btn-empty-action, .btn-clear-history, .btn-stop, .btn-bot-stop):disabled,
#app :is(.theme-btn, .btn-secondary, .btn-search, .btn-refresh, .btn-test, .btn-action, .btn-fix, .btn-preset, .btn-delete, .btn-link, .tb-btn, .draft-action, .btn-empty-action, .btn-clear-history, .btn-stop, .btn-bot-stop):disabled,
#app :is(.btn-refresh, .btn-icon, .icon-btn, .btn-close, .search-clear, .btn-scroll-bottom):disabled {
  background: var(--control-surface-disabled) !important;
  border-color: color-mix(in srgb, var(--control-border) 86%, transparent) !important;
  color: color-mix(in srgb, var(--color-text-secondary) 74%, transparent) !important;
  box-shadow: none !important;
  transform: none !important;
  opacity: 0.66;
  filter: saturate(0.86);
}

#app :is(.btn-refresh, .btn-icon, .icon-btn, .btn-close, .search-clear, .btn-scroll-bottom) {
  width: var(--control-height-md);
  min-width: var(--control-height-md);
  height: var(--control-height-md);
  min-height: var(--control-height-md);
  padding: 0 !important;
  border-radius: var(--control-radius) !important;
  border: 1px solid var(--control-border) !important;
  background: var(--control-surface) !important;
  box-shadow: var(--button-rim), var(--button-depth-shadow), var(--control-shadow-soft) !important;
  transition:
    transform var(--transition-smooth),
    box-shadow var(--transition-smooth),
    background var(--transition-smooth),
    border-color var(--transition-smooth),
    color var(--transition-smooth),
    filter var(--transition-smooth) !important;
}

#app :is(.btn-refresh, .btn-icon, .icon-btn, .btn-close, .search-clear, .btn-scroll-bottom):hover {
  border-color: var(--control-border-hover) !important;
  background: var(--control-surface-hover) !important;
  box-shadow: var(--button-rim), var(--button-depth-shadow), var(--control-shadow-hover) !important;
  transform: translateY(-1px);
  filter: saturate(1.02);
}

#app :is(.btn-refresh, .btn-icon, .icon-btn, .btn-close, .search-clear, .btn-scroll-bottom):active {
  transform: translateY(1px) scale(0.99);
  box-shadow: var(--button-rim), var(--button-depth-shadow), var(--control-shadow-pressed) !important;
}

#app :is(.btn-refresh, .btn-icon, .icon-btn, .btn-close, .search-clear, .btn-scroll-bottom):focus-visible {
  box-shadow: var(--control-ring-primary), var(--button-rim), var(--button-depth-shadow), var(--control-shadow-hover) !important;
}

#app :is(input, textarea, select, .form-input, .form-select, .form-textarea, .search-input, .toolbar-select, .name-input, .desc-input, .conv-title-input, .scene-select, .model-select, .palette-search, .kb-search) {
  min-height: var(--control-height-lg);
  border-radius: var(--control-radius) !important;
  border: 1px solid var(--control-border) !important;
  background: var(--control-surface) !important;
  color: var(--color-text) !important;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.42), 0 1px 1px rgba(var(--color-shadow-rgb), 0.02) !important;
  transition:
    transform var(--transition-smooth),
    box-shadow var(--transition-smooth),
    background var(--transition-smooth),
    border-color var(--transition-smooth),
    color var(--transition-smooth) !important;
}

#app :is(input, textarea, select, .form-input, .form-select, .form-textarea, .search-input, .toolbar-select, .name-input, .desc-input, .conv-title-input, .scene-select, .model-select, .palette-search, .kb-search)::placeholder {
  color: var(--control-placeholder) !important;
}

#app :is(input, textarea, select, .form-input, .form-select, .form-textarea, .search-input, .toolbar-select, .name-input, .desc-input, .conv-title-input, .scene-select, .model-select, .palette-search, .kb-search):hover {
  border-color: var(--control-border-hover) !important;
  background: var(--control-surface-hover) !important;
}

#app :is(input, textarea, select, .form-input, .form-select, .form-textarea, .search-input, .toolbar-select, .name-input, .desc-input, .conv-title-input, .scene-select, .model-select, .palette-search, .kb-search):focus,
#app :is(input, textarea, select, .form-input, .form-select, .form-textarea, .search-input, .toolbar-select, .name-input, .desc-input, .conv-title-input, .scene-select, .model-select, .palette-search, .kb-search):focus-visible {
  border-color: var(--control-border-active) !important;
  background: color-mix(in srgb, var(--surface-card-strong) 98%, rgba(255, 255, 255, 0.16) 2%) !important;
  box-shadow: var(--control-ring-primary), inset 0 1px 0 rgba(255, 255, 255, 0.48) !important;
}

#app :is(input, textarea, select, .form-input, .form-select, .form-textarea, .search-input, .toolbar-select, .name-input, .desc-input, .conv-title-input, .scene-select, .model-select, .palette-search, .kb-search):disabled {
  background: var(--control-surface-disabled) !important;
  border-color: color-mix(in srgb, var(--control-border) 86%, transparent) !important;
  color: color-mix(in srgb, var(--color-text-secondary) 72%, transparent) !important;
  box-shadow: none !important;
  cursor: not-allowed;
}

#app :is(textarea, .form-textarea) {
  min-height: 108px;
  padding-top: 12px !important;
  padding-bottom: 12px !important;
  line-height: 1.65;
}

#app :is(select, .toolbar-select, .scene-select, .model-select, .form-select) {
  background-position: right 14px center;
  background-size: 12px 8px;
  padding-right: 40px !important;
}

#app :is(.input-wrapper, .search-input-wrapper, .toolbar-filters, .chat-scene-bar, .composer-quick-actions, .model-selector) {
  border-radius: var(--control-radius-xl) !important;
  border: 1px solid var(--control-border) !important;
  background: color-mix(in srgb, var(--surface-card) 90%, rgba(255, 255, 255, 0.12) 10%) !important;
  box-shadow: var(--control-shadow-soft) !important;
  backdrop-filter: blur(18px) saturate(145%);
  -webkit-backdrop-filter: blur(18px) saturate(145%);
  transition:
    transform var(--transition-smooth),
    box-shadow var(--transition-smooth),
    background var(--transition-smooth),
    border-color var(--transition-smooth);
}

#app :is(.input-wrapper, .search-input-wrapper, .toolbar-filters, .chat-scene-bar, .composer-quick-actions, .model-selector):hover {
  border-color: var(--control-border-hover) !important;
  box-shadow: var(--control-shadow-hover) !important;
}

#app :is(.input-wrapper, .search-input-wrapper, .toolbar-filters, .chat-scene-bar, .composer-quick-actions, .model-selector):focus-within {
  border-color: var(--control-border-active) !important;
  background: color-mix(in srgb, var(--surface-card-strong) 98%, rgba(255, 255, 255, 0.14) 2%) !important;
  box-shadow: var(--control-ring-primary), var(--control-shadow-hover) !important;
  transform: translateY(-1px);
}

#app :is(.search-input-wrapper, .input-wrapper) :is(.search-input, .palette-search, .name-input, .desc-input, .conv-title-input) {
  border: none !important;
  background: transparent !important;
  box-shadow: none !important;
}

#app :is(.toggle-switch, .toggle-switch-sm, .toggle) {
  transition: transform var(--transition-smooth), opacity var(--transition-smooth);
}

#app :is(.toggle-slider, .toggle-slider-sm) {
  border: 1px solid color-mix(in srgb, white 22%, var(--control-border) 78%);
  background: var(--toggle-track) !important;
  box-shadow: inset 0 1px 2px rgba(var(--color-shadow-rgb), 0.12), 0 1px 0 rgba(255, 255, 255, 0.18);
  transition:
    transform var(--transition-smooth),
    box-shadow var(--transition-smooth),
    border-color var(--transition-smooth),
    background var(--transition-smooth);
}

#app :is(.toggle-slider, .toggle-slider-sm)::before,
#app :is(.toggle-slider, .toggle-slider-sm)::after {
  background: var(--toggle-thumb);
  box-shadow: 0 6px 16px rgba(var(--color-shadow-rgb), 0.18), inset 0 1px 0 rgba(255, 255, 255, 0.78);
  transition:
    transform var(--transition-smooth),
    box-shadow var(--transition-smooth),
    background var(--transition-smooth);
}

#app :is(.toggle-switch:hover .toggle-slider, .toggle-switch-sm:hover .toggle-slider-sm, .toggle:hover .toggle-slider) {
  border-color: var(--control-border-hover);
}

#app :is(.toggle-switch input:checked + .toggle-slider, .toggle-switch-sm input:checked + .toggle-slider-sm, .toggle input:checked + .toggle-slider, .auto-operate-toggle input:checked + .toggle-slider-sm) {
  border-color: color-mix(in srgb, var(--color-success) 24%, var(--control-border)) !important;
  background: var(--toggle-track-active) !important;
  box-shadow: inset 0 1px 1px rgba(255, 255, 255, 0.16), 0 10px 22px color-mix(in srgb, var(--color-success) 18%, transparent) !important;
}

#app :is(.toggle-switch:has(input:focus-visible), .toggle-switch-sm:has(input:focus-visible), .toggle:has(input:focus-visible)) :is(.toggle-slider, .toggle-slider-sm) {
  box-shadow: var(--control-ring-primary), 0 10px 20px rgba(var(--color-shadow-rgb), 0.1) !important;
}

#app :is(.toggle-switch input:disabled + .toggle-slider, .toggle-switch-sm input:disabled + .toggle-slider-sm, .toggle input:disabled + .toggle-slider) {
  opacity: 0.62;
  filter: saturate(0.8);
}

@media (prefers-reduced-motion: reduce) {
  #app :is(.tab-btn, .tab, .filter-btn, .theme-btn, .btn-secondary, .btn-search, .btn-refresh, .btn-test, .btn-action, .btn-fix, .btn-preset, .btn-delete, .btn-link, .tb-btn, .draft-action, .btn-empty-action, .btn-clear-history, .btn-stop, .btn-bot-stop, .btn-primary, .btn-bot-start, .btn-send, .btn-new-chat, .btn-approve, .btn-confirm, .install-btn, .input-wrapper, .search-input-wrapper, .toolbar-filters, .chat-scene-bar, .composer-quick-actions, .model-selector, .toggle-slider, .toggle-slider-sm, .btn-icon, .icon-btn, .btn-close, .search-clear, .btn-scroll-bottom, .icon-option, .nav-item, .role-card, .theme-card) {
    transition: none !important;
    animation: none !important;
  }
}

#app :is(
  .agent-icon,
  .role-icon,
  .package-avatar,
  .quick-action-icon-wrap,
  .mention-icon,
  .empty-icon,
  .plan-icon,
  .step-status-icon,
  .chip-icon,
  .icon-option,
  .node-icon
) {
  --icon-accent: var(--color-primary);
  display: inline-flex !important;
  align-items: center !important;
  justify-content: center !important;
  border-radius: 16px !important;
  border: 1px solid color-mix(in srgb, var(--icon-accent) 18%, transparent) !important;
  background: linear-gradient(180deg, color-mix(in srgb, var(--icon-accent) 88%, white 12%) 0%, color-mix(in srgb, var(--icon-accent) 84%, black 16%) 100%) !important;
  color: #fff !important;
  box-shadow: 0 14px 24px color-mix(in srgb, var(--icon-accent) 20%, transparent) !important;
}

#app .agent-icon { --icon-accent: #0a84ff; }
#app .role-icon { --icon-accent: #7c73ff; }
#app .package-avatar { --icon-accent: #ff9f0a; }
#app .quick-action-icon-wrap { --icon-accent: #34c759; }
#app .mention-icon { --icon-accent: #ff2d55; }
#app .empty-icon { --icon-accent: #5e5ce6; }
#app .plan-icon,
#app .step-status-icon,
#app .node-icon { --icon-accent: var(--color-primary); }
#app .chip-icon,
#app .icon-option { --icon-accent: #64d2ff; }

#app .node-icon {
  width: 40px !important;
  height: 40px !important;
  padding: 0 !important;
}

#app .theme-gallery {
  grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
  gap: 14px;
}

#app .theme-card {
  gap: 14px !important;
  padding: 16px !important;
}

#app .theme-card.active {
  border-color: color-mix(in srgb, var(--color-primary) 22%, var(--border-float)) !important;
  box-shadow: var(--shadow-card-medium), 0 0 0 1px color-mix(in srgb, var(--color-primary) 20%, transparent) !important;
}

#app .theme-colors {
  gap: 8px;
}

#app .color-swatch {
  width: 30px;
  height: 30px;
  border: 3px solid rgba(255, 255, 255, 0.92);
  box-shadow: 0 8px 18px rgba(var(--color-shadow-rgb), 0.08);
}

#app .theme-check {
  border-radius: 999px;
  background: linear-gradient(180deg, color-mix(in srgb, var(--color-primary) 96%, white 4%) 0%, color-mix(in srgb, var(--color-primary) 82%, black 18%) 100%) !important;
  box-shadow: 0 12px 20px color-mix(in srgb, var(--color-primary) 24%, transparent);
}

#app .chat-view {
  display: flex;
  gap: 16px;
  height: 100%;
  padding: 18px;
  background: transparent;
}

#app .chat-view .conversation-sidebar,
#app .chat-view .message-area {
  border-radius: 28px;
  border: 1px solid var(--border-float);
  background: linear-gradient(180deg, var(--surface-card-strong) 0%, color-mix(in srgb, var(--surface-card-muted) 90%, transparent) 100%);
  box-shadow: var(--shadow-card-soft);
  overflow: hidden;
}

#app .chat-view .conversation-sidebar {
  width: 296px;
  border-right: 1px solid var(--border-float) !important;
}

#app .chat-view .message-area {
  min-width: 0;
  background:
    radial-gradient(circle at top right, color-mix(in srgb, var(--color-primary) 7%, transparent) 0%, transparent 26%),
    linear-gradient(180deg, var(--surface-card-strong) 0%, color-mix(in srgb, var(--surface-card-muted) 92%, transparent) 100%);
}

#app .chat-view .sidebar-header,
#app .chat-view .input-area {
  background: color-mix(in srgb, var(--surface-card-muted) 94%, transparent);
  border-color: var(--border-float);
}

#app .chat-view .sidebar-header {
  padding: 16px;
}

#app .chat-view .conversation-list {
  padding: 10px;
}

#app .chat-view .conversation-item {
  margin-bottom: 6px;
  border-radius: 18px;
  border: 1px solid transparent;
}

#app .chat-view .conversation-item.active {
  border-color: color-mix(in srgb, var(--color-primary) 18%, var(--border-float));
  background: linear-gradient(180deg, var(--surface-card-strong) 0%, color-mix(in srgb, var(--color-primary) 8%, var(--surface-card-muted)) 100%);
  box-shadow: var(--shadow-card-soft);
}

#app .chat-view .welcome-screen {
  margin: 24px;
  padding: 32px;
  border-radius: 28px;
  border: 1px solid var(--border-float);
  background: linear-gradient(180deg, var(--surface-card-strong) 0%, color-mix(in srgb, var(--color-primary) 5%, var(--surface-card-muted)) 100%);
  box-shadow: var(--shadow-card-soft);
}

#app .chat-view .message-wrapper.assistant .message-bubble {
  background: var(--surface-card-strong) !important;
  border-color: var(--border-float) !important;
  box-shadow: var(--shadow-card-soft) !important;
}

#app .chat-view .message-wrapper.user .message-bubble {
  border-radius: 22px 22px 8px 22px;
  background: linear-gradient(180deg, color-mix(in srgb, var(--color-primary) 96%, white 4%) 0%, color-mix(in srgb, var(--color-primary) 82%, black 18%) 100%) !important;
  box-shadow: 0 14px 30px color-mix(in srgb, var(--color-primary) 18%, transparent) !important;
}

#app .chat-view .input-area {
  padding: 14px 18px 18px;
}

#app .chat-view .input-wrapper {
  border-radius: 22px !important;
  border-color: var(--border-float) !important;
  background: linear-gradient(180deg, var(--surface-card-strong) 0%, color-mix(in srgb, var(--surface-card-muted) 96%, transparent) 100%) !important;
  box-shadow: var(--shadow-card-soft);
}

#app .chat-view :is(.scene-select, .model-select) {
  min-height: 36px;
  border-radius: 12px !important;
}

#app .chat-view :is(.btn-send, .btn-stop, .btn-scroll-bottom) {
  border-radius: 16px !important;
}

#app .workflow-page {
  height: 100%;
  padding: 18px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

#app .workflow-page :is(.toolbar, .left-panel, .draft-panel, .canvas-area, .history-run-list, .history-detail) {
  border-radius: 24px !important;
  border: 1px solid var(--border-float) !important;
  background: linear-gradient(180deg, var(--surface-card-strong) 0%, color-mix(in srgb, var(--surface-card-muted) 92%, transparent) 100%) !important;
  box-shadow: var(--shadow-card-soft) !important;
}

#app .workflow-page .toolbar {
  padding: 12px 14px;
}

#app .workflow-page .main-area {
  gap: 16px;
}

#app .workflow-page .canvas-area {
  overflow: hidden;
  background:
    radial-gradient(circle at top right, color-mix(in srgb, var(--color-primary) 6%, transparent) 0%, transparent 24%),
    linear-gradient(180deg, var(--surface-card-strong) 0%, color-mix(in srgb, var(--surface-card-muted) 94%, transparent) 100%) !important;
}

#app .workflow-page :is(.palette-section, .workflow-list-section, .guide-section--hero) {
  border-radius: 20px !important;
  border: 1px solid var(--border-float) !important;
  background: color-mix(in srgb, var(--surface-card) 96%, transparent) !important;
}

#app .workflow-page :is(.palette-card, .wf-list-item, .run-card--list, .step-row--dify) {
  border-radius: 18px !important;
  border: 1px solid var(--border-float) !important;
  background: var(--surface-card-strong) !important;
  box-shadow: none !important;
}

#app .workflow-page .empty-icon {
  width: 84px;
  height: 84px;
}

#app :is(.agent-node, .skill-node, .webhook-node) {
  width: 176px !important;
  padding: 14px 14px 12px !important;
  gap: 8px !important;
  border-radius: 22px !important;
  border: 1px solid var(--border-float) !important;
  background: linear-gradient(180deg, var(--surface-card-strong) 0%, color-mix(in srgb, var(--color-primary) 7%, var(--surface-card-muted)) 100%) !important;
  box-shadow: var(--shadow-card-soft) !important;
}

#app .skill-node {
  background: linear-gradient(180deg, var(--surface-card-strong) 0%, color-mix(in srgb, #7c73ff 8%, var(--surface-card-muted)) 100%) !important;
}

#app .webhook-node {
  background: linear-gradient(180deg, var(--surface-card-strong) 0%, color-mix(in srgb, #64d2ff 10%, var(--surface-card-muted)) 100%) !important;
}

#app .agent-node.selected,
#app .skill-node.selected,
#app .webhook-node.selected {
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-primary) 18%, transparent), var(--shadow-card-medium) !important;
}

#app .agent-node .node-icon { --icon-accent: #0a84ff; }
#app .skill-node .node-icon { --icon-accent: #7c73ff; }
#app .webhook-node .node-icon { --icon-accent: #64d2ff; }

#app .start-end-node {
  width: 90px !important;
  height: 90px !important;
  box-shadow: var(--shadow-card-medium) !important;
}

#app .start-end-node.start {
  background: linear-gradient(180deg, color-mix(in srgb, var(--color-success) 92%, white 8%) 0%, color-mix(in srgb, var(--color-success) 78%, black 22%) 100%) !important;
  border-color: color-mix(in srgb, var(--color-success) 76%, black 24%) !important;
}

#app .start-end-node.end {
  background: linear-gradient(180deg, color-mix(in srgb, var(--color-danger) 92%, white 8%) 0%, color-mix(in srgb, var(--color-danger) 78%, black 22%) 100%) !important;
  border-color: color-mix(in srgb, var(--color-danger) 76%, black 24%) !important;
}

#app .condition-wrapper .diamond {
  width: 118px !important;
  height: 84px !important;
  border-radius: 14px !important;
  border: 1px solid color-mix(in srgb, var(--color-warning) 24%, transparent) !important;
  background: linear-gradient(180deg, color-mix(in srgb, var(--color-warning) 14%, white 86%) 0%, color-mix(in srgb, var(--color-warning) 18%, transparent) 100%) !important;
  box-shadow: var(--shadow-card-soft) !important;
}

#app .condition-wrapper.selected .diamond {
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-warning) 22%, transparent), var(--shadow-card-medium) !important;
}

@media (max-width: 1024px) {
  #app .chat-view {
    padding: 14px;
    gap: 12px;
  }

  #app .chat-view .conversation-sidebar {
    width: 252px;
  }

  #app .workflow-page {
    padding: 14px;
  }
}

@media (max-width: 768px) {
  #app .app-route-view:is(.agent-center-view, .skills-hub-view, .skills-module-view, .skills-view) {
    padding: 14px;
  }

  #app .chat-view {
    padding: 12px;
  }

  #app .chat-view .conversation-sidebar {
    display: none;
  }

  #app .chat-view .welcome-screen {
    margin: 16px;
    padding: 22px;
  }
}
/* === IOS_SYSTEM_UI_OVERRIDE_END === */


/* === ELEMENT_PLUS_SYSTEM_THEME_START === */
:root {
  --el-color-primary: var(--color-primary);
  --el-color-success: var(--color-success);
  --el-color-warning: var(--color-warning);
  --el-color-danger: var(--color-danger);
  --el-color-primary-light-3: color-mix(in srgb, var(--color-primary) 72%, white 28%);
  --el-color-primary-light-5: color-mix(in srgb, var(--color-primary) 56%, white 44%);
  --el-color-primary-light-7: color-mix(in srgb, var(--color-primary) 34%, white 66%);
  --el-color-primary-light-8: color-mix(in srgb, var(--color-primary) 24%, white 76%);
  --el-color-primary-light-9: color-mix(in srgb, var(--color-primary) 14%, white 86%);
  --el-color-primary-dark-2: color-mix(in srgb, var(--color-primary) 82%, black 18%);
  --el-bg-color: var(--surface-card-strong);
  --el-bg-color-page: var(--surface-base);
  --el-bg-color-overlay: var(--surface-card-strong);
  --el-fill-color-blank: var(--surface-card-strong);
  --el-fill-color-light: color-mix(in srgb, var(--color-primary) 8%, var(--surface-card));
  --el-fill-color: color-mix(in srgb, var(--surface-card) 94%, rgba(255, 255, 255, 0.14) 6%);
  --el-fill-color-darker: color-mix(in srgb, var(--surface-card) 88%, rgba(0, 0, 0, 0.03) 12%);
  --el-text-color-primary: var(--color-text);
  --el-text-color-regular: var(--color-text-secondary);
  --el-text-color-secondary: var(--color-text-secondary);
  --el-text-color-placeholder: var(--color-text-muted);
  --el-border-color: var(--control-border);
  --el-border-color-light: color-mix(in srgb, var(--control-border) 82%, transparent);
  --el-border-color-lighter: color-mix(in srgb, var(--control-border) 68%, transparent);
  --el-border-radius-base: 16px;
  --el-border-radius-round: 999px;
  --el-box-shadow-light: var(--shadow-card-soft);
  --el-box-shadow: var(--shadow-card-medium);
  --el-mask-color: var(--color-overlay);
  --el-disabled-bg-color: var(--control-surface-disabled);
  --el-disabled-text-color: color-mix(in srgb, var(--color-text-secondary) 72%, transparent);
  --el-disabled-border-color: color-mix(in srgb, var(--control-border) 82%, transparent);
  --el-font-size-base: 14px;
}

[data-theme='dark'] {
  --el-bg-color: var(--surface-card-muted);
  --el-bg-color-page: var(--surface-base);
  --el-bg-color-overlay: color-mix(in srgb, var(--surface-card-strong) 96%, rgba(15, 23, 32, 0.3) 4%);
  --el-fill-color-blank: var(--surface-card-strong);
  --el-fill-color-light: color-mix(in srgb, var(--color-primary) 12%, var(--surface-card-muted));
  --el-fill-color: color-mix(in srgb, var(--surface-card-muted) 92%, rgba(255, 255, 255, 0.04) 8%);
  --el-fill-color-darker: color-mix(in srgb, var(--surface-card-muted) 84%, rgba(255, 255, 255, 0.08) 16%);
  --el-border-color: var(--control-border);
  --el-border-color-light: color-mix(in srgb, var(--control-border) 76%, transparent);
  --el-border-color-lighter: color-mix(in srgb, var(--control-border) 62%, transparent);
  --el-text-color-primary: var(--color-text);
  --el-text-color-regular: var(--color-text-secondary);
  --el-text-color-secondary: var(--color-text-secondary);
  --el-text-color-placeholder: var(--color-text-muted);
}

#app .el-button:not(.is-text):not(.el-button--text):not(.el-button--link):not(.is-link) {
  font-family: inherit;
  min-height: var(--control-height-md);
  padding: 0 14px !important;
  border-radius: var(--control-radius) !important;
  border: 1px solid var(--control-border) !important;
  background: var(--control-surface) !important;
  color: var(--color-text-secondary) !important;
  box-shadow: var(--button-rim), var(--button-depth-shadow), var(--control-shadow-soft) !important;
  transition:
    transform var(--transition-smooth),
    box-shadow var(--transition-smooth),
    background var(--transition-smooth),
    border-color var(--transition-smooth),
    color var(--transition-smooth),
    filter var(--transition-smooth) !important;
}

#app .el-button:not(.is-text):not(.el-button--text):not(.el-button--link):not(.is-link):hover {
  color: var(--color-text) !important;
  border-color: var(--control-border-hover) !important;
  background: var(--control-surface-hover) !important;
  box-shadow: var(--button-rim), var(--button-depth-shadow), var(--control-shadow-hover) !important;
  transform: translateY(-1px);
  filter: saturate(1.02);
}

#app .el-button:not(.is-text):not(.el-button--text):not(.el-button--link):not(.is-link):active {
  background: var(--control-surface-active) !important;
  box-shadow: var(--button-rim), var(--button-depth-shadow), var(--control-shadow-pressed) !important;
  transform: translateY(1px) scale(0.99);
}

#app .el-button--primary {
  min-height: var(--control-height-lg);
  padding: 0 16px !important;
  border-color: color-mix(in srgb, white 10%, var(--color-primary) 90%) !important;
  background: var(--button-primary-surface) !important;
  color: #fff !important;
  box-shadow: var(--button-primary-rim), var(--control-shadow-primary) !important;
}

#app .el-button--primary:hover {
  border-color: color-mix(in srgb, white 14%, var(--color-primary) 86%) !important;
  background: var(--button-primary-surface-hover) !important;
  color: #fff !important;
  box-shadow: var(--button-primary-rim), var(--control-shadow-primary-hover) !important;
  transform: translateY(-1px) scale(1.005);
  filter: saturate(1.04);
}

#app .el-button--primary:active {
  border-color: color-mix(in srgb, white 10%, var(--color-primary) 90%) !important;
  background: var(--button-primary-surface-active) !important;
  color: #fff !important;
  box-shadow: var(--button-primary-rim), var(--control-shadow-primary-pressed) !important;
  transform: translateY(1px) scale(0.99);
}

#app .el-button--danger:not(.el-button--primary):not(.is-text):not(.el-button--text):not(.el-button--link):not(.is-link) {
  border-color: color-mix(in srgb, var(--color-danger) 16%, var(--control-border)) !important;
  background: linear-gradient(180deg, color-mix(in srgb, var(--surface-card-strong) 94%, rgba(255, 255, 255, 0.24) 6%) 0%, color-mix(in srgb, var(--color-danger) 8%, var(--surface-card-muted)) 100%) !important;
  color: var(--color-danger) !important;
}

#app .el-button--danger:not(.el-button--primary):not(.is-text):not(.el-button--text):not(.el-button--link):not(.is-link):hover {
  border-color: color-mix(in srgb, var(--color-danger) 24%, var(--control-border)) !important;
  background: linear-gradient(180deg, color-mix(in srgb, var(--surface-card-strong) 94%, rgba(255, 255, 255, 0.28) 6%) 0%, color-mix(in srgb, var(--color-danger) 12%, var(--surface-card-muted)) 100%) !important;
  color: color-mix(in srgb, var(--color-danger) 90%, var(--color-text) 10%) !important;
}

#app .el-button.is-disabled,
#app .el-button.is-disabled:hover,
#app .el-button.is-disabled:active {
  background: var(--control-surface-disabled) !important;
  border-color: color-mix(in srgb, var(--control-border) 86%, transparent) !important;
  color: color-mix(in srgb, var(--color-text-secondary) 74%, transparent) !important;
  box-shadow: none !important;
  transform: none !important;
  opacity: 0.66;
  filter: saturate(0.86);
}

#app .el-button:not(.is-text):not(.el-button--text):not(.el-button--link):not(.is-link):focus-visible {
  box-shadow: var(--control-ring-primary), var(--button-rim), var(--button-depth-shadow), var(--control-shadow-hover) !important;
}

#app .el-button--primary:focus-visible {
  box-shadow: var(--control-ring-primary), var(--button-primary-rim), var(--control-shadow-primary-hover) !important;
}

#app .el-select__wrapper.is-focused,
#app .el-textarea__inner:focus {
  box-shadow: var(--control-ring-primary) !important;
}

.ui-surface-popper.el-popper {
  border-radius: 20px;
  border: 1px solid var(--border-float);
  background: linear-gradient(180deg, color-mix(in srgb, var(--surface-card-strong) 98%, rgba(255, 255, 255, 0.18) 2%) 0%, color-mix(in srgb, var(--surface-card-muted) 94%, transparent) 100%);
  box-shadow: var(--shadow-card-soft);
  backdrop-filter: blur(20px);
  overflow: hidden;
}

.ui-select-popper.el-popper {
  border-radius: 24px;
  border: 1px solid color-mix(in srgb, var(--border-float) 92%, transparent);
  background: linear-gradient(180deg, color-mix(in srgb, white 92%, var(--surface-elevated) 8%) 0%, color-mix(in srgb, white 84%, var(--surface-card) 16%) 100%);
  box-shadow: 0 24px 56px rgba(var(--color-shadow-rgb), 0.12), 0 8px 24px rgba(var(--color-shadow-rgb), 0.06);
  backdrop-filter: blur(22px) saturate(150%);
}

[data-theme='dark'] .ui-select-popper.el-popper {
  border-color: color-mix(in srgb, var(--border-float) 96%, transparent);
  background: linear-gradient(180deg, color-mix(in srgb, var(--surface-elevated) 94%, rgba(255, 255, 255, 0.04) 6%) 0%, color-mix(in srgb, var(--surface-card-muted) 98%, rgba(0, 0, 0, 0.12) 2%) 100%);
  box-shadow: 0 26px 52px rgba(0, 0, 0, 0.42);
}

.ui-surface-popper.el-popper .el-popper__arrow::before {
  border-color: var(--border-float);
  background: color-mix(in srgb, var(--surface-card-strong) 98%, transparent);
}

.ui-select-popper .el-select-dropdown__list {
  padding: 10px;
}

.ui-select-popper .el-select-dropdown__wrap,
.ui-select-popper .el-scrollbar__wrap {
  max-height: min(360px, calc(100vh - 40px)) !important;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
  scrollbar-width: thin;
  scrollbar-color: color-mix(in srgb, var(--color-primary) 18%, var(--color-text-muted)) transparent;
}

.ui-select-popper .el-select-dropdown__wrap::-webkit-scrollbar,
.ui-select-popper .el-scrollbar__wrap::-webkit-scrollbar {
  width: 12px;
  height: 12px;
}

.ui-select-popper .el-select-dropdown__wrap::-webkit-scrollbar-track,
.ui-select-popper .el-scrollbar__wrap::-webkit-scrollbar-track {
  margin: 10px 2px 10px 0;
  border-radius: 999px;
  background: color-mix(in srgb, var(--surface-card-muted, transparent) 34%, transparent);
}

.ui-select-popper .el-select-dropdown__wrap::-webkit-scrollbar-thumb,
.ui-select-popper .el-scrollbar__wrap::-webkit-scrollbar-thumb {
  min-height: 36px;
  border: 3px solid transparent;
  border-radius: 999px;
  background: linear-gradient(180deg, color-mix(in srgb, white 22%, var(--color-primary) 78%) 0%, color-mix(in srgb, var(--color-primary) 56%, var(--color-text-secondary)) 100%);
  background-clip: padding-box;
}

.ui-select-popper .el-select-dropdown__wrap::-webkit-scrollbar-thumb:hover,
.ui-select-popper .el-scrollbar__wrap::-webkit-scrollbar-thumb:hover {
  background: linear-gradient(180deg, color-mix(in srgb, white 18%, var(--color-primary) 82%) 0%, color-mix(in srgb, var(--color-primary) 64%, var(--color-text)) 100%);
  background-clip: padding-box;
}

.ui-select-popper .el-select-dropdown__wrap::-webkit-scrollbar-button,
.ui-select-popper .el-scrollbar__wrap::-webkit-scrollbar-button {
  display: none !important;
  width: 0;
  height: 0;
}

.ui-select-popper .el-select-dropdown__wrap::-webkit-scrollbar-button:single-button,
.ui-select-popper .el-scrollbar__wrap::-webkit-scrollbar-button:single-button,
.ui-select-popper .el-select-dropdown__wrap::-webkit-scrollbar-button:start:decrement,
.ui-select-popper .el-scrollbar__wrap::-webkit-scrollbar-button:start:decrement,
.ui-select-popper .el-select-dropdown__wrap::-webkit-scrollbar-button:end:increment,
.ui-select-popper .el-scrollbar__wrap::-webkit-scrollbar-button:end:increment {
  display: none !important;
  width: 0;
  height: 0;
}

.ui-select-popper .el-select-dropdown__wrap::-webkit-scrollbar-corner,
.ui-select-popper .el-scrollbar__wrap::-webkit-scrollbar-corner,
.ui-select-popper .el-select-dropdown__wrap::-webkit-resizer,
.ui-select-popper .el-scrollbar__wrap::-webkit-resizer {
  background: transparent;
}

.ui-surface-popper .el-mention-dropdown__list {
  padding: 8px;
  max-height: min(360px, calc(100vh - 40px));
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
  scrollbar-width: thin;
  scrollbar-color: color-mix(in srgb, var(--color-primary) 18%, var(--color-text-muted)) transparent;
}

.ui-surface-popper .el-mention-dropdown__list::-webkit-scrollbar {
  width: 12px;
  height: 12px;
}

.ui-surface-popper .el-mention-dropdown__list::-webkit-scrollbar-track {
  margin: 10px 2px 10px 0;
  border-radius: 999px;
  background: color-mix(in srgb, var(--surface-card-muted, transparent) 34%, transparent);
}

.ui-surface-popper .el-mention-dropdown__list::-webkit-scrollbar-thumb {
  min-height: 36px;
  border: 3px solid transparent;
  border-radius: 999px;
  background: linear-gradient(180deg, color-mix(in srgb, white 22%, var(--color-primary) 78%) 0%, color-mix(in srgb, var(--color-primary) 56%, var(--color-text-secondary)) 100%);
  background-clip: padding-box;
}

.ui-surface-popper .el-mention-dropdown__list::-webkit-scrollbar-thumb:hover {
  background: linear-gradient(180deg, color-mix(in srgb, white 18%, var(--color-primary) 82%) 0%, color-mix(in srgb, var(--color-primary) 64%, var(--color-text)) 100%);
  background-clip: padding-box;
}

.ui-surface-popper .el-mention-dropdown__list::-webkit-scrollbar-button {
  display: none !important;
  width: 0;
  height: 0;
}

.ui-surface-popper .el-mention-dropdown__list::-webkit-scrollbar-button:single-button,
.ui-surface-popper .el-mention-dropdown__list::-webkit-scrollbar-button:start:decrement,
.ui-surface-popper .el-mention-dropdown__list::-webkit-scrollbar-button:end:increment {
  display: none !important;
  width: 0;
  height: 0;
}

.ui-surface-popper .el-mention-dropdown__list::-webkit-scrollbar-corner,
.ui-surface-popper .el-mention-dropdown__list::-webkit-resizer {
  background: transparent;
}

.ui-select-popper .el-select-dropdown__item {
  position: relative;
  min-height: 46px;
  margin: 0;
  padding: 0 16px;
  border: 1px solid transparent;
  border-radius: 16px;
  color: var(--color-text);
  font-size: 14px;
  font-weight: 650;
  overflow: hidden;
}

.ui-surface-popper .el-mention-dropdown__item {
  min-height: 40px;
  margin: 0;
  border-radius: 14px;
}

.ui-select-popper .el-select-dropdown__item.is-hovering,
.ui-select-popper .el-select-dropdown__item:hover,
.ui-surface-popper .el-mention-dropdown__item.is-hovering,
.ui-surface-popper .el-mention-dropdown__item:hover {
  background: linear-gradient(180deg, color-mix(in srgb, white 86%, var(--color-primary) 14%) 0%, color-mix(in srgb, white 90%, var(--surface-card) 10%) 100%);
  border-color: color-mix(in srgb, var(--color-primary) 14%, transparent);
}

.ui-select-popper .el-select-dropdown__item.is-selected {
  background: linear-gradient(180deg, color-mix(in srgb, white 82%, var(--color-primary) 18%) 0%, color-mix(in srgb, white 88%, var(--color-primary) 12%) 100%);
  border-color: color-mix(in srgb, var(--color-primary) 18%, var(--border-float));
  color: var(--color-text);
  font-weight: 700;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.72), 0 12px 24px rgba(var(--color-shadow-rgb), 0.08);
}

.ui-surface-popper .el-mention-dropdown__item.is-selected {
  color: var(--color-text);
  font-weight: 700;
}

.ui-surface-popper .el-mention-dropdown__item,
.ui-surface-popper .el-mention-dropdown__item span,
.ui-surface-popper .el-mention-dropdown__item div {
  color: var(--color-text);
}

.ui-surface-popper .el-mention-dropdown__empty {
  padding: 16px 14px;
  color: var(--color-text-secondary);
  font-size: 13px;
}

.ui-surface-popper .mention-option__body {
  color: var(--color-text);
}

.ui-surface-popper .mention-option__name {
  color: var(--color-text) !important;
}

.ui-surface-popper .mention-option__desc {
  color: var(--color-text-secondary) !important;
}

.ui-surface-popper .mention-panel-head,
.ui-surface-popper .mention-panel-foot {
  color: var(--color-text-secondary);
}

.ui-select-popper .el-select-dropdown__empty {
  padding: 16px 14px;
  color: var(--color-text-secondary);
  font-size: 13px;
}
/* === ELEMENT_PLUS_SYSTEM_THEME_END === */
</style>
