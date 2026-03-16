<script setup lang="ts">
import { computed } from 'vue'
import type { WorkflowStepEvent, WorkflowNode } from '../../../shared/types'

const props = defineProps<{
  workflowId: string
  workflowName: string
  nodes: WorkflowNode[]
  steps: Map<string, WorkflowStepEvent>
}>()

const execNodes = computed(() =>
  props.nodes.filter(n => n.type !== 'start' && n.type !== 'end')
)

const completedCount = computed(() =>
  execNodes.value.filter(node => props.steps.get(node.id)?.status === 'completed').length
)

const totalExec = computed(() => execNodes.value.length || 1)

const progress = computed(() =>
  Math.round((completedCount.value / totalExec.value) * 100)
)

const overallStatus = computed(() => {
  const all = [...props.steps.values()]
  if (all.some(s => s.status === 'failed')) return 'failed'
  if (all.some(s => s.status === 'running')) return 'running'
  if (all.filter(s => s.status === 'completed').length >= totalExec.value) return 'completed'
  return 'running'
})

function stepIcon(nodeId: string): string {
  const s = props.steps.get(nodeId)
  if (!s) return '○'
  switch (s.status) {
    case 'completed': return '✓'
    case 'failed': return '✕'
    case 'running': return '▶'
    default: return '○'
  }
}

function stepStatus(nodeId: string): string {
  return props.steps.get(nodeId)?.status ?? 'pending'
}

function stepOutput(nodeId: string): string {
  return props.steps.get(nodeId)?.output?.slice(0, 80) ?? ''
}
</script>

<template>
  <div :class="['wf-progress-card', overallStatus]">
    <div class="card-header">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
      <span class="card-title">工作流：{{ workflowName }}</span>
      <span class="card-progress">[{{ completedCount }}/{{ totalExec }}] {{ progress }}%</span>
      <span :class="['status-badge', overallStatus]">
        {{ overallStatus === 'running' ? '执行中' : overallStatus === 'completed' ? '完成' : '失败' }}
      </span>
    </div>

    <!-- Progress bar -->
    <div class="progress-bar-track">
      <div class="progress-bar-fill" :style="{ width: progress + '%' }" :class="overallStatus" />
    </div>

    <!-- Node list -->
    <div class="node-list">
      <div
        v-for="node in execNodes"
        :key="node.id"
        class="node-row"
        :class="stepStatus(node.id)"
      >
        <span class="node-icon">{{ stepIcon(node.id) }}</span>
        <span class="node-name">{{ node.label }}</span>
        <span v-if="stepStatus(node.id) === 'running'" class="node-status-text">正在执行...</span>
        <span v-else-if="stepOutput(node.id)" class="node-output">{{ stepOutput(node.id) }}</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.wf-progress-card {
  border: 1px solid var(--color-border);
  border-radius: 10px;
  padding: 12px 14px;
  background: var(--color-bg-secondary);
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-width: 480px;
}

.wf-progress-card.running { border-color: var(--color-primary); }
.wf-progress-card.completed { border-color: #22c55e; }
.wf-progress-card.failed { border-color: #ef4444; }

.card-header {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
}

.card-header svg { color: var(--color-primary); flex-shrink: 0; }

.card-title { font-weight: 600; color: var(--color-text); flex: 1; }

.card-progress { font-size: 11px; color: var(--color-text-muted); }

.status-badge {
  padding: 1px 7px;
  border-radius: 8px;
  font-size: 10px;
  font-weight: 700;
}
.status-badge.running { background: var(--color-primary-light, #eff6ff); color: var(--color-primary); }
.status-badge.completed { background: rgba(34,197,94,0.1); color: #16a34a; }
.status-badge.failed { background: rgba(239,68,68,0.1); color: #dc2626; }

.progress-bar-track {
  height: 4px;
  background: var(--color-border);
  border-radius: 2px;
  overflow: hidden;
}

.progress-bar-fill {
  height: 100%;
  border-radius: 2px;
  transition: width 0.4s ease;
}
.progress-bar-fill.running { background: var(--color-primary); }
.progress-bar-fill.completed { background: #22c55e; }
.progress-bar-fill.failed { background: #ef4444; }

.node-list { display: flex; flex-direction: column; gap: 3px; }

.node-row {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  padding: 2px 0;
  color: var(--color-text-muted);
}

.node-row.running { color: var(--color-text); }
.node-row.completed { color: var(--color-text); }

.node-icon { width: 14px; text-align: center; font-size: 10px; }
.node-row.completed .node-icon { color: #22c55e; }
.node-row.failed .node-icon { color: #dc2626; }
.node-row.running .node-icon { color: var(--color-primary); animation: pulse-icon 0.8s infinite; }

@keyframes pulse-icon { 0%, 100% { opacity: 1; } 50% { opacity: 0.3; } }

.node-name { font-weight: 500; }
.node-status-text { color: var(--color-text-muted); font-style: italic; }
.node-output { color: var(--color-text-muted); flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
</style>
