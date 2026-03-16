<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'
import { useConfirmState, _resolveConfirm } from '../../composables/useConfirm'

const state = useConfirmState()

function handleKeyDown(e: KeyboardEvent) {
  if (!state.visible) return
  if (e.key === 'Enter') _resolveConfirm(true)
  if (e.key === 'Escape') _resolveConfirm(false)
}

onMounted(() => document.addEventListener('keydown', handleKeyDown))
onUnmounted(() => document.removeEventListener('keydown', handleKeyDown))
</script>

<template>
  <Teleport to="body">
    <Transition name="confirm-fade">
      <div v-if="state.visible" class="confirm-overlay" @click.self="_resolveConfirm(false)">
        <Transition name="confirm-scale">
          <div v-if="state.visible" class="confirm-dialog" role="alertdialog" aria-modal="true">
            <div class="confirm-head">
              <div class="confirm-icon" :class="state.type">
                <svg
                  v-if="state.type === 'danger'"
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                >
                  <circle cx="12" cy="12" r="10" />
                  <line x1="12" y1="8" x2="12" y2="12" />
                  <line x1="12" y1="16" x2="12.01" y2="16" />
                </svg>
                <svg
                  v-else-if="state.type === 'warning'"
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                >
                  <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" />
                  <path d="M12 9v4" />
                  <path d="M12 17h.01" />
                </svg>
                <svg
                  v-else
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                >
                  <circle cx="12" cy="12" r="10" />
                  <path d="M12 16v-4" />
                  <path d="M12 8h.01" />
                </svg>
              </div>

              <div class="confirm-body">
                <h3 class="confirm-title">{{ state.title }}</h3>
                <p class="confirm-message">{{ state.message }}</p>
              </div>
            </div>

            <div class="confirm-actions">
              <button class="btn-cancel" @click="_resolveConfirm(false)">{{ state.cancelText }}</button>
              <button class="btn-confirm" :class="state.type" @click="_resolveConfirm(true)">{{ state.confirmText }}</button>
            </div>
          </div>
        </Transition>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.confirm-overlay {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 9999;
  padding: 20px;
  background:
    radial-gradient(circle at 50% 18%, color-mix(in srgb, var(--color-primary) 10%, transparent) 0%, transparent 36%),
    var(--color-overlay);
  backdrop-filter: blur(14px);
}

.confirm-dialog {
  width: 100%;
  max-width: 424px;
  padding: 24px 24px 20px;
  border-radius: 22px;
  border: 1px solid color-mix(in srgb, var(--color-border) 86%, white 14%);
  background: linear-gradient(
    150deg,
    color-mix(in srgb, var(--color-bg-secondary) 94%, white 6%) 0%,
    color-mix(in srgb, var(--color-primary) 4%, var(--color-bg-secondary)) 100%
  );
  box-shadow:
    inset 0 1px 0 color-mix(in srgb, white 58%, transparent),
    0 30px 70px color-mix(in srgb, black 14%, transparent);
}

.confirm-head {
  display: flex;
  align-items: flex-start;
  gap: 16px;
}

.confirm-icon {
  width: 54px;
  height: 54px;
  flex-shrink: 0;
  border-radius: 16px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid transparent;
  box-shadow: inset 0 1px 0 color-mix(in srgb, white 44%, transparent);
}

.confirm-icon.danger {
  background: linear-gradient(
    145deg,
    color-mix(in srgb, var(--color-danger) 14%, white 86%) 0%,
    color-mix(in srgb, var(--color-danger) 18%, transparent) 100%
  );
  border-color: color-mix(in srgb, var(--color-danger) 24%, transparent);
  color: var(--color-danger);
}

.confirm-icon.warning {
  background: linear-gradient(
    145deg,
    color-mix(in srgb, var(--color-warning) 14%, white 86%) 0%,
    color-mix(in srgb, var(--color-warning) 18%, transparent) 100%
  );
  border-color: color-mix(in srgb, var(--color-warning) 24%, transparent);
  color: var(--color-warning);
}

.confirm-icon.info {
  background: linear-gradient(
    145deg,
    color-mix(in srgb, var(--color-primary) 14%, white 86%) 0%,
    color-mix(in srgb, var(--color-primary) 18%, transparent) 100%
  );
  border-color: color-mix(in srgb, var(--color-primary) 24%, transparent);
  color: var(--color-primary);
}

.confirm-body {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  padding-top: 3px;
}

