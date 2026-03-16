<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'

type SelectValue = string | number | null

interface SelectOption {
  value: Exclude<SelectValue, null>
  label: string
  disabled?: boolean
}

const props = withDefaults(defineProps<{
  modelValue: SelectValue
  options: SelectOption[]
  disabled?: boolean
  minWidth?: string
  width?: string
  placeholder?: string
}>(), {
  disabled: false,
  minWidth: '168px',
  width: '',
  placeholder: ''
})

const emit = defineEmits<{
  'update:modelValue': [value: SelectValue]
  change: [value: SelectValue]
}>()

const rootRef = ref<HTMLElement | null>(null)
const triggerRef = ref<HTMLButtonElement | null>(null)
const menuRef = ref<HTMLElement | null>(null)
const scrollRef = ref<HTMLElement | null>(null)
const isOpen = ref(false)
const hoveredIndex = ref(-1)
const menuStyle = ref<Record<string, string>>({})
const scrollThumbStyle = ref<Record<string, string>>({})
const showScrollThumb = ref(false)
const listboxId = `ui-native-select-${Math.random().toString(36).slice(2, 10)}`

const controlStyle = computed<Record<string, string>>(() => {
  const style: Record<string, string> = {
    '--ui-native-select-min-width': props.minWidth
  }

  if (props.width) {
    style['--ui-native-select-width'] = props.width
  }

  return style
})

const selectedOption = computed(() =>
  props.options.find(option => option.value === props.modelValue) ?? null
)

const displayLabel = computed(() =>
  selectedOption.value?.label || props.placeholder || props.options[0]?.label || ''
)

const selectedIndex = computed(() =>
  props.options.findIndex(option => option.value === props.modelValue && !option.disabled)
)

const activeIndex = computed(() => {
  if (hoveredIndex.value >= 0) return hoveredIndex.value
  if (selectedIndex.value >= 0) return selectedIndex.value
  return props.options.findIndex(option => !option.disabled)
})

function emitValue(value: SelectValue) {
  emit('update:modelValue', value)
  emit('change', value)
}

function syncMenuPosition() {
  if (!isOpen.value || !triggerRef.value) return

  const rect = triggerRef.value.getBoundingClientRect()
  const viewportWidth = window.innerWidth
  const viewportHeight = window.innerHeight
  const margin = 12
  const gutter = 8
  const menuWidth = Math.min(Math.max(rect.width, 176), viewportWidth - margin * 2)
  const estimatedHeight = Math.min(360, Math.max(72, props.options.length * 46 + 22))
  const spaceBelow = viewportHeight - rect.bottom - margin - gutter
  const spaceAbove = rect.top - margin - gutter
  const openUpward = spaceBelow < 180 && spaceAbove > spaceBelow
  const maxHeight = Math.max(140, openUpward ? spaceAbove : spaceBelow)
  const actualHeight = Math.min(estimatedHeight, maxHeight)
  const left = Math.min(viewportWidth - margin - menuWidth, Math.max(margin, rect.left))
  const top = openUpward
    ? Math.max(margin, rect.top - actualHeight - gutter)
    : Math.min(viewportHeight - margin - actualHeight, rect.bottom + gutter)

  menuStyle.value = {
    left: `${left}px`,
    top: `${top}px`,
    width: `${menuWidth}px`,
    maxHeight: `${actualHeight}px`,
    transformOrigin: openUpward ? 'bottom center' : 'top center'
  }
}

function focusTrigger() {
  nextTick(() => triggerRef.value?.focus())
}

function syncScrollThumb() {
  const scroller = scrollRef.value
  if (!isOpen.value || !scroller) {
    showScrollThumb.value = false
    return
  }

  const overflow = scroller.scrollHeight - scroller.clientHeight
  if (overflow <= 1) {
    showScrollThumb.value = false
    return
  }

  const trackInset = 12
  const trackHeight = Math.max(0, scroller.clientHeight - trackInset * 2)
  const thumbHeight = Math.max(40, (scroller.clientHeight / scroller.scrollHeight) * trackHeight)
  const thumbTravel = Math.max(0, trackHeight - thumbHeight)
  const thumbTop = trackInset + (scroller.scrollTop / overflow) * thumbTravel

  scrollThumbStyle.value = {
    height: `${thumbHeight}px`,
    transform: `translateY(${thumbTop}px)`
  }
  showScrollThumb.value = true
}

