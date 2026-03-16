<script setup lang="ts">
import { computed, ref, onMounted, onUnmounted } from 'vue'
import type { TaskPlan, TaskPlanEvent } from '../../shared/types'
import TaskPlanCard from '../components/chat/TaskPlanCard.vue'

type StatusFilter = 'all' | 'planning' | 'executing' | 'completed' | 'failed' | 'cancelled'

interface WorkflowRunRecord {
  id: string
  workflowName: string
  status: 'running' | 'completed' | 'failed' | string
  startedAt?: number
  completedAt?: number
  stepsJson?: string
}

const statusOptions: Array<{ value: StatusFilter; label: string }> = [
  { value: 'all', label: '全部计划' },
  { value: 'planning', label: '规划中' },
  { value: 'executing', label: '执行中' },
  { value: 'completed', label: '已完成' },
  { value: 'failed', label: '失败' },
  { value: 'cancelled', label: '已取消' }
]

const plans = ref<TaskPlan[]>([])
const plansLoading = ref(false)
const statusFilter = ref<StatusFilter>('all')
const activeTab = ref<'plans' | 'runs'>('plans')
const runs = ref<WorkflowRunRecord[]>([])
const runsLoading = ref(false)
const lastPlansUpdatedAt = ref<number | null>(null)
const lastRunsUpdatedAt = ref<number | null>(null)
let pollTimer: ReturnType<typeof setInterval> | null = null
let unlistenDispatch: (() => void) | null = null

const filteredPlans = computed(() => {
  if (statusFilter.value === 'all') return plans.value
  return plans.value.filter(plan => plan.status === statusFilter.value)
})

const hasActive = computed(() =>
  plans.value.some(plan => plan.status === 'planning' || plan.status === 'executing')
)

const activePlanCount = computed(() =>
  plans.value.filter(plan => plan.status === 'planning' || plan.status === 'executing').length
)

const planningPlanCount = computed(() =>
  plans.value.filter(plan => plan.status === 'planning').length
)

const executingPlanCount = computed(() =>
  plans.value.filter(plan => plan.status === 'executing').length
)

const completedPlanCount = computed(() =>
  plans.value.filter(plan => plan.status === 'completed').length
)

const failedPlanCount = computed(() =>
  plans.value.filter(plan => plan.status === 'failed').length
)

const cancelledPlanCount = computed(() =>
  plans.value.filter(plan => plan.status === 'cancelled').length
)

const completionRate = computed(() => {
  if (plans.value.length === 0) return 0
  return Math.round((completedPlanCount.value / plans.value.length) * 100)
})

const activeRate = computed(() => {
  if (plans.value.length === 0) return 0
  return Math.round((activePlanCount.value / plans.value.length) * 100)
})

const failedRate = computed(() => {
  if (plans.value.length === 0) return 0
  return Math.round((failedPlanCount.value / plans.value.length) * 100)
})

const completedRunCount = computed(() =>
  runs.value.filter(run => run.status === 'completed').length
)

const currentStatusLabel = computed(() =>
  statusOptions.find(option => option.value === statusFilter.value)?.label || '全部计划'
)

const statusSegments = computed(() => {
  const total = plans.value.length
  if (total === 0) return []
  const segments = [
    { key: 'planning', label: '规划中', count: planningPlanCount.value, className: 'seg-planning' },
    { key: 'executing', label: '执行中', count: executingPlanCount.value, className: 'seg-executing' },
    { key: 'completed', label: '已完成', count: completedPlanCount.value, className: 'seg-completed' },
    { key: 'failed', label: '失败', count: failedPlanCount.value, className: 'seg-failed' },
    { key: 'cancelled', label: '已取消', count: cancelledPlanCount.value, className: 'seg-cancelled' }
  ]
  return segments
    .filter(segment => segment.count > 0)
    .map(segment => ({
      ...segment,
      width: `${((segment.count / total) * 100).toFixed(1)}%`
    }))
})