.confirm-title {
  margin: 0;
  font-size: 18px;
  font-weight: 700;
  letter-spacing: -0.03em;
  color: var(--color-text);
}

.confirm-message {
  margin: 0;
  font-size: 13px;
  line-height: 1.62;
  color: var(--color-text-secondary);
}

.confirm-actions {
  display: flex;
  gap: 10px;
  justify-content: flex-end;
  margin-top: 20px;
}

.btn-cancel,
.btn-confirm {
  min-width: 92px;
  height: 42px;
  padding: 0 18px;
  border-radius: 14px;
  font-size: 13px;
  font-weight: 650;
  cursor: pointer;
  transition:
    transform 0.18s ease,
    border-color 0.18s ease,
    background 0.18s ease,
    box-shadow 0.18s ease,
    color 0.18s ease;
}

.btn-cancel {
  border: 1px solid color-mix(in srgb, var(--color-border) 88%, white 12%);
  background: color-mix(in srgb, var(--color-bg-secondary) 92%, transparent);
  color: var(--color-text-secondary);
  box-shadow: inset 0 1px 0 color-mix(in srgb, white 56%, transparent);
}

.btn-cancel:hover {
  transform: translateY(-1px);
  border-color: color-mix(in srgb, var(--color-primary) 18%, var(--color-border));
  background: color-mix(in srgb, var(--color-primary) 6%, var(--color-bg-secondary));
  color: var(--color-text);
}

.btn-cancel:focus-visible,
.btn-confirm:focus-visible {
  outline: none;
  box-shadow: var(--focus-ring);
}

.btn-confirm {
  border: 1px solid transparent;
  color: #fff;
}

.btn-confirm:hover {
  transform: translateY(-1px);
}

.btn-confirm.danger {
  background: linear-gradient(
    135deg,
    color-mix(in srgb, var(--color-danger) 92%, white 8%) 0%,
    color-mix(in srgb, var(--color-danger) 82%, black 18%) 100%
  );
  box-shadow: 0 16px 30px color-mix(in srgb, var(--color-danger) 24%, transparent);
}

.btn-confirm.warning {
  background: linear-gradient(
    135deg,
    color-mix(in srgb, var(--color-warning) 92%, white 8%) 0%,
    color-mix(in srgb, var(--color-warning) 82%, black 18%) 100%
  );
  box-shadow: 0 16px 30px color-mix(in srgb, var(--color-warning) 24%, transparent);
}

.btn-confirm.info {
  background: linear-gradient(
    135deg,
    color-mix(in srgb, var(--color-primary) 94%, white 6%) 0%,
    color-mix(in srgb, var(--color-primary-hover) 86%, black 14%) 100%
  );
  box-shadow: 0 16px 30px color-mix(in srgb, var(--color-primary) 24%, transparent);
}

[data-theme='dark'] .confirm-dialog {
  background: linear-gradient(
    150deg,
    color-mix(in srgb, var(--color-bg-secondary) 90%, white 10%) 0%,
    color-mix(in srgb, var(--color-primary) 6%, var(--color-bg-secondary)) 100%
  );
}

[data-theme='dark'] .btn-cancel {
  background: color-mix(in srgb, var(--color-bg-secondary) 88%, white 12%);
}

.confirm-fade-enter-active,
.confirm-fade-leave-active {
  transition: opacity 0.22s ease;
}

.confirm-fade-enter-from,
.confirm-fade-leave-to {
  opacity: 0;
}

.confirm-scale-enter-active {
  transition: opacity 0.24s ease, transform 0.24s cubic-bezier(0.22, 1, 0.36, 1);
}

.confirm-scale-leave-active {
  transition: opacity 0.16s ease, transform 0.16s ease;
}

.confirm-scale-enter-from {
  opacity: 0;
  transform: scale(0.92) translateY(12px);
}

.confirm-scale-leave-to {
  opacity: 0;
  transform: scale(0.96) translateY(4px);
}

@media (max-width: 560px) {
  .confirm-dialog {
    padding: 22px 18px 18px;
    border-radius: 20px;
  }

  .confirm-head {
    gap: 14px;
  }

  .confirm-icon {
    width: 48px;
    height: 48px;
    border-radius: 15px;
  }

  .confirm-actions {
    flex-direction: column-reverse;
  }

  .btn-cancel,
  .btn-confirm {
    width: 100%;
  }
}
</style>
