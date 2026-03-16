<script setup lang="ts">
import { ElSwitch } from 'element-plus'

withDefaults(defineProps<{
  modelValue: boolean
  disabled?: boolean
}>(), {
  disabled: false
})

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void
  (e: 'change', value: boolean): void
}>()

function handleChange(value: string | number | boolean) {
  const nextValue = Boolean(value)
  emit('update:modelValue', nextValue)
  emit('change', nextValue)
}
</script>

<template>
  <ElSwitch
    class="ui-switch"
    :model-value="modelValue"
    :disabled="disabled"
    @update:model-value="handleChange"
  />
</template>

<style scoped>
.ui-switch {
  --ui-switch-width: 48px;
  --ui-switch-height: 30px;
  --ui-switch-thumb-size: 24px;
  --ui-switch-radius: 999px;
  --ui-switch-border: var(--control-border, var(--color-border));
  --ui-switch-on-border: color-mix(in srgb, var(--color-primary) 42%, transparent);
  --ui-switch-core-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.32), 0 8px 16px rgba(var(--color-shadow-rgb), 0.08);
  --ui-switch-thumb-shadow: 0 4px 10px rgba(var(--color-shadow-rgb), 0.18);
  --el-switch-on-color: var(--ui-switch-on-color, color-mix(in srgb, var(--color-primary) 88%, #0f7aff 12%));
  --el-switch-off-color: var(--ui-switch-off-color, color-mix(in srgb, var(--surface-card) 96%, var(--color-border) 4%));
}

.ui-switch :deep(.el-switch__core) {
  min-width: var(--ui-switch-width);
  width: var(--ui-switch-width);
  height: var(--ui-switch-height);
  border-radius: var(--ui-switch-radius);
  border: 1px solid var(--ui-switch-border);
  box-shadow: var(--ui-switch-core-shadow);
  transition: background-color var(--transition-smooth), border-color var(--transition-smooth), box-shadow var(--transition-smooth);
}

.ui-switch :deep(.el-switch__action) {
  width: var(--ui-switch-thumb-size);
  height: var(--ui-switch-thumb-size);
  box-shadow: var(--ui-switch-thumb-shadow);
}

.ui-switch :deep(.el-switch:hover:not(.is-disabled) .el-switch__core) {
  border-color: color-mix(in srgb, var(--color-primary) 16%, var(--ui-switch-border));
}

.ui-switch :deep(.el-switch.is-checked .el-switch__core) {
  border-color: var(--ui-switch-on-border);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.24), 0 10px 20px rgba(var(--color-shadow-rgb), 0.12);
}

.ui-switch :deep(.el-switch.is-disabled) {
  opacity: 0.55;
}
</style>