const lastUpdatedLabel = computed(() => {
  const ts = activeTab.value === 'plans' ? lastPlansUpdatedAt.value : lastRunsUpdatedAt.value
  return ts ? formatDate(ts) : '—'
})

async function loadPlans() {
  plansLoading.value = true
  try {
    plans.value = await window.api.dispatchListAll()
    lastPlansUpdatedAt.value = Date.now()
  } catch (error) {
    console.error('Failed to load plans:', error)
  } finally {
    plansLoading.value = false
  }
}

async function loadRuns() {
  runsLoading.value = true
  try {
    runs.value = await window.api.workflowRunList() as WorkflowRunRecord[]
    lastRunsUpdatedAt.value = Date.now()
  } catch (error) {
    console.error('Failed to load runs:', error)
  } finally {
    runsLoading.value = false
  }
}

function startPolling() {
  if (pollTimer) return
  pollTimer = setInterval(async () => {
    if (!hasActive.value) {
      stopPolling()
      return
    }

    try {
      plans.value = await window.api.dispatchListAll()
      lastPlansUpdatedAt.value = Date.now()
    } catch {
      // ignore polling failures
    }
  }, 3000)
}

function stopPolling() {
  if (!pollTimer) return
  clearInterval(pollTimer)
  pollTimer = null
}

function formatDate(ts: number | null | undefined): string {
  if (!ts) return '—'
  return new Date(ts).toLocaleString('zh-CN', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })
}

function runStatusLabel(status: string): string {
  switch (status) {
    case 'running': return '执行中'
    case 'completed': return '已完成'
    case 'failed': return '失败'
    default: return status || '未知'
  }
}

function runStatusClass(status: string): string {
  switch (status) {
    case 'running': return 'status-running'
    case 'completed': return 'status-completed'
    case 'failed': return 'status-failed'
    default: return ''
  }
}

