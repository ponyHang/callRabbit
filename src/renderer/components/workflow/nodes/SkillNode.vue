<script setup lang="ts">
import { Handle, Position } from '@vue-flow/core'

defineProps<{
  id: string
  data: { label: string; config: { skillName?: string } }
  selected?: boolean
}>()
</script>

<template>
  <div :class="['skill-node', selected ? 'selected' : '']">
    <Handle type="target" :position="Position.Top" />
    <div class="node-icon">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round">
        <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>
      </svg>
    </div>
    <div class="node-label">{{ data.label }}</div>
    <div v-if="data.config.skillName" class="node-sub">{{ data.config.skillName }}</div>
    <Handle type="source" :position="Position.Bottom" />
  </div>
</template>

<style scoped>
.skill-node {
  width: 160px;
  background: #f5f3ff;
  border: 2px solid #8b5cf6;
  border-radius: 10px;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  box-shadow: 0 2px 8px rgba(139,92,246,0.12);
  cursor: pointer;
}
.skill-node.selected { box-shadow: 0 0 0 3px rgba(139,92,246,0.4); }
.node-icon { color: #8b5cf6; }
.node-label { font-size: 12px; font-weight: 600; color: var(--color-text, #111); text-align: center; }
.node-sub { font-size: 10px; color: var(--color-text-muted, #9ca3af); text-align: center; }
</style>