function scrollActiveOptionIntoView() {
  if (!isOpen.value || !menuRef.value || activeIndex.value < 0) return
  const activeEl = menuRef.value.querySelector<HTMLElement>(`[data-option-index="${activeIndex.value}"]`)
  activeEl?.scrollIntoView({ block: 'nearest' })
}

function openMenu() {
  if (props.disabled || props.options.length === 0) return
  isOpen.value = true
  hoveredIndex.value = activeIndex.value
  nextTick(() => {
    syncMenuPosition()
    scrollActiveOptionIntoView()
    syncScrollThumb()
  })
}

function closeMenu(restoreFocus = false) {
  isOpen.value = false
  hoveredIndex.value = -1
  showScrollThumb.value = false
  if (restoreFocus) {
    focusTrigger()
  }
}

function toggleMenu() {
  if (props.disabled || props.options.length === 0) return
  if (isOpen.value) {
    closeMenu(true)
    return
  }
  openMenu()
}

function selectOption(option: SelectOption) {
  if (option.disabled) return
  emitValue(option.value as SelectValue)
  closeMenu(true)
}

function moveActive(step: number) {
  if (props.options.length === 0) return

  let index = activeIndex.value
  if (index < 0) {
    index = step > 0 ? -1 : props.options.length
  }

  for (let count = 0; count < props.options.length; count += 1) {
    index = (index + step + props.options.length) % props.options.length
    if (!props.options[index]?.disabled) {
      hoveredIndex.value = index
      nextTick(scrollActiveOptionIntoView)
      return
    }
  }
}

function moveToEdge(direction: 'start' | 'end') {
  const indexes = direction === 'start'
    ? props.options.map((_, index) => index)
    : props.options.map((_, index) => index).reverse()

  const nextIndex = indexes.find(index => !props.options[index]?.disabled)
  if (typeof nextIndex === 'number') {
    hoveredIndex.value = nextIndex
    nextTick(scrollActiveOptionIntoView)
  }
}

function handleKeydown(event: KeyboardEvent) {
  if (props.disabled) return

  switch (event.key) {
    case 'Enter':
    case ' ':
      event.preventDefault()
      if (!isOpen.value) {
        openMenu()
        return
      }
      if (activeIndex.value >= 0) {
        selectOption(props.options[activeIndex.value])
      }
      return
    case 'ArrowDown':
      event.preventDefault()
      if (!isOpen.value) {
        openMenu()
      }
      moveActive(1)
      return
    case 'ArrowUp':
      event.preventDefault()
      if (!isOpen.value) {
        openMenu()
      }
      moveActive(-1)
      return
    case 'Home':
      if (!isOpen.value) return
      event.preventDefault()
      moveToEdge('start')
      return
    case 'End':
      if (!isOpen.value) return
      event.preventDefault()
      moveToEdge('end')
      return
    case 'Escape':
      if (!isOpen.value) return
      event.preventDefault()
      closeMenu(true)
      return
    case 'Tab':
      if (isOpen.value) {
        closeMenu(false)
      }
      return
    default:
      return
  }
}

function handlePointerDown(event: PointerEvent) {
  const target = event.target as Node | null
  if (!target) return
  if (rootRef.value?.contains(target)) return
  if (menuRef.value?.contains(target)) return
  closeMenu(false)
}

function handleWindowChange() {
  if (!isOpen.value) return
  syncMenuPosition()
  syncScrollThumb()
}

watch(() => props.disabled, (disabled) => {
  if (disabled && isOpen.value) {
    closeMenu(false)
  }
})

watch(() => props.modelValue, () => {
  if (!isOpen.value) return
  hoveredIndex.value = activeIndex.value
  nextTick(() => {
    scrollActiveOptionIntoView()
    syncScrollThumb()
  })
})

