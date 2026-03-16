<script setup lang="ts">
import { ref, computed } from 'vue'
import type { TaskPlan } from '../../../shared/types'

const props = defineProps<{
  plan: TaskPlan
}>()

const expandedSteps = ref<Set<string>>(new Set())
const expandedErrors = ref<Set<string>>(new Set())
const outputPreviewLimit = 120
const errorPreviewLimit = 160

const progressPercent = computed(() => {
  if (props.plan.steps.length === 0) return 0
  const done = props.plan.steps.filter(s =>
    s.status === 'completed' || s.status === 'failed' || s.status === 'cancelled'
  ).length
  return Math.round((done / props.plan.steps.length) * 100)
})

const statusLabel = computed(() => {
  switch (props.plan.status) {
    case 'planning': return '规划中'
    case 'executing': return '执行中'
    case 'completed': return '已完成'
    case 'failed': return '失败'
    case 'cancelled': return '已取消'
    default: return props.plan.status
  }
})

const statusClass = computed(() => props.plan.status)

const canCancel = computed(() =>
  props.plan.status === 'planning' || props.plan.status === 'executing'
)

function stepStatusIcon(status: string): string {
  switch (status) {
    case 'completed': return '✓'
    case 'failed': return '✗'
    case 'cancelled': return '⊘'
    default: return '○'
  }
}

function stepStatusClass(status: string): string {
  return `step-${status}`
}

function toggleStepOutput(stepId: string) {
  if (expandedSteps.value.has(stepId)) {
    expandedSteps.value.delete(stepId)
  } else {
    expandedSteps.value.add(stepId)
  }
}

function toggleStepError(stepId: string) {
  if (expandedErrors.value.has(stepId)) {
    expandedErrors.value.delete(stepId)
  } else {
    expandedErrors.value.add(stepId)
  }
}

async function cancelPlan() {
  try {
    await window.api.dispatchCancel(props.plan.id)
  } catch (e) {
    console.error('Cancel failed:', e)
  }
}
</script>

<template>
  <div class="task-plan-card" :class="statusClass">
    <div class="plan-header">
      <div class="plan-icon">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M12 8V4H8" />
          <rect width="16" height="12" x="4" y="8" rx="2" />
          <path d="M2 14h2" />
          <path d="M20 14h2" />
          <path d="M15 13v2" />
          <path d="M9 13v2" />
        </svg>
      </div>
      <div class="plan-title-area">
        <span class="plan-title">Agent 任务规划</span>
        <span class="plan-status-badge" :class="statusClass">{{ statusLabel }}</span>
      </div>
      <button v-if="canCancel" class="cancel-btn" @click="cancelPlan" title="取消执行">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        取消
      </button>
    </div>

    <div class="plan-request">{{ plan.userRequest }}</div>

    <!-- Progress Bar -->
    <div class="progress-bar-wrap">
      <div class="progress-bar">
        <div class="progress-fill" :style="{ width: progressPercent + '%' }" />
      </div>
      <span class="progress-text">{{ progressPercent }}%</span>
    </div>

    <!-- Steps -->
    <div class="plan-steps">
      <div
        v-for="step in plan.steps"
        :key="step.id"
        class="plan-step"
        :class="stepStatusClass(step.status)"
      >
        <div class="step-status-icon" :class="stepStatusClass(step.status)">
          <span v-if="step.status === 'running'" class="step-spinner" />
          <span v-else>{{ stepStatusIcon(step.status) }}</span>
        </div>
        <div class="step-content">
          <div class="step-header">
            <span class="step-agent-name">{{ step.agentName }}</span>
            <span class="step-desc">{{ step.description }}</span>
          </div>
          <!-- Expandable output -->
          <div v-if="step.output && step.status === 'completed'" class="step-output-wrap">
            <button class="step-output-toggle" @click="toggleStepOutput(step.id)">
              {{ expandedSteps.has(step.id) ? '收起结果' : '展开结果' }}
            </button>
            <div v-if="expandedSteps.has(step.id)" class="step-output">
              {{ step.output }}
            </div>
            <div v-else class="step-output step-output-preview">
              {{ step.output.slice(0, outputPreviewLimit) }}{{ step.output.length > outputPreviewLimit ? '...' : '' }}
            </div>
          </div>
          <div v-if="step.error && (step.status === 'failed')" class="step-error-wrap">
            <button
              v-if="step.error.length > errorPreviewLimit"
              class="step-output-toggle step-error-toggle"
              @click="toggleStepError(step.id)"
            >
              {{ expandedErrors.has(step.id) ? '收起错误' : '展开错误' }}
            </button>
            <div
              class="step-error"
              :class="{ 'step-error-preview': step.error.length > errorPreviewLimit && !expandedErrors.has(step.id) }"
            >
              <template v-if="step.error.length > errorPreviewLimit && !expandedErrors.has(step.id)">
                {{ step.error.slice(0, errorPreviewLimit) }}...
              </template>
              <template v-else>
                {{ step.error }}
              </template>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.task-plan-card {
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border);
  border-radius: 10px;
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: 100%;
  transition: border-color 0.2s;
}

