<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import type { ClockDisplayStyle, ClockHourFormat } from '../../../shared/types'

interface FlipSegmentState {
  previous: string
  current: string
  flipping: boolean
  animationToken: number
}

const props = withDefaults(defineProps<{
  styleVariant?: ClockDisplayStyle
  hourFormat?: ClockHourFormat
  showSeconds?: boolean
  showDate?: boolean
  showWeekday?: boolean
  locale?: string
  compact?: boolean
}>(), {
  styleVariant: 'digital',
  hourFormat: 'system',
  showSeconds: true,
  showDate: true,
  showWeekday: true,
  locale: 'zh-CN',
  compact: false
})

const now = ref(new Date())
const flipStates = ref<FlipSegmentState[]>([])
const flipTimers: Array<ReturnType<typeof setTimeout> | null> = []
let timer: ReturnType<typeof setInterval> | null = null

function tick() {
  now.value = new Date()
}

function clearFlipTimer(index?: number) {
  if (typeof index === 'number') {
    if (flipTimers[index]) {
      clearTimeout(flipTimers[index]!)
      flipTimers[index] = null
    }
    return
  }

  flipTimers.forEach((activeTimer, timerIndex) => {
    if (activeTimer) {
      clearTimeout(activeTimer)
      flipTimers[timerIndex] = null
    }
  })
}

function buildStaticState(value: string, animationToken = 0): FlipSegmentState {
  return {
    previous: value,
    current: value,
    flipping: false,
    animationToken
  }
}

function resetFlipStates(values: string[]) {
  clearFlipTimer()
  flipStates.value = values.map((value, index) => buildStaticState(value, flipStates.value[index]?.animationToken ?? 0))
}

const uses12Hour = computed(() => {
  if (props.hourFormat === '12h') return true
  if (props.hourFormat === '24h') return false

  const resolved = new Intl.DateTimeFormat(props.locale, { hour: 'numeric' }).resolvedOptions()
  if (typeof resolved.hour12 === 'boolean') return resolved.hour12
  return ['h11', 'h12'].includes(resolved.hourCycle ?? '')
})

const hourValue = computed(() => {
  const currentHours = now.value.getHours()
  if (!uses12Hour.value) return currentHours
  return currentHours % 12 || 12
})

const hourText = computed(() => String(hourValue.value).padStart(2, '0'))
const minuteText = computed(() => String(now.value.getMinutes()).padStart(2, '0'))
const secondText = computed(() => String(now.value.getSeconds()).padStart(2, '0'))

const segmentPairs = computed(() => {
  const base = [hourText.value, minuteText.value]
  if (props.showSeconds) {
    base.push(secondText.value)
  }
  return base
})

const flipDisplayStates = computed(() => {
  return segmentPairs.value.map((segment, index) => flipStates.value[index] ?? buildStaticState(segment))
})

const meridiem = computed(() => {
  if (!uses12Hour.value) return ''
  return now.value.getHours() < 12 ? 'AM' : 'PM'
})

const dateText = computed(() => {
  if (!props.showDate) return ''
  return new Intl.DateTimeFormat(props.locale, {
    year: props.compact ? undefined : 'numeric',
    month: 'short',
    day: 'numeric',
    weekday: props.showWeekday ? 'short' : undefined
  }).format(now.value)
})

const accessibleTitle = computed(() => {
  const timeLabel = segmentPairs.value.join(':')
  const parts = [timeLabel]
  if (meridiem.value) parts.push(meridiem.value)
  if (dateText.value) parts.push(dateText.value)
  return parts.join(' · ')
})

watch(
  segmentPairs,
  (nextSegments) => {
    if (flipStates.value.length !== nextSegments.length) {
      resetFlipStates(nextSegments)
      return
    }

    if (props.styleVariant !== 'flip') {
      flipStates.value = nextSegments.map((value, index) => buildStaticState(value, flipStates.value[index]?.animationToken ?? 0))
      return
    }

    const updatedStates = nextSegments.map((value, index) => {
      const existing = flipStates.value[index] ?? buildStaticState(value)
      if (existing.current === value) {
        return existing
      }

      clearFlipTimer(index)
      return {
        previous: existing.current,
        current: value,
        flipping: true,
        animationToken: existing.animationToken + 1
      }
    })

    flipStates.value = updatedStates

    updatedStates.forEach((state, index) => {
      if (!state.flipping) return

      flipTimers[index] = setTimeout(() => {
        const activeState = flipStates.value[index]
        if (!activeState) return

        flipStates.value[index] = {
          ...activeState,
          previous: activeState.current,
          flipping: false
        }
        flipTimers[index] = null
      }, 760)
    })
  },
  { immediate: true }
)