watch(() => props.options, () => {
  if (!isOpen.value) return
  nextTick(() => {
    syncMenuPosition()
    scrollActiveOptionIntoView()
    syncScrollThumb()
  })
}, { deep: true })

onMounted(() => {
  document.addEventListener('pointerdown', handlePointerDown)
  window.addEventListener('resize', handleWindowChange)
  window.addEventListener('scroll', handleWindowChange, true)
})

onUnmounted(() => {
  document.removeEventListener('pointerdown', handlePointerDown)
  window.removeEventListener('resize', handleWindowChange)
  window.removeEventListener('scroll', handleWindowChange, true)
})
</script>

<template>
  <div
    ref="rootRef"
    class="ui-native-select"
    :class="{ 'is-open': isOpen, 'is-disabled': disabled, 'has-value': !!selectedOption }"
    :style="controlStyle"
  >
    <button
      :id="`${listboxId}-trigger`"
      ref="triggerRef"
      type="button"
      class="ui-native-select__trigger"
      :disabled="disabled"
      :aria-controls="listboxId"
      :aria-expanded="isOpen"
      aria-haspopup="listbox"
      @click="toggleMenu"
      @keydown="handleKeydown"
    >
      <span class="ui-native-select__label" :class="{ 'is-placeholder': !selectedOption }">
        {{ displayLabel }}
      </span>
      <span class="ui-native-select__icon" aria-hidden="true">
        <svg viewBox="0 0 16 16" fill="none">
          <path d="M4 6.5L8 10L12 6.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </span>
    </button>

    <Teleport to="body">
      <transition name="ui-native-select-fade">
        <div
          v-if="isOpen"
          :id="listboxId"
          ref="menuRef"
          class="ui-native-select__menu"
          :style="menuStyle"
          role="listbox"
          :aria-labelledby="`${listboxId}-trigger`"
        >
          <div class="ui-native-select__menu-inner">
            <div
              ref="scrollRef"
              class="ui-native-select__menu-scroll"
              @scroll="syncScrollThumb"
            >
              <button
                v-for="(option, index) in options"
                :key="option.value"
                type="button"
                class="ui-native-select__option"
                :class="{
                  'is-selected': option.value === modelValue,
                  'is-hovered': index === activeIndex,
                  'is-disabled': option.disabled
                }"
                :disabled="option.disabled"
                :data-option-index="index"
                @click="selectOption(option)"
                @mouseenter="hoveredIndex = index"
                @keydown="handleKeydown"
              >
                <span class="ui-native-select__option-label">{{ option.label }}</span>
                <span v-if="option.value === modelValue" class="ui-native-select__check" aria-hidden="true">
                  <svg viewBox="0 0 16 16" fill="none">
                    <path d="M3.5 8.5L6.5 11.5L12.5 4.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
                  </svg>
                </span>
              </button>
            </div>
            <div
              v-if="showScrollThumb"
              class="ui-native-select__scrollbar"
              aria-hidden="true"
            >
              <span class="ui-native-select__scrollbar-thumb" :style="scrollThumbStyle" />
            </div>
          </div>
        </div>
      </transition>
    </Teleport>
  </div>
</template>

