<script setup lang="ts">
import { useToast } from '../../composables/useToast'

const { toasts, remove } = useToast()

const iconMap: Record<string, string> = {
  success: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>',
  error: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>',
  warning: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
  info: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>'
}
</script>

<template>
  <Teleport to="body">
    <TransitionGroup name="toast" tag="div" class="toast-container">
      <div
        v-for="t in toasts"
        :key="t.id"
        class="toast-item"
        :class="t.type"
        @click="remove(t.id)"
      >
        <span class="toast-icon-shell">
          <span class="toast-icon" v-html="iconMap[t.type]" />
        </span>
        <span class="toast-msg">{{ t.message }}</span>
      </div>
    </TransitionGroup>
  </Teleport>
</template>

<style>
.toast-container {
  position: fixed;
  top: 20px;
  right: 22px;
  z-index: 10000;
  display: flex;
  flex-direction: column;
  gap: 12px;
  pointer-events: none;
}

.toast-item {
  --toast-accent: var(--color-primary);
  position: relative;
  overflow: hidden;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px 12px 14px;
  border-radius: 16px;
  font-size: 13.5px;
  font-weight: 600;
  min-width: 250px;
  max-width: 420px;
  pointer-events: auto;
  cursor: pointer;
  border: 1px solid color-mix(in srgb, var(--toast-accent) 18%, var(--color-border));
  background: linear-gradient(
    145deg,
    color-mix(in srgb, var(--color-bg-secondary) 94%, white 6%) 0%,
    color-mix(in srgb, var(--toast-accent) 4%, var(--color-bg-secondary)) 100%
  );
  box-shadow:
    inset 0 1px 0 color-mix(in srgb, white 58%, transparent),
    0 18px 36px color-mix(in srgb, var(--toast-accent) 12%, transparent);
  backdrop-filter: blur(16px);
  transition:
    transform 0.2s ease,
    border-color 0.2s ease,
    box-shadow 0.2s ease;
}

.toast-item::before {
  content: '';
  position: absolute;
  left: 0;
  top: 8px;
  bottom: 8px;
  width: 3px;
  border-radius: 999px;
  background: linear-gradient(
    180deg,
    var(--toast-accent) 0%,
    color-mix(in srgb, var(--toast-accent) 68%, white 32%) 100%
  );
}

.toast-item:hover {
  transform: translateY(-2px);
  border-color: color-mix(in srgb, var(--toast-accent) 24%, var(--color-border));
  box-shadow:
    inset 0 1px 0 color-mix(in srgb, white 60%, transparent),
    0 22px 42px color-mix(in srgb, var(--toast-accent) 16%, transparent);
}

.toast-item.success {
  --toast-accent: var(--color-success);
}

.toast-item.error {
  --toast-accent: var(--color-danger);
}

.toast-item.warning {
  --toast-accent: var(--color-warning);
}

.toast-item.info {
  --toast-accent: var(--color-primary);
}

.toast-icon-shell {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  flex-shrink: 0;
  border-radius: 11px;
  border: 1px solid color-mix(in srgb, var(--toast-accent) 18%, transparent);
  background: color-mix(in srgb, var(--toast-accent) 10%, transparent);
  box-shadow: inset 0 1px 0 color-mix(in srgb, white 40%, transparent);
}

.toast-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--toast-accent);
}

.toast-msg {
  line-height: 1.45;
  color: var(--color-text);
}

[data-theme='dark'] .toast-item {
  background: linear-gradient(
    145deg,
    color-mix(in srgb, var(--color-bg-secondary) 90%, white 10%) 0%,
    color-mix(in srgb, var(--toast-accent) 6%, var(--color-bg-secondary)) 100%
  );
}

.toast-enter-active {
  transition: all 0.34s cubic-bezier(0.16, 1, 0.3, 1);
}

.toast-leave-active {
  transition: all 0.18s ease-in;
}

.toast-enter-from {
  opacity: 0;
  transform: translateX(34px) scale(0.97);
}

.toast-leave-to {
  opacity: 0;
  transform: translateX(40px) scale(0.97);
}

.toast-move {
  transition: transform 0.34s cubic-bezier(0.16, 1, 0.3, 1);
}
</style>