.task-plan-card.executing {
  border-color: var(--color-primary);
}

.task-plan-card.completed {
  border-color: #22c55e;
}

.task-plan-card.failed {
  border-color: var(--color-danger);
}

.task-plan-card.cancelled {
  border-color: var(--color-text-muted);
  opacity: 0.8;
}

.plan-header {
  display: flex;
  align-items: center;
  gap: 8px;
}

.plan-icon {
  width: 28px;
  height: 28px;
  border-radius: 6px;
  background: var(--color-primary-light);
  color: var(--color-primary);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.plan-title-area {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1;
}

.plan-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--color-text);
}

.plan-status-badge {
  padding: 1px 8px;
  border-radius: 10px;
  font-size: 10px;
  font-weight: 500;
}

.plan-status-badge.planning { background: rgba(234, 179, 8, 0.1); color: #ca8a04; }
.plan-status-badge.executing { background: var(--color-primary-light); color: var(--color-primary); }
.plan-status-badge.completed { background: rgba(34, 197, 94, 0.1); color: #16a34a; }
.plan-status-badge.failed { background: rgba(239, 68, 68, 0.1); color: #dc2626; }
.plan-status-badge.cancelled { background: rgba(120, 120, 120, 0.1); color: var(--color-text-muted); }

.cancel-btn {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border-radius: 6px;
  background: rgba(239, 68, 68, 0.08);
  color: #dc2626;
  font-size: 11px;
  font-weight: 500;
  border: 1px solid rgba(239, 68, 68, 0.2);
  cursor: pointer;
  transition: all 0.15s;
}

.cancel-btn:hover {
  background: rgba(239, 68, 68, 0.15);
}

.plan-request {
  font-size: 12px;
  color: var(--color-text-secondary);
  line-height: 1.4;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

/* Progress Bar */
.progress-bar-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
}

.progress-bar {
  flex: 1;
  height: 4px;
  border-radius: 2px;
  background: var(--color-bg-tertiary);
  overflow: hidden;
}

.progress-fill {
  height: 100%;
  border-radius: 2px;
  background: var(--color-primary);
  transition: width 0.3s ease;
}

.task-plan-card.completed .progress-fill { background: #22c55e; }
.task-plan-card.failed .progress-fill { background: var(--color-danger); }
.task-plan-card.cancelled .progress-fill { background: var(--color-text-muted); }

.progress-text {
  font-size: 11px;
  color: var(--color-text-muted);
  min-width: 32px;
  text-align: right;
}

/* Steps */
.plan-steps {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.plan-step {
  display: flex;
  gap: 8px;
  padding: 6px 8px;
  border-radius: 6px;
  background: var(--color-bg-tertiary);
  transition: background 0.2s;
}

.plan-step.step-running {
  background: color-mix(in srgb, var(--color-primary) 8%, var(--color-bg-tertiary));
}

.step-status-icon {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  flex-shrink: 0;
  margin-top: 1px;
}

.step-status-icon.step-pending { color: var(--color-text-muted); }
.step-status-icon.step-running { color: var(--color-primary); }
.step-status-icon.step-completed { color: #22c55e; }
.step-status-icon.step-failed { color: var(--color-danger); }
.step-status-icon.step-cancelled { color: var(--color-text-muted); }

.step-spinner {
  display: inline-block;
  width: 12px;
  height: 12px;
  border: 2px solid var(--color-primary);
  border-top-color: transparent;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.step-content {
  flex: 1;
  min-width: 0;
}

.step-header {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.step-agent-name {
  font-size: 12px;
  font-weight: 600;
  color: var(--color-primary);
}

.step-desc {
  font-size: 12px;
  color: var(--color-text-secondary);
}

.step-output-wrap {
  margin-top: 4px;
}

.step-output-toggle {
  font-size: 10px;
  color: var(--color-primary);
  background: transparent;
  border: none;
  cursor: pointer;
  padding: 0;
  margin-bottom: 2px;
}

.step-output {
  font-size: 11px;
  color: var(--color-text-muted);
  line-height: 1.4;
  background: var(--color-bg);
  padding: 4px 6px;
  border-radius: 4px;
  white-space: pre-wrap;
}

.step-output-preview {
  overflow: hidden;
}

.step-error-wrap {
  margin-top: 4px;
}

.step-error-toggle {
  color: var(--color-danger);
}

.step-error {
  font-size: 11px;
  color: var(--color-danger);
  line-height: 1.4;
  background: color-mix(in srgb, var(--color-danger) 6%, var(--color-bg));
  border: 1px solid color-mix(in srgb, var(--color-danger) 18%, transparent);
  padding: 4px 6px;
  border-radius: 4px;
  white-space: pre-wrap;
}

.step-error-preview {
  overflow: hidden;
}
</style>
