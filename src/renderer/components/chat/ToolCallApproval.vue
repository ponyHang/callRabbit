<script setup lang="ts">
const props = defineProps<{
  toolCallId: string
  toolName: string
  arguments?: string
}>()

const emit = defineEmits<{
  approve: [toolCallId: string]
  deny: [toolCallId: string]
}>()

function handleApprove() {
  emit('approve', props.toolCallId)
}

function handleDeny() {
  emit('deny', props.toolCallId)
}

const parsedArgs = (() => {
  try {
    return props.arguments ? JSON.stringify(JSON.parse(props.arguments), null, 2) : ''
  } catch {
    return props.arguments || ''
  }
})()
</script>

<template>
  <div class="approval-dialog">
    <div class="approval-header">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>
      </svg>
      <span class="approval-title">工具执行确认</span>
    </div>

    <div class="approval-body">
      <p class="approval-text">
        AI 请求执行工具 <code>{{ toolName }}</code>，是否允许？
      </p>

      <div v-if="parsedArgs" class="approval-args">
        <div class="args-label">参数：</div>
        <pre class="args-code">{{ parsedArgs }}</pre>
      </div>
    </div>

    <div class="approval-actions">
      <button class="btn-deny" @click="handleDeny">
        拒绝
      </button>
      <button class="btn-approve" @click="handleApprove">
        允许执行
      </button>
    </div>
  </div>
</template>

<style scoped>
.approval-dialog {
  border-radius: 10px;
  border: 1px solid rgba(234, 179, 8, 0.4);
  background: var(--color-bg-secondary);
  padding: 14px;
  margin: 10px 0;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
}

.approval-header {
  display: flex;
  align-items: center;
  gap: 8px;
  color: #ca8a04;
  margin-bottom: 10px;
}

.approval-title {
  font-weight: 600;
  font-size: 14px;
}

.approval-body {
  margin-bottom: 12px;
}

.approval-text {
  font-size: 13px;
  color: var(--color-text);
  margin: 0 0 8px;
}

.approval-text code {
  background: rgba(0, 0, 0, 0.1);
  padding: 2px 6px;
  border-radius: 3px;
  font-family: 'Fira Code', 'Consolas', monospace;
  font-size: 12px;
  font-weight: 600;
}

.approval-args {
  margin-top: 8px;
}

.args-label {
  font-size: 11px;
  color: var(--color-text-muted);
  font-weight: 500;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  margin-bottom: 4px;
}

.args-code {
  background: var(--color-bg-tertiary, rgba(0,0,0,0.05));
  border-radius: 4px;
  padding: 6px 8px;
  font-family: 'Fira Code', 'Consolas', monospace;
  font-size: 11px;
  color: var(--color-text);
  max-height: 100px;
  overflow: auto;
  white-space: pre-wrap;
  margin: 0;
}

.approval-actions {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
}

.btn-deny {
  padding: 6px 16px;
  border-radius: 6px;
  border: 1px solid var(--color-border);
  background: transparent;
  color: var(--color-text);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.15s;
}

.btn-deny:hover {
  background: rgba(239, 68, 68, 0.1);
  border-color: #ef4444;
  color: #ef4444;
}

.btn-approve {
  padding: 6px 16px;
  border-radius: 6px;
  border: none;
  background: #22c55e;
  color: #fff;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.15s;
}

.btn-approve:hover {
  background: #16a34a;
}
</style>