function getRunSteps(run: WorkflowRunRecord): Array<{ nodeId?: string; label?: string; status: string }> {
  if (!run.stepsJson) return []
  try {
    const parsed = JSON.parse(run.stepsJson)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function runDuration(run: WorkflowRunRecord): string {
  if (!run.startedAt || !run.completedAt) return ''
  const delta = Math.max(0, run.completedAt - run.startedAt)
  const totalSeconds = Math.round(delta / 1000)
  if (totalSeconds < 60) return `${totalSeconds} 秒`
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  if (minutes < 60) return `${minutes} 分 ${seconds} 秒`
  const hours = Math.floor(minutes / 60)
  const restMinutes = minutes % 60
  return `${hours} 小时 ${restMinutes} 分`
}

function switchTab(tab: 'plans' | 'runs') {
  activeTab.value = tab
}

onMounted(async () => {
  await Promise.all([loadPlans(), loadRuns()])

  unlistenDispatch = window.api.onDispatchPlanEvent((_event: TaskPlanEvent) => {
    void loadPlans()
  })

  if (hasActive.value) startPolling()
})

onUnmounted(() => {
  stopPolling()
  unlistenDispatch?.()
})
</script>

<template>
  <div class="dc-view workspace-page">
    <section class="dc-hero workspace-hero hero-panel">
      <div class="hero-copy">
        <span class="hero-kicker">Dispatch Center</span>
        <h1 class="dc-title">任务中心</h1>
        <p class="dc-desc">统一查看跨对话的多智能体任务规划、执行进度与工作流运行轨迹，让长链路任务更可控。</p>
        <div class="hero-chips">
          <span class="panel-badge">{{ activeTab === 'plans' ? currentStatusLabel : '工作流运行记录' }}</span>
        </div>

        <div class="hero-dashboard">
          <div class="dash-card">
            <div class="dash-header">
              <span class="dash-title">状态分布</span>
              <span class="dash-sub">{{ plans.length }} 条</span>
            </div>
            <div class="status-bar" :class="{ empty: plans.length === 0 }">
              <div
                v-for="segment in statusSegments"
                :key="segment.key"
                class="status-seg"
                :class="segment.className"
                :style="{ width: segment.width }"
              />
            </div>
            <div class="status-legend">
              <span class="legend-item"><i class="legend-dot seg-planning" />规划中 {{ planningPlanCount }}</span>
              <span class="legend-item"><i class="legend-dot seg-executing" />执行中 {{ executingPlanCount }}</span>
              <span class="legend-item"><i class="legend-dot seg-completed" />已完成 {{ completedPlanCount }}</span>
              <span class="legend-item"><i class="legend-dot seg-failed" />失败 {{ failedPlanCount }}</span>
              <span class="legend-item"><i class="legend-dot seg-cancelled" />已取消 {{ cancelledPlanCount }}</span>
            </div>
          </div>

          <div class="dash-card">
            <div class="dash-header">
              <span class="dash-title">执行健康</span>
              <span class="dash-sub">{{ hasActive ? '进行中' : '稳定' }}</span>
            </div>
            <div class="health-grid">
              <div class="health-item">
                <span>活跃率</span>
                <strong>{{ activeRate }}%</strong>
              </div>
              <div class="health-item">
                <span>完成率</span>
                <strong>{{ completionRate }}%</strong>
              </div>
              <div class="health-item">
                <span>失败率</span>
                <strong>{{ failedRate }}%</strong>
              </div>
            </div>
            <div class="health-note">最近更新 {{ lastUpdatedLabel }}</div>
          </div>
        </div>
      </div>

      <aside class="hero-overview">
        <div class="overview-header">
          <div>
            <div class="overview-title">运行概览</div>
            <div class="overview-sub">{{ plans.length }} 条计划 · {{ runs.length }} 条运行</div>
          </div>
          <span class="overview-chip">{{ hasActive ? '自动刷新中' : '当前空闲' }}</span>
        </div>
        <div class="overview-metrics">
          <article class="overview-card">
            <span class="overview-label">任务计划</span>
            <strong class="overview-value">{{ plans.length }}</strong>
            <span class="overview-desc">累计记录的调度计划数</span>
          </article>
          <article class="overview-card">
            <span class="overview-label">活跃任务</span>
            <strong class="overview-value">{{ activePlanCount }}</strong>
            <span class="overview-desc">规划中或执行中的任务</span>
          </article>
          <article class="overview-card">
            <span class="overview-label">工作流运行</span>
            <strong class="overview-value">{{ runs.length }}</strong>
            <span class="overview-desc">已同步的运行记录</span>
          </article>
          <article class="overview-card">
            <span class="overview-label">完成率</span>
            <strong class="overview-value">{{ completionRate }}%</strong>
            <span class="overview-desc">已完成 {{ completedPlanCount }}，失败 {{ failedPlanCount }}</span>
          </article>
        </div>
        <div class="overview-progress">
          <div class="progress-track">
            <div class="progress-bar-fill" :style="{ width: completionRate + '%' }" />
          </div>
          <span class="progress-label">已完成 {{ completedPlanCount }} · 失败 {{ failedPlanCount }}</span>
        </div>
      </aside>
    </section>

    <section class="dc-toolbar toolbar-panel">
      <div class="dc-tabs">
        <button class="tab-btn" :class="{ active: activeTab === 'plans' }" @click="switchTab('plans')">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
          任务计划
          <span class="tab-badge">{{ plans.length }}</span>
        </button>
        <button class="tab-btn" :class="{ active: activeTab === 'runs' }" @click="switchTab('runs')">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="6" height="6" rx="1"/><rect x="15" y="3" width="6" height="6" rx="1"/><rect x="9" y="15" width="6" height="6" rx="1"/><path d="M6 9v3a3 3 0 0 0 3 3h6a3 3 0 0 0 3-3V9"/><path d="M12 9v6"/></svg>
          工作流运行
          <span class="tab-badge">{{ runs.length }}</span>
        </button>
      </div>

      <div class="dc-toolbar-actions">
        <span class="panel-badge">{{ activeTab === 'plans' ? filteredPlans.length + ' 条计划' : completedRunCount + ' 条已完成运行' }}</span>
        <span class="updated-label">最近更新 {{ lastUpdatedLabel }}</span>
        <button class="btn-refresh" @click="activeTab === 'plans' ? loadPlans() : loadRuns()" title="刷新当前列表">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
        </button>
      </div>
    </section>

    <section class="dc-surface compact-panel">
      <template v-if="activeTab === 'plans'">
        <div class="panel-header">
          <div class="panel-copy">
            <h2 class="panel-title">任务调度计划</h2>
            <p class="panel-desc">在聊天中触发自动调度或 Decade 拆解后，这里会实时展示任务规划和执行状态。</p>
          </div>
          <div class="filter-row">
            <button
              v-for="option in statusOptions"
              :key="option.value"
              class="filter-btn"
              :class="{ active: statusFilter === option.value }"
              @click="statusFilter = option.value"
            >
              {{ option.label }}
              <span class="filter-count" v-if="option.value !== 'all'">
                {{ plans.filter(plan => plan.status === option.value).length }}
              </span>
            </button>
          </div>
        </div>

        <div v-if="plansLoading" class="state-panel">
          <div class="spinner" />
          <div class="state-title">正在同步任务计划...</div>
          <p class="state-desc">系统会持续监听调度事件，并自动刷新规划与执行状态。</p>
        </div>

        <div v-else-if="filteredPlans.length === 0" class="state-panel empty-panel">
          <div class="state-title">{{ statusFilter === 'all' ? '暂无任务计划' : '没有符合条件的任务' }}</div>
          <p class="state-desc">去聊天页发起一次多智能体调度，或者切换筛选条件查看不同阶段的任务。</p>
        </div>

        <div v-else class="plans-list">
          <TaskPlanCard
            v-for="plan in filteredPlans"
            :key="plan.id"
            :plan="plan"
          />
        </div>
      </template>

      <template v-else>
        <div class="panel-header">
          <div class="panel-copy">
            <h2 class="panel-title">工作流运行历史</h2>
            <p class="panel-desc">查看工作流的开始时间、完成状态和各节点执行轨迹，方便回放与排查。</p>
          </div>
          <span class="panel-badge">最近 {{ runs.length }} 条</span>
        </div>

        <div v-if="runsLoading" class="state-panel">
          <div class="spinner" />
          <div class="state-title">正在加载运行记录...</div>
          <p class="state-desc">工作流触发后，执行轨迹会同步保存在这里。</p>
        </div>

        <div v-else-if="runs.length === 0" class="state-panel empty-panel">
          <div class="state-title">暂无工作流运行记录</div>
          <p class="state-desc">你可以先在聊天或工作流页面触发执行，完成后再回到这里查看回放详情。</p>
        </div>

        <div v-else class="runs-list">
          <article v-for="run in runs" :key="run.id" class="run-card">
            <div class="run-header">
              <div class="run-name-wrap">
                <span class="run-dot" :class="runStatusClass(run.status)" />
                <div>
                  <div class="run-name">{{ run.workflowName }}</div>
                  <div class="run-meta">
                    开始：{{ formatDate(run.startedAt) }}
                    <span v-if="run.completedAt"> · 完成：{{ formatDate(run.completedAt) }}</span>
                    <span v-if="run.startedAt && run.completedAt"> · 用时：{{ runDuration(run) }}</span>
                  </div>
                </div>
              </div>
              <span class="run-status" :class="runStatusClass(run.status)">{{ runStatusLabel(run.status) }}</span>
            </div>

            <div v-if="getRunSteps(run).length > 0" class="run-steps">
              <div
                v-for="(step, index) in getRunSteps(run)"
                :key="run.id + '-' + index"
                class="run-step"
                :class="step.status"
              >
                <span class="step-dot">{{ step.status === 'completed' ? '✓' : step.status === 'failed' ? '✕' : '○' }}</span>
                <span class="step-label">{{ step.label || step.nodeId || '未命名节点' }}</span>
              </div>
            </div>
          </article>
        </div>
      </template>
    </section>
  </div>
</template>

<style scoped>
.dc-view {
  min-height: 100%;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.dc-hero {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(320px, 0.85fr);
  grid-template-areas: "copy aside";
  align-items: stretch;
  gap: 16px;
}

.hero-copy {
  grid-area: copy;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.hero-kicker {
  display: inline-flex;
  align-items: center;
  width: fit-content;
  padding: 5px 10px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--color-primary) 12%, transparent);
  color: var(--color-primary);
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.hero-chips,
.dc-toolbar-actions,
.filter-row {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
}

.hero-chips {
  margin-top: 6px;
}

.hero-dashboard {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin-top: 12px;
}

.dash-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px 16px;
  border-radius: 16px;
  border: 1px solid color-mix(in srgb, var(--border-float) 80%, transparent);
  background: color-mix(in srgb, var(--surface-card) 96%, transparent);
  min-height: 150px;
}

.dash-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.dash-title {
  color: var(--color-text);
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.dash-sub {
  color: var(--color-text-secondary);
  font-size: 11px;
  font-weight: 600;
}

.status-bar {
  display: flex;
  height: 10px;
  border-radius: 999px;
  overflow: hidden;
  background: color-mix(in srgb, var(--surface-card-muted) 90%, transparent);
}

.status-bar.empty {
  border: 1px dashed color-mix(in srgb, var(--border-float) 70%, transparent);
  background: transparent;
}

.status-seg {
  height: 100%;
}

.seg-planning {
  background: color-mix(in srgb, var(--color-primary) 60%, transparent);
}

.seg-executing {
  background: color-mix(in srgb, var(--color-warning) 70%, transparent);
}

.seg-completed {
  background: color-mix(in srgb, var(--color-success) 70%, transparent);
}

.seg-failed {
  background: color-mix(in srgb, var(--color-danger) 70%, transparent);
}

.seg-cancelled {
  background: color-mix(in srgb, var(--color-text-muted) 60%, transparent);
}

.status-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 12px;
  color: var(--color-text-secondary);
  font-size: 11px;
  font-weight: 600;
}

.legend-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.legend-dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: var(--color-text-muted);
}

.legend-dot.seg-planning {
  background: color-mix(in srgb, var(--color-primary) 70%, transparent);
}

.legend-dot.seg-executing {
  background: color-mix(in srgb, var(--color-warning) 80%, transparent);
}

.legend-dot.seg-completed {
  background: color-mix(in srgb, var(--color-success) 80%, transparent);
}

.legend-dot.seg-failed {
  background: color-mix(in srgb, var(--color-danger) 80%, transparent);
}

.legend-dot.seg-cancelled {
  background: color-mix(in srgb, var(--color-text-muted) 80%, transparent);
}

.health-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.health-item {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px;
  border-radius: 12px;
  border: 1px solid color-mix(in srgb, var(--border-float) 70%, transparent);
  background: color-mix(in srgb, var(--surface-card-strong) 96%, transparent);
  color: var(--color-text-secondary);
  font-size: 11px;
  font-weight: 600;
  text-align: center;
}

.health-item strong {
  color: var(--color-text);
  font-size: 18px;
}

.health-note {
  color: var(--color-text-secondary);
  font-size: 11px;
}

.hero-overview {
  grid-area: aside;
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 18px;
  border-radius: 22px;
  border: 1px solid color-mix(in srgb, var(--border-float) 85%, transparent);
  background: linear-gradient(180deg, color-mix(in srgb, var(--surface-card-strong) 98%, transparent) 0%, color-mix(in srgb, var(--surface-card-muted) 92%, transparent) 100%);
  box-shadow: var(--shadow-card-soft);
  min-height: 100%;
}

.overview-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.overview-title {
  font-size: 14px;
  font-weight: 700;
  color: var(--color-text);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.overview-sub {
  margin-top: 4px;
  color: var(--color-text-secondary);
  font-size: 12px;
  font-weight: 600;
}

.overview-chip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 24px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--color-primary) 18%, transparent);
  background: color-mix(in srgb, var(--color-primary) 10%, transparent);
  color: var(--color-primary);
  font-size: 11px;
  font-weight: 700;
  white-space: nowrap;
}