<style scoped>
.ui-native-select {
  display: inline-flex;
  align-items: center;
  flex: 0 0 min(100%, var(--ui-native-select-width, var(--ui-native-select-min-width)));
  width: min(100%, var(--ui-native-select-width, var(--ui-native-select-min-width)));
  min-width: min(100%, var(--ui-native-select-min-width));
  max-width: 100%;
  height: auto !important;
  padding: 0 !important;
  min-height: 0 !important;
  border: none !important;
  background: transparent !important;
  box-shadow: none !important;
  --ui-select-height: var(--control-height-lg, 48px);
  --ui-select-radius: 20px;
  --ui-select-padding-x: 18px;
  --ui-select-bg: linear-gradient(180deg, color-mix(in srgb, white 88%, var(--surface-card-strong, var(--color-bg-secondary)) 12%) 0%, color-mix(in srgb, white 82%, var(--surface-card-muted, var(--color-bg-secondary)) 18%) 100%);
  --ui-select-bg-hover: linear-gradient(180deg, color-mix(in srgb, white 90%, var(--surface-card-strong, var(--ui-select-bg)) 10%) 0%, color-mix(in srgb, var(--color-primary) 6%, white 94%) 100%);
  --ui-select-bg-active: linear-gradient(180deg, color-mix(in srgb, white 86%, var(--surface-card-strong, var(--ui-select-bg)) 14%) 0%, color-mix(in srgb, var(--color-primary) 9%, white 91%) 100%);
  --ui-select-border: var(--control-border, color-mix(in srgb, var(--color-border) 88%, transparent));
  --ui-select-border-hover: color-mix(in srgb, var(--color-primary) 16%, var(--ui-select-border));
  --ui-select-border-active: color-mix(in srgb, var(--color-primary) 24%, var(--ui-select-border));
  --ui-select-label-color: var(--color-text);
  --ui-select-placeholder-color: var(--color-text-muted);
  --ui-select-icon-color: color-mix(in srgb, var(--color-text-secondary) 78%, transparent);
  --ui-select-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.72), 0 8px 20px rgba(var(--color-shadow-rgb, 15, 23, 42), 0.05);
  --ui-select-shadow-hover: inset 0 1px 0 rgba(255, 255, 255, 0.9), 0 16px 34px rgba(var(--color-shadow-rgb, 15, 23, 42), 0.08);
  --ui-select-ring: 0 0 0 4px color-mix(in srgb, var(--color-primary) 12%, transparent);
  --ui-select-menu-bg: linear-gradient(180deg, color-mix(in srgb, white 92%, var(--surface-card-strong, var(--ui-select-bg)) 8%) 0%, color-mix(in srgb, white 84%, var(--surface-card-muted, var(--ui-select-bg)) 16%) 100%);
  --ui-select-menu-border: color-mix(in srgb, var(--ui-select-border) 94%, transparent);
  --ui-select-menu-shadow: 0 24px 56px rgba(var(--color-shadow-rgb, 15, 23, 42), 0.12), 0 8px 24px rgba(var(--color-shadow-rgb, 15, 23, 42), 0.06);
  --ui-select-option-color: var(--color-text);
  --ui-select-option-hover-bg: linear-gradient(180deg, color-mix(in srgb, white 86%, var(--color-primary) 14%) 0%, color-mix(in srgb, white 90%, var(--surface-card, var(--color-bg-secondary)) 10%) 100%);
  --ui-select-option-active-bg: linear-gradient(180deg, color-mix(in srgb, white 82%, var(--color-primary) 18%) 0%, color-mix(in srgb, white 88%, var(--color-primary) 12%) 100%);
  --ui-select-option-active-color: var(--color-text);
}

.ui-native-select__trigger {
  position: relative;
  display: inline-flex;
  align-items: center;
  width: 100%;
  min-height: var(--ui-select-height);
  padding: 0 calc(var(--ui-select-padding-x) + 30px) 0 var(--ui-select-padding-x);
  border: 1px solid var(--ui-select-border);
  border-radius: var(--ui-select-radius);
  background: var(--ui-select-bg);
  box-shadow: var(--ui-select-shadow);
  color: var(--ui-select-label-color);
  cursor: pointer;
  outline: none;
  backdrop-filter: blur(18px) saturate(145%);
  -webkit-backdrop-filter: blur(18px) saturate(145%);
  transition:
    border-color var(--transition-smooth),
    background var(--transition-smooth),
    box-shadow var(--transition-smooth),
    transform var(--transition-smooth),
    color var(--transition-smooth);
}

.ui-native-select__trigger:hover:not(:disabled) {
  background: var(--ui-select-bg-hover);
  border-color: var(--ui-select-border-hover);
  box-shadow: var(--ui-select-shadow-hover);
  transform: translateY(-1px);
}