watch(
  () => props.styleVariant,
  () => {
    resetFlipStates(segmentPairs.value)
  }
)

onMounted(() => {
  tick()
  timer = setInterval(tick, 1000)
})

onUnmounted(() => {
  if (timer) {
    clearInterval(timer)
    timer = null
  }
  clearFlipTimer()
})
</script>

<template>
  <div
    class="clock-display"
    :class="[`variant-${styleVariant}`, { compact, 'has-date': showDate }]"
    :title="accessibleTitle"
    :aria-label="accessibleTitle"
  >
    <div class="clock-main">
      <template v-for="(segment, index) in segmentPairs" :key="`${styleVariant}-${index}`">
        <div class="clock-segment" :class="{ 'is-last': index === segmentPairs.length - 1 }">
          <template v-if="styleVariant === 'flip'">
            <div class="flip-card" :class="{ 'is-flipping': flipDisplayStates[index]?.flipping }">
              <span class="flip-half flip-half-static flip-half-top">
                <span class="flip-digit">{{ flipDisplayStates[index]?.current ?? segment }}</span>
              </span>
              <span class="flip-half flip-half-static flip-half-bottom">
                <span class="flip-digit">
                  {{ (flipDisplayStates[index]?.flipping ? flipDisplayStates[index]?.previous : flipDisplayStates[index]?.current) ?? segment }}
                </span>
              </span>

              <span
                v-if="flipDisplayStates[index]?.flipping"
                :key="`flip-top-${index}-${flipDisplayStates[index]?.animationToken ?? 0}`"
                class="flip-half flip-half-animated flip-half-top"
              >
                <span class="flip-digit">{{ flipDisplayStates[index]?.previous ?? segment }}</span>
              </span>
              <span
                v-if="flipDisplayStates[index]?.flipping"
                :key="`flip-bottom-${index}-${flipDisplayStates[index]?.animationToken ?? 0}`"
                class="flip-half flip-half-animated flip-half-bottom"
              >
                <span class="flip-digit">{{ flipDisplayStates[index]?.current ?? segment }}</span>
              </span>

              <span class="flip-hinge" />
              <span class="flip-shadow flip-shadow-top" />
              <span class="flip-shadow flip-shadow-bottom" />
            </div>
          </template>
          <template v-else>
            <span class="segment-text">{{ segment }}</span>
          </template>
        </div>
        <span v-if="index < segmentPairs.length - 1" class="clock-separator">:</span>
      </template>
      <span v-if="meridiem" class="clock-meridiem">{{ meridiem }}</span>
    </div>

    <div v-if="showDate" class="clock-subline">
      <span class="clock-date">{{ dateText }}</span>
    </div>
  </div>
</template>

<style scoped>
.clock-display {
  --clock-digit-size: 26px;
  --clock-separator-size: 24px;
  --clock-subline-size: 11px;
  --clock-main-gap: 6px;
  --clock-panel-padding: 10px 12px;

  display: inline-flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
  color: var(--color-text);
}

.clock-display.compact {
  --clock-digit-size: 18px;
  --clock-separator-size: 17px;
  --clock-subline-size: 10px;
  --clock-main-gap: 4px;
  --clock-panel-padding: 7px 10px;

  gap: 3px;
}

.clock-display.variant-flip {
  gap: 9px;
}

.clock-display.variant-flip .clock-subline {
  padding-left: 6px;
}

.clock-display.compact.variant-flip {
  gap: 6px;
}

.clock-main {
  display: inline-flex;
  align-items: center;
  gap: var(--clock-main-gap);
  min-width: 0;
}

.clock-segment,
.clock-separator,
.clock-meridiem,
.clock-date,
.segment-text,
.flip-digit {
  font-variant-numeric: tabular-nums;
  font-feature-settings: 'tnum' 1;
}

.clock-segment {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 2.35ch;
  flex-shrink: 0;
}

.segment-text,
.flip-digit {
  font-family: 'SFMono-Regular', 'Roboto Mono', Consolas, 'Liberation Mono', monospace;
  line-height: 1;
}

.clock-separator {
  font-family: 'SFMono-Regular', 'Roboto Mono', Consolas, 'Liberation Mono', monospace;
  font-size: var(--clock-separator-size);
  font-weight: 700;
  color: var(--color-text-muted);
  transform: translateY(-1px);
}

