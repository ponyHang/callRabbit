<script setup lang="ts">
import { Handle, Position } from '@vue-flow/core'

defineProps<{
  id: string
  data: { label: string; config: { integrationId?: string; eventType?: string } }
  selected?: boolean
}>()
</script>

<template>
  <div :class="['webhook-node', selected ? 'selected' : '']">
    <Handle type="target" :position="Position.Top" />
    <div class="node-icon">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
        <path d="M18 16.98h-5.99c-1.1 0-1.95.94-2.48 1.9A4 4 0 0 1 2 17c.01-.7.2-1.4.57-2"/>
        <path d="m6 17 3.13-5.78c.53-.97.1-2.18-.5-3.1a4 4 0 1 1 6.89-4.06"/>
        <path d="m12 6 3.13 5.73C15.66 12.7 16.9 13 18 13a4 4 0 0 1 0 8"/>
      </svg>
    </div>
    <div class="node-label">{{ data.label }}</div>
    <div v-if="data.config.eventType" class="node-sub">{{ data.config.eventType }}</div>
    <Handle type="source" :position="Position.Bottom" />
  </div>
</template>

<style scoped>
.webhook-node {
  width: 160px;
  background: #f0f9ff;
  border: 2px solid #0ea5e9;
  border-radius: 10px;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  box-shadow: 0 2px 8px rgba(14,165,233,0.12);
  cursor: pointer;
}
.webhook-node.selected { box-shadow: 0 0 0 3px rgba(14,165,233,0.4); }
.node-icon { color: #0ea5e9; }
.node-label { font-size: 12px; font-weight: 600; color: var(--color-text, #111); text-align: center; }
.node-sub { font-size: 10px; color: var(--color-text-muted, #9ca3af); text-align: center; }
</style>
