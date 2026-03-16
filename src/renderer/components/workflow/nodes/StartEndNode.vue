<script setup lang="ts">
import { Handle, Position } from '@vue-flow/core'

defineProps<{
  id: string
  data: { label: string; nodeType: 'start' | 'end' }
}>()
</script>

<template>
  <div :class="['start-end-node', data.nodeType]">
    <Handle v-if="data.nodeType === 'end'" type="target" :position="Position.Top" />
    <span class="label">{{ data.label }}</span>
    <Handle v-if="data.nodeType === 'start'" type="source" :position="Position.Bottom" />
  </div>
</template>

<style scoped>
.start-end-node {
  width: 80px;
  height: 80px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  font-weight: 700;
  color: #fff;
  box-shadow: 0 2px 8px rgba(0,0,0,0.15);
  border: 2px solid transparent;
}
.start-end-node.start { background: #22c55e; border-color: #16a34a; }
.start-end-node.end { background: #ef4444; border-color: #dc2626; }
.label { user-select: none; }
</style>