.clock-meridiem {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 28px;
  padding: 0 8px;
  margin-left: 2px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--color-primary) 18%, var(--border-soft));
  background: color-mix(in srgb, var(--color-primary) 10%, var(--surface-card));
  color: var(--color-primary);
  font-size: calc(var(--clock-subline-size) + 1px);
  font-weight: 700;
  letter-spacing: 0.08em;
}

.clock-display.compact .clock-meridiem {
  min-height: 22px;
  padding: 0 6px;
}

.clock-subline {
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 14px;
  padding-left: 2px;
}

.clock-date {
  color: var(--color-text-muted);
  font-size: var(--clock-subline-size);
  font-weight: 600;
  letter-spacing: 0.03em;
  white-space: nowrap;
}

.variant-digital .clock-main {
  padding: var(--clock-panel-padding);
  border-radius: 18px;
  border: 1px solid var(--border-float);
  background:
    linear-gradient(180deg, color-mix(in srgb, var(--surface-card-strong) 98%, rgba(255, 255, 255, 0.2) 2%) 0%, color-mix(in srgb, var(--surface-card-muted) 92%, transparent) 100%);
  box-shadow: var(--shadow-card-soft);
}

.variant-digital .segment-text {
  font-size: var(--clock-digit-size);
  font-weight: 700;
  letter-spacing: 0.06em;
}

.variant-minimal .segment-text {
  font-size: calc(var(--clock-digit-size) + 1px);
  font-weight: 600;
  letter-spacing: 0.04em;
}

.variant-minimal .clock-separator {
  color: color-mix(in srgb, var(--color-text) 28%, transparent);
}

.variant-card .clock-segment {
  padding: var(--clock-panel-padding);
  border-radius: 15px;
  border: 1px solid var(--border-float);
  background:
    linear-gradient(180deg, color-mix(in srgb, var(--surface-card-strong) 98%, rgba(255, 255, 255, 0.18) 2%) 0%, color-mix(in srgb, var(--surface-card-muted) 94%, transparent) 100%);
  box-shadow: var(--shadow-card-soft);
}

.variant-card .segment-text {
  font-size: var(--clock-digit-size);
  font-weight: 700;
  letter-spacing: 0.08em;
}

.variant-card .clock-subline {
  padding-left: 4px;
}

.variant-flip .clock-main {
  gap: calc(var(--clock-main-gap) + 3px);
  padding-inline: 2px;
}

.variant-flip .clock-segment {
  min-width: 2.85ch;
}

.flip-card {
  position: relative;
  width: 100%;
  min-width: 2.85ch;
  height: calc(var(--clock-digit-size) * 1.78);
  border-radius: 11px;
  perspective: 960px;
  transform-style: preserve-3d;
  box-shadow: var(--shadow-card-soft);
}

.clock-display.compact .flip-card {
  border-radius: 9px;
}

.flip-half {
  position: absolute;
  left: 0;
  width: 100%;
  height: 50%;
  overflow: hidden;
  backface-visibility: hidden;
  -webkit-backface-visibility: hidden;
}

.flip-half-top {
  top: 0;
  transform-origin: center bottom;
  border-radius: 10px 10px 3px 3px;
}

.flip-half-bottom {
  bottom: 0;
  transform-origin: center top;
  border-radius: 3px 3px 10px 10px;
}

.flip-half-static {
  z-index: 1;
  border: 1px solid var(--border-float);
}

.flip-half-static.flip-half-top {
  border-bottom-color: color-mix(in srgb, var(--border-strong) 88%, transparent);
  background: linear-gradient(180deg, color-mix(in srgb, var(--surface-card-strong) 99%, rgba(255, 255, 255, 0.16) 1%) 0%, color-mix(in srgb, var(--surface-card-muted) 88%, rgba(255, 255, 255, 0.03) 12%) 100%);
}

.flip-half-static.flip-half-bottom {
  border-top: none;
  background: linear-gradient(180deg, color-mix(in srgb, var(--surface-card-muted) 82%, rgba(0, 0, 0, 0.03) 18%) 0%, color-mix(in srgb, var(--surface-card) 95%, transparent) 100%);
}

.flip-half-animated {
  z-index: 4;
  border: 1px solid var(--border-float);
}

