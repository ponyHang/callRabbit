<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { THEME_PRESETS, type ThemePreset } from '../../../shared/constants/themes'

defineProps<{
  currentPreset: string
}>()

const emit = defineEmits<{
  (e: 'select', presetId: string): void
}>()

const presets = computed(() => THEME_PRESETS)
const currentMode = ref<'light' | 'dark'>('light')

let themeObserver: MutationObserver | null = null

function syncCurrentMode() {
  currentMode.value = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'
}

/**
 * Get a preview color from a preset.
 * Follows the current resolved appearance mode so the gallery
 * stays consistent with the active light/dark presentation.
 */
function getPreviewColor(preset: ThemePreset, cssVar: string): string {
  return preset.colors[currentMode.value][cssVar] ?? preset.colors.light[cssVar] ?? preset.colors.dark[cssVar] ?? '#888'
}

function selectPreset(presetId: string) {
  emit('select', presetId)
}

onMounted(() => {
  syncCurrentMode()
  themeObserver = new MutationObserver(syncCurrentMode)
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme']
  })
})

onUnmounted(() => {
  themeObserver?.disconnect()
  themeObserver = null
})
</script>

<template>
  <div class="theme-gallery">
    <div
      v-for="preset in presets"
      :key="preset.id"
      class="theme-card"
      :class="{ active: currentPreset === preset.id }"
      @click="selectPreset(preset.id)"
    >
      <div class="theme-colors">
        <span
          class="color-swatch"
          :style="{ background: getPreviewColor(preset, '--color-primary') }"
        />
        <span
          class="color-swatch"
          :style="{ background: getPreviewColor(preset, '--color-bg') }"
        />
        <span
          class="color-swatch"
          :style="{ background: getPreviewColor(preset, '--color-bg-secondary') }"
        />
        <span
          class="color-swatch"
          :style="{ background: getPreviewColor(preset, '--color-text') }"
        />
      </div>
      <div class="theme-info">
        <div class="theme-name">{{ preset.name }}</div>
        <div class="theme-desc">{{ preset.description }}</div>
      </div>
      <div v-if="currentPreset === preset.id" class="theme-check">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="20 6 9 17 4 12" />
        </svg>
      </div>
    </div>
  </div>
</template>

<style scoped>
.theme-gallery {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 10px;
}

.theme-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  background: var(--color-bg);
  border: 2px solid var(--color-border);
  border-radius: var(--radius);
  cursor: pointer;
  transition:
    border-color 0.25s ease,
    box-shadow 0.25s ease,
    transform 0.2s ease;
}

.theme-card:hover {
  border-color: var(--color-text-muted);
  transform: translateY(-1px);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
}

.theme-card.active {
  border-color: var(--color-primary);
  box-shadow: 0 0 0 1px var(--color-primary), 0 2px 12px color-mix(in srgb, var(--color-primary) 15%, transparent);
}

.theme-colors {
  display: flex;
  gap: 6px;
}

.color-swatch {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  border: 2px solid var(--color-border);
  flex-shrink: 0;
  transition: transform 0.2s ease;
}

.theme-card:hover .color-swatch {
  transform: scale(1.08);
}

.theme-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.theme-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--color-text);
  line-height: 1.3;
}

.theme-desc {
  font-size: 11px;
  color: var(--color-text-muted);
  line-height: 1.3;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.theme-check {
  position: absolute;
  top: 10px;
  right: 10px;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: var(--color-primary);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  animation: check-pop 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
}

@keyframes check-pop {
  0% {
    transform: scale(0);
    opacity: 0;
  }
  100% {
    transform: scale(1);
    opacity: 1;
  }
}

/* Responsive: single column on small widths */
@media (max-width: 520px) {
  .theme-gallery {
    grid-template-columns: 1fr;
  }
}
</style>