.overview-metrics {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.overview-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px 14px 16px;
  border-radius: 14px;
  border: 1px solid color-mix(in srgb, var(--border-float) 80%, transparent);
  background: color-mix(in srgb, var(--surface-card) 95%, transparent);
  min-height: 98px;
}

.overview-label {
  color: var(--color-text-muted);
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.overview-value {
  color: var(--color-text);
  font-size: 28px;
  line-height: 1;
}

.overview-desc {
  color: var(--color-text-secondary);
  font-size: 12px;
  line-height: 1.5;
}

.overview-progress {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.progress-track {
  width: 100%;
  height: 6px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--color-primary) 8%, var(--surface-card));
  overflow: hidden;
}

.progress-bar-fill {
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, var(--color-primary) 0%, color-mix(in srgb, var(--color-primary) 70%, #8bb9ff) 100%);
  transition: width 0.3s ease;
}

.progress-label {
  font-size: 12px;
  color: var(--color-text-secondary);
}


.dc-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
}

.dc-tabs {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 8px;
}

.updated-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0 10px;
  height: 26px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--color-primary) 12%, var(--border-float));
  background: color-mix(in srgb, var(--surface-card) 94%, transparent);
  color: var(--color-text-secondary);
  font-size: 11px;
  font-weight: 600;
}

