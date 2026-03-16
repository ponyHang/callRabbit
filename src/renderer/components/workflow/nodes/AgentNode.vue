<script setup lang="ts">
import { Handle, Position } from '@vue-flow/core'

defineProps<{
  id: string
  data: { label: string; config: { agentId?: string; agentName?: string } }
  selected?: boolean
}>()
</script>

<template>
  <div :class="['agent-node', selected ? 'selected' : '']">
    <Handle type="target" :position="Position.Top" />
    <div class="node-icon">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round">
        <rect x="3" y="11" width="18" height="10" rx="2"/>
        <path d="M12 2a4 4 0 0 1 4 4v5H8V6a4 4 0 0 1 4-4z"/>
        <circle cx="9" cy="16" r="1" fill="currentColor"/>
        <circle cx="15" cy="16" r="1" fill="currentColor"/>
      </svg>
    </div>
    <div class="node-label">{{ data.label }}</div>
    <div v-if="data.config.agentName" class="node-sub">{{ data.config.agentName }}</div>
    <Handle type="source" :position="Position.Bottom" />
  </div>
</template>

<style scoped>
.agent-node {
  width: 160px;
  background: var(--color-primary-light, #eff6ff);
  border: 2px solid var(--color-primary, #3b82f6);
  border-radius: 10px;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  box-shadow: 0 2px 8px rgba(59,130,246,0.12);
  cursor: pointer;
}
.agent-node.selected { box-shadow: 0 0 0 3px rgba(59,130,246,0.4); }
.node-icon { color: var(--color-primary, #3b82f6); }
.node-label { font-size: 12px; font-weight: 600; color: var(--color-text, #111); text-align: center; }
.node-sub { font-size: 10px; color: var(--color-text-muted, #9ca3af); text-align: center; }
</style>