.flip-half-animated.flip-half-top {
  border-bottom-color: color-mix(in srgb, var(--border-strong) 88%, transparent);
  background: linear-gradient(180deg, color-mix(in srgb, var(--surface-card-strong) 99%, rgba(255, 255, 255, 0.22) 1%) 0%, color-mix(in srgb, var(--surface-card-muted) 90%, rgba(255, 255, 255, 0.06) 10%) 100%);
  animation: flipTop 0.36s cubic-bezier(0.45, 0.06, 0.48, 1) forwards;
}

.flip-half-animated.flip-half-bottom {
  border-top: none;
  background: linear-gradient(180deg, color-mix(in srgb, var(--surface-card-muted) 78%, rgba(0, 0, 0, 0.08) 22%) 0%, color-mix(in srgb, var(--surface-card) 98%, rgba(255, 255, 255, 0.04) 2%) 100%);
  transform: rotateX(90deg);
  animation: flipBottom 0.4s 0.34s cubic-bezier(0.23, 0.8, 0.32, 1) forwards;
}

.flip-digit {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 200%;
  font-size: var(--clock-digit-size);
  font-weight: 800;
  letter-spacing: 0.08em;
  text-shadow: 0 1px 0 rgba(255, 255, 255, 0.12);
}

.flip-half-top .flip-digit {
  transform: translateY(0);
}

.flip-half-bottom .flip-digit {
  transform: translateY(-50%);
}

.flip-hinge {
  position: absolute;
  left: 8%;
  right: 8%;
  top: 50%;
  z-index: 6;
  height: 1px;
  transform: translateY(-50%);
  background: color-mix(in srgb, var(--border-strong) 92%, transparent);
  box-shadow: 0 1px 0 rgba(255, 255, 255, 0.08);
}

.flip-shadow {
  position: absolute;
  left: 6%;
  right: 6%;
  z-index: 5;
  pointer-events: none;
}

.flip-shadow-top {
  top: calc(50% - 1px);
  height: 10px;
  background: linear-gradient(180deg, rgba(5, 10, 20, 0.2) 0%, rgba(5, 10, 20, 0) 100%);
}

.flip-shadow-bottom {
  top: calc(50% - 10px);
  height: 12px;
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.08) 0%, rgba(255, 255, 255, 0) 100%);
}

.variant-flip .clock-subline {
  padding-left: 4px;
}

@keyframes flipTop {
  0% {
    transform: rotateX(0deg);
    filter: brightness(1);
  }

  100% {
    transform: rotateX(-90deg);
    filter: brightness(0.72);
  }
}

@keyframes flipBottom {
  0% {
    transform: rotateX(90deg);
    filter: brightness(0.68);
  }

  100% {
    transform: rotateX(0deg);
    filter: brightness(1);
  }
}

:global([data-theme='dark']) .clock-meridiem {
  background: color-mix(in srgb, var(--color-primary) 14%, var(--surface-card-muted));
}

:global([data-theme='dark']) .variant-digital .clock-main,
:global([data-theme='dark']) .variant-card .clock-segment {
  border-color: var(--border-float);
  background: linear-gradient(180deg, var(--surface-card-strong) 0%, color-mix(in srgb, var(--surface-card-muted) 94%, transparent) 100%);
  box-shadow: var(--shadow-card-soft);
}

:global([data-theme='dark']) .flip-half-static,
:global([data-theme='dark']) .flip-half-animated {
  border-color: var(--border-float);
}

:global([data-theme='dark']) .flip-half-static.flip-half-top,
:global([data-theme='dark']) .flip-half-animated.flip-half-top {
  background: linear-gradient(180deg, color-mix(in srgb, var(--surface-card-strong) 96%, rgba(255, 255, 255, 0.05) 4%) 0%, color-mix(in srgb, var(--surface-card-muted) 92%, rgba(255, 255, 255, 0.03) 8%) 100%);
}

:global([data-theme='dark']) .flip-half-static.flip-half-bottom,
:global([data-theme='dark']) .flip-half-animated.flip-half-bottom {
  background: linear-gradient(180deg, color-mix(in srgb, var(--surface-card-muted) 96%, rgba(0, 0, 0, 0.08) 4%) 0%, color-mix(in srgb, var(--surface-card) 98%, rgba(0, 0, 0, 0.08) 2%) 100%);
}

:global([data-theme='dark']) .flip-shadow-top {
  background: linear-gradient(180deg, rgba(0, 0, 0, 0.28) 0%, rgba(0, 0, 0, 0) 100%);
}

:global([data-theme='dark']) .flip-shadow-bottom {
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.06) 0%, rgba(255, 255, 255, 0) 100%);
}
</style>