.updated-label::before {
  content: '';
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--color-primary) 70%, transparent);
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--color-primary) 14%, transparent);
}

.tab-btn {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 40px;
  padding: 0 14px;
  border-radius: 12px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--color-text-secondary);
  font-size: 13px;
  font-weight: 700;
  transition: all var(--transition);
}

.tab-btn:hover {
  color: var(--color-text);
  background: color-mix(in srgb, var(--color-primary) 5%, transparent);
}

.tab-btn.active {
  color: var(--color-primary);
  border-color: color-mix(in srgb, var(--color-primary) 16%, transparent);
  background: color-mix(in srgb, var(--color-primary) 8%, transparent);
}

.tab-badge,
.filter-count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 24px;
  height: 22px;
  padding: 0 7px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--color-primary) 12%, transparent);
  color: currentColor;
  font-size: 11px;
  font-weight: 700;
}

.dc-surface {
  display: flex;
  flex: 1;
  min-height: 0;
  flex-direction: column;
  gap: 14px;
  padding: 20px;
}

.panel-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.panel-copy {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-width: 720px;
}

.panel-title {
  margin: 0;
  color: var(--color-text);
  font-size: 22px;
  font-weight: 700;
}

.panel-desc {
  margin: 0;
  color: var(--color-text-secondary);
  font-size: 13px;
  line-height: 1.7;
}

