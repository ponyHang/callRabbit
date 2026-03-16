<script setup lang="ts">
import { computed, ref, watch } from 'vue'

const props = withDefaults(
  defineProps<{
    title: string
    description?: string
    badge?: string
    modelValue?: boolean
    defaultExpanded?: boolean
  }>(),
  {
    description: '',
    badge: '',
    modelValue: undefined,
    defaultExpanded: true
  }
)

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void
}>()

const localExpanded = ref(props.defaultExpanded)

watch(
  () => props.modelValue,
  (value) => {
    if (typeof value === 'boolean') {
      localExpanded.value = value
    }
  },
  { immediate: true }
)

const isExpanded = computed(() =>
  typeof props.modelValue === 'boolean' ? props.modelValue : localExpanded.value
)

function toggleExpanded(): void {
  const next = !isExpanded.value
  localExpanded.value = next
  emit('update:modelValue', next)
}
</script>

<template>
  <section class="ui-disclosure-panel" :class="{ 'is-expanded': isExpanded }">
    <div class="ui-disclosure-head">
      <div class="ui-disclosure-copy">
        <div class="ui-disclosure-title-row">
          <span class="ui-disclosure-title">{{ title }}</span>
          <span v-if="badge" class="ui-disclosure-badge">{{ badge }}</span>
        </div>
        <p v-if="description" class="ui-disclosure-desc">{{ description }}</p>
      </div>

      <button
        type="button"
        class="ui-disclosure-toggle"
        :aria-expanded="isExpanded"
        @click="toggleExpanded"
      >
        {{ isExpanded ? '收起' : '展开' }}
      </button>
    </div>

    <Transition name="ui-disclosure-fold">
      <div v-if="isExpanded" class="ui-disclosure-body">
        <slot />
      </div>
    </Transition>
  </section>
</template>

<style scoped>
.ui-disclosure-panel {
  border-radius: 22px;
  border: 1px solid rgba(220, 228, 240, 0.72);
  background: rgba(255, 255, 255, 0.76);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.82),
    0 10px 24px rgba(110, 132, 164, 0.08);
}

.ui-disclosure-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 18px;
}

.ui-disclosure-copy {
  min-width: 0;
}

.ui-disclosure-title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.ui-disclosure-title {
  color: var(--color-text);
  font-size: 15px;
  font-weight: 800;
}

.ui-disclosure-badge {
  display: inline-flex;
  align-items: center;
  min-height: 28px;
  padding: 0 10px;
  border-radius: 999px;
  background: rgba(239, 244, 255, 0.96);
  color: #667896;
  font-size: 12px;
  font-weight: 700;
}

.ui-disclosure-desc {
  margin: 6px 0 0;
  color: var(--color-text-secondary);
  font-size: 13px;
  line-height: 1.66;
}

.ui-disclosure-toggle {
  flex-shrink: 0;
  min-height: 34px;
  padding: 0 14px;
  border: 1px solid rgba(216, 224, 236, 0.84);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.88);
  color: var(--color-text-secondary);
  font-size: 12px;
  font-weight: 700;
  transition:
    transform 0.18s ease,
    border-color 0.18s ease,
    box-shadow 0.18s ease;
}

.ui-disclosure-toggle:hover {
  transform: translateY(-1px);
  border-color: rgba(161, 179, 212, 0.86);
  box-shadow: 0 8px 18px rgba(110, 132, 164, 0.1);
}

.ui-disclosure-body {
  padding: 0 18px 18px;
}

.ui-disclosure-fold-enter-active,
.ui-disclosure-fold-leave-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
}

.ui-disclosure-fold-enter-from,
.ui-disclosure-fold-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}

@media (max-width: 640px) {
  .ui-disclosure-head {
    flex-direction: column;
    padding: 14px;
  }

  .ui-disclosure-body {
    padding: 0 14px 14px;
  }
}
</style>