.ui-native-select.is-open .ui-native-select__trigger,
.ui-native-select__trigger:focus-visible {
  background: var(--ui-select-bg-active);
  border-color: var(--ui-select-border-active);
  box-shadow: var(--ui-select-ring), var(--ui-select-shadow-hover);
  transform: translateY(-1px);
}

.ui-native-select__trigger:disabled {
  cursor: not-allowed;
  opacity: 0.62;
  box-shadow: none;
}

.ui-native-select__label {
  display: block;
  width: 100%;
  overflow: hidden;
  text-align: left;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
  font-weight: 650;
  letter-spacing: -0.01em;
  color: var(--ui-select-label-color);
}

.ui-native-select__label.is-placeholder {
  color: var(--ui-select-placeholder-color);
}

.ui-native-select__icon {
  position: absolute;
  top: 50%;
  right: 16px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  color: var(--ui-select-icon-color);
  transform: translateY(-50%);
  transition: transform var(--transition-smooth), color var(--transition-smooth);
}

.ui-native-select.is-open .ui-native-select__icon {
  color: var(--ui-select-label-color);
  transform: translateY(-50%) rotate(180deg);
}

.ui-native-select__icon svg,
.ui-native-select__check svg {
  width: 16px;
  height: 16px;
}

.ui-native-select__menu {
  position: fixed;
  z-index: 3000;
}

.ui-native-select__menu-inner {
  overflow: hidden;
  border: 1px solid var(--ui-select-menu-border);
  border-radius: calc(var(--ui-select-radius) + 6px);
  background: var(--ui-select-menu-bg);
  box-shadow: var(--ui-select-menu-shadow);
  backdrop-filter: blur(22px) saturate(150%);
  -webkit-backdrop-filter: blur(22px) saturate(150%);
}

.ui-native-select__menu-inner::before {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: radial-gradient(circle at top right, color-mix(in srgb, var(--color-primary) 14%, transparent) 0%, transparent 48%);
}

.ui-native-select__menu-inner {
  position: relative;
  max-height: inherit;
}

.ui-native-select__menu-inner::after {
  content: '';
  position: absolute;
  inset: 1px;
  border-radius: calc(var(--ui-select-radius) + 5px);
  border: 1px solid color-mix(in srgb, white 46%, transparent);
  pointer-events: none;
  opacity: 0.55;
}

.ui-native-select__menu-scroll {
  position: relative;
  z-index: 1;
  max-height: inherit;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 18px 10px 10px;
  overscroll-behavior: contain;
  overflow-y: auto;
  scrollbar-width: none;
  -ms-overflow-style: none;
}

.ui-native-select__menu-scroll::-webkit-scrollbar {
  display: none;
  width: 0;
  height: 0;
}

.ui-native-select__scrollbar {
  position: absolute;
  top: 12px;
  right: 8px;
  bottom: 12px;
  width: 8px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--surface-card-muted, transparent) 30%, transparent);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, white 22%, transparent);
  pointer-events: none;
  z-index: 2;
}

.ui-native-select__scrollbar-thumb {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  min-height: 40px;
  border-radius: 999px;
  background: linear-gradient(180deg, color-mix(in srgb, white 24%, var(--color-primary) 76%) 0%, color-mix(in srgb, var(--color-primary) 62%, var(--color-text-secondary)) 100%);
  box-shadow: 0 6px 16px rgba(var(--color-shadow-rgb, 15, 23, 42), 0.14);
}

.ui-native-select__option {
  position: relative;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  width: 100%;
  min-height: 46px;
  padding: 0 16px;
  border: 1px solid transparent;
  border-radius: 16px;
  background: transparent;
  color: var(--ui-select-option-color);
  cursor: pointer;
  text-align: left;
  transition: background var(--transition-smooth), border-color var(--transition-smooth), color var(--transition-smooth), transform var(--transition-smooth), box-shadow var(--transition-smooth);
}

.ui-native-select__option:hover:not(:disabled),
.ui-native-select__option.is-hovered:not(:disabled) {
  background: var(--ui-select-option-hover-bg);
  border-color: color-mix(in srgb, var(--color-primary) 14%, transparent);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.48);
}