.filter-btn {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 36px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid var(--border-float);
  background: color-mix(in srgb, var(--surface-card) 96%, transparent);
  color: var(--color-text-secondary);
  font-size: 12px;
  font-weight: 700;
  transition: all var(--transition);
}

.filter-btn:hover,
.filter-btn.active {
  color: var(--color-primary);
  border-color: color-mix(in srgb, var(--color-primary) 18%, var(--border-float));
  background: color-mix(in srgb, var(--color-primary) 8%, var(--surface-card));
}

.state-panel {
  display: flex;
  flex: 1;
  min-height: 160px;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  border-radius: 24px;
  border: 1px dashed var(--border-float);
  background: color-mix(in srgb, var(--surface-card) 94%, transparent);
  text-align: center;
  padding: 24px;
}

.empty-panel {
  background: linear-gradient(180deg, color-mix(in srgb, var(--surface-card-strong) 96%, transparent) 0%, color-mix(in srgb, var(--surface-card-muted) 92%, transparent) 100%);
}

.state-title {
  color: var(--color-text);
  font-size: 18px;
  font-weight: 700;
}

.state-desc {
  max-width: 480px;
  color: var(--color-text-secondary);
  font-size: 13px;
  line-height: 1.7;
}

.spinner {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 3px solid color-mix(in srgb, var(--border-float) 92%, transparent);
  border-top-color: var(--color-primary);
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.plans-list,
.runs-list {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  align-content: start;
  gap: 14px;
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding-right: 4px;
}

.runs-list {
  grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
}

.run-card {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 18px;
  border-radius: 22px;
  border: 1px solid var(--border-float);
  background: linear-gradient(180deg, var(--surface-card-strong) 0%, color-mix(in srgb, var(--surface-card-muted) 92%, transparent) 100%);
  box-shadow: var(--shadow-card-soft);
}

.run-header,
.run-name-wrap {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.run-name-wrap {
  justify-content: flex-start;
}

.run-dot {
  width: 10px;
  height: 10px;
  border-radius: 999px;
  flex-shrink: 0;
  background: var(--color-text-muted);
}

.run-dot.status-running,
.run-status.status-running {
  color: var(--color-warning);
  background: color-mix(in srgb, var(--color-warning) 16%, transparent);
}

.run-dot.status-running {
  background: var(--color-warning);
}

.run-dot.status-completed,
.run-status.status-completed {
  color: var(--color-success);
  background: color-mix(in srgb, var(--color-success) 16%, transparent);
}

.run-dot.status-completed {
  background: var(--color-success);
}

.run-dot.status-failed,
.run-status.status-failed {
  color: var(--color-danger);
  background: color-mix(in srgb, var(--color-danger) 16%, transparent);
}

.run-dot.status-failed {
  background: var(--color-danger);
}

.run-name {
  color: var(--color-text);
  font-size: 15px;
  font-weight: 700;
}

.run-meta {
  margin-top: 4px;
  color: var(--color-text-secondary);
  font-size: 12px;
}

.run-status {
  display: inline-flex;
  align-items: center;
  min-height: 28px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid currentColor;
  font-size: 11px;
  font-weight: 700;
}

.run-steps {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.run-step {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 34px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid var(--border-float);
  background: color-mix(in srgb, var(--surface-card) 96%, transparent);
  color: var(--color-text-secondary);
  font-size: 12px;
  font-weight: 600;
}

.run-step.completed {
  color: var(--color-success);
  border-color: color-mix(in srgb, var(--color-success) 24%, var(--border-float));
  background: color-mix(in srgb, var(--color-success) 8%, var(--surface-card));
}

.run-step.failed {
  color: var(--color-danger);
  border-color: color-mix(in srgb, var(--color-danger) 24%, var(--border-float));
  background: color-mix(in srgb, var(--color-danger) 8%, var(--surface-card));
}

.step-dot {
  font-size: 12px;
  line-height: 1;
}

.step-label {
  max-width: 240px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

@media (max-width: 1100px) {
  .dc-hero {
    grid-template-columns: 1fr;
    grid-template-areas:
      "copy"
      "aside";
  }

  .hero-dashboard {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 720px) {
  .overview-header {
    flex-direction: column;
    align-items: flex-start;
  }

  .overview-metrics {
    grid-template-columns: 1fr;
  }

  .health-grid {
    grid-template-columns: 1fr;
  }

  .dc-surface {
    padding: 16px;
  }

  .run-header {
    flex-direction: column;
    align-items: flex-start;
  }
}
</style>
