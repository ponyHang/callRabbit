<script setup lang="ts">
import { Handle, Position } from '@vue-flow/core'

defineProps<{
  id: string
  data: { label: string; config: { condition?: string } }
  selected?: boolean
}>()
</script>

<template>
  <div :class="['condition-wrapper', selected ? 'selected' : '']">
    <!-- Input handle at top -->
    <Handle type="target" :position="Position.Top" style="left: 50%" />
    <div class="diamond">
      <div class="diamond-content">
        <div class="node-label">{{ data.label }}</div>
        <div v-if="data.config.condition" class="node-cond">{{ data.config.condition.slice(0, 20) }}</div>
      </div>
    </div>
    <!-- Two output handles: true (left-bottom) and false (right-bottom) -->
    <Handle id="true" type="source" :position="Position.Bottom" style="left: 30%" />
    <Handle id="false" type="source" :position="Position.Bottom" style="left: 70%" />
    <div class="handle-labels">
      <span class="handle-label-true">是</span>
      <span class="handle-label-false">否</span>
    </div>
  </div>
</template>

<style scoped>
.condition-wrapper {
  position: relative;
  width: 140px;
  height: 100px;
  display: flex;
  flex-direction: column;
  align-items: center;
  cursor: pointer;
}
.condition-wrapper.selected .diamond { box-shadow: 0 0 0 3px rgba(234,179,8,0.4); }
.diamond {
  width: 110px;
  height: 80px;
  background: #fefce8;
  border: 2px solid #eab308;
  transform: rotate(45deg);
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 6px;
  box-shadow: 0 2px 8px rgba(234,179,8,0.15);
  margin-top: 4px;
}
.diamond-content {
  transform: rotate(-45deg);
  text-align: center;
  padding: 4px;
}
.node-label { font-size: 11px; font-weight: 700; color: #92400e; }
.node-cond { font-size: 9px; color: #b45309; margin-top: 2px; }
.handle-labels {
  display: flex;
  justify-content: space-between;
  width: 120px;
  margin-top: 4px;
}
.handle-label-true, .handle-label-false {
  font-size: 9px;
  font-weight: 600;
  padding: 1px 4px;
  border-radius: 4px;
}
.handle-label-true { color: #16a34a; background: rgba(34,197,94,0.1); }
.handle-label-false { color: #dc2626; background: rgba(239,68,68,0.1); }
</style>