.ui-native-select__option.is-selected {
  background: var(--ui-select-option-active-bg);
  border-color: color-mix(in srgb, var(--color-primary) 18%, var(--ui-select-menu-border));
  color: var(--ui-select-option-active-color);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.72), 0 12px 24px rgba(var(--color-shadow-rgb, 15, 23, 42), 0.08);
}

.ui-native-select__option.is-selected::after {
  content: '';
  position: absolute;
  top: 50%;
  right: -20px;
  width: 110px;
  height: 110px;
  transform: translateY(-50%);
  border-radius: 999px;
  background: radial-gradient(circle, color-mix(in srgb, var(--color-primary) 18%, transparent) 0%, transparent 72%);
  pointer-events: none;
}

.ui-native-select__option > * {
  position: relative;
  z-index: 1;
}

.ui-native-select__option:disabled,
.ui-native-select__option.is-disabled {
  cursor: not-allowed;
  opacity: 0.46;
}

.ui-native-select__option-label {
  min-width: 0;
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 14px;
  font-weight: 650;
}

.ui-native-select__check {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  color: color-mix(in srgb, var(--color-primary) 86%, var(--ui-select-option-active-color));
  flex-shrink: 0;
}

.ui-native-select-fade-enter-active,
.ui-native-select-fade-leave-active {
  transition: opacity 0.16s ease, transform 0.16s ease;
}

.ui-native-select-fade-enter-from,
.ui-native-select-fade-leave-to {
  opacity: 0;
  transform: translateY(-4px) scale(0.98);
}

[data-theme='dark'] .ui-native-select {
  --ui-select-bg: linear-gradient(180deg, color-mix(in srgb, var(--surface-card-strong, var(--color-bg-secondary)) 94%, rgba(255, 255, 255, 0.07) 6%) 0%, color-mix(in srgb, var(--surface-card-muted, var(--color-bg-secondary)) 98%, rgba(0, 0, 0, 0.08) 2%) 100%);
  --ui-select-bg-hover: linear-gradient(180deg, color-mix(in srgb, var(--surface-card-strong, var(--ui-select-bg)) 92%, rgba(255, 255, 255, 0.08) 8%) 0%, color-mix(in srgb, var(--color-primary) 10%, var(--surface-card-muted, var(--ui-select-bg))) 100%);
  --ui-select-bg-active: linear-gradient(180deg, color-mix(in srgb, var(--surface-card-strong, var(--ui-select-bg)) 90%, rgba(255, 255, 255, 0.08) 10%) 0%, color-mix(in srgb, var(--color-primary) 14%, var(--surface-card-muted, var(--ui-select-bg))) 100%);
  --ui-select-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.1), 0 10px 24px rgba(0, 0, 0, 0.22);
  --ui-select-shadow-hover: inset 0 1px 0 rgba(255, 255, 255, 0.14), 0 18px 34px rgba(0, 0, 0, 0.3);
  --ui-select-menu-bg: linear-gradient(180deg, color-mix(in srgb, var(--surface-card-strong, var(--ui-select-bg)) 94%, rgba(255, 255, 255, 0.04) 6%) 0%, color-mix(in srgb, var(--surface-card-muted, var(--ui-select-bg)) 98%, rgba(0, 0, 0, 0.1) 2%) 100%);
  --ui-select-menu-shadow: 0 26px 52px rgba(0, 0, 0, 0.42);
  --ui-select-option-hover-bg: linear-gradient(180deg, color-mix(in srgb, var(--color-primary) 14%, var(--surface-card-strong, var(--color-bg-secondary))) 0%, color-mix(in srgb, var(--color-primary) 10%, var(--surface-card-muted, var(--color-bg-secondary))) 100%);
  --ui-select-option-active-bg: linear-gradient(180deg, color-mix(in srgb, var(--color-primary) 20%, var(--surface-card-strong, var(--color-bg-secondary))) 0%, color-mix(in srgb, var(--color-primary) 14%, var(--surface-card-muted, var(--color-bg-secondary))) 100%);
}
</style>
