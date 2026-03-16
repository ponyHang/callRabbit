<script setup lang="ts">
import { ref, computed, watch } from 'vue'

interface AgentItem {
  id: string
  name: string
  icon?: string
  description: string
}

const props = defineProps<{
  agents: AgentItem[]
  selectedAgentIds?: string[]
}>()

const emit = defineEmits<{
  (e: 'send', payload: { text: string; agentIds: string[] }): void
  (e: 'close'): void
}>()

const selectedIds = ref<Set<string>>(new Set())
const taskInput = ref('')

watch(
  () => props.selectedAgentIds,
  (ids) => {
    selectedIds.value = new Set(ids || [])
  },
  { immediate: true }
)

const selectedAgents = computed(() =>
  props.agents.filter(a => selectedIds.value.has(a.id))
)

const canSend = computed(() =>
  selectedIds.value.size > 0 && taskInput.value.trim().length > 0
)

function toggleAgent(id: string) {
  if (selectedIds.value.has(id)) {
    selectedIds.value.delete(id)
  } else {
    selectedIds.value.add(id)
  }
  // Trigger reactivity
  selectedIds.value = new Set(selectedIds.value)
}

function handleSend() {
  if (!canSend.value) return
  const mentions = selectedAgents.value.map(a => `@${a.name}`).join(' ')
  const fullText = `${mentions} ${taskInput.value.trim()}`
  emit('send', {
    text: fullText,
    agentIds: Array.from(selectedIds.value)
  })
}

const iconSvgs: Record<string, string> = {
  robot: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="10" rx="2"/><path d="M12 11V7"/><circle cx="12" cy="5" r="2"/><path d="M7 15h.01"/><path d="M17 15h.01"/></svg>`,
  brain: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M9.5 2A2.5 2.5 0 0 1 12 4.5v15a2.5 2.5 0 0 1-4.96-.44 2.5 2.5 0 0 1-2.96-3.08 3 3 0 0 1-.34-5.58 2.5 2.5 0 0 1 1.32-4.24 2.5 2.5 0 0 1 4.44-2.1Z"/><path d="M14.5 2A2.5 2.5 0 0 0 12 4.5v15a2.5 2.5 0 0 0 4.96-.44 2.5 2.5 0 0 0 2.96-3.08 3 3 0 0 0 .34-5.58 2.5 2.5 0 0 0-1.32-4.24 2.5 2.5 0 0 0-4.44-2.1Z"/></svg>`,
  code: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>`,
  gear: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/></svg>`
}

function getIcon(icon?: string): string {
  return iconSvgs[icon || 'robot'] || iconSvgs.robot
}
</script>

<template>
  <div class="map-panel">
    <div class="map-header">
      <div class="map-title">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><path d="M12 22c-4.4 0-8-3.6-8-8V6l8-3 8 3v8c0 4.4-3.6 8-8 8z"/></svg>
        多智能体协同
      </div>
      <button class="map-close" @click="emit('close')">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      </button>
    </div>

    <div class="map-body">
      <!-- Left: agent grid -->
      <div class="agents-col">
        <p class="col-label">选择参与协作的 Agent（可多选）</p>
        <div v-if="agents.length === 0" class="no-agents">
          暂无已启用的 Agent，请先在智能体中心安装
        </div>
        <div class="agent-grid">
          <button
            v-for="agent in agents"
            :key="agent.id"
            class="agent-chip"
            :class="{ selected: selectedIds.has(agent.id) }"
            @click="toggleAgent(agent.id)"
          >
            <span class="chip-icon" v-html="getIcon(agent.icon)" />
            <span class="chip-name">{{ agent.name }}</span>
            <span v-if="selectedIds.has(agent.id)" class="chip-check">
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><polyline points="20 6 9 17 4 12"/></svg>
            </span>
          </button>
        </div>
      </div>

      <!-- Right: task input -->
      <div class="task-col">
        <p class="col-label">描述协同任务</p>
        <textarea
          v-model="taskInput"
          class="task-textarea"
          placeholder="例如：请分别从代码质量、安全性、性能三个维度审查以下代码片段..."
          rows="5"
          @keydown.ctrl.enter.prevent="handleSend"
        />

        <!-- Preview -->
        <div v-if="selectedAgents.length > 0 && taskInput.trim()" class="preview-box">
          <span class="preview-label">发送预览</span>
          <span class="preview-text">{{ selectedAgents.map(a => `@${a.name}`).join(' ') }} {{ taskInput.trim().slice(0, 60) }}{{ taskInput.trim().length > 60 ? '...' : '' }}</span>
        </div>

        <div class="task-footer">
          <span class="selected-hint">
            {{ selectedIds.size > 0 ? `已选 ${selectedIds.size} 个 Agent` : '未选择 Agent' }}
          </span>
          <button
            class="btn-dispatch"
            :disabled="!canSend"
            @click="handleSend"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
            开始协同执行
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.map-panel {
  background: var(--color-bg);
  border: 1px solid var(--color-border);
  border-radius: 10px;
  margin: 0 12px 8px;
  box-shadow: 0 4px 20px rgba(0,0,0,0.12);
  overflow: hidden;
}

.map-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 14px;
  border-bottom: 1px solid var(--color-border);
  background: var(--color-bg-secondary);
}

.map-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 700;
  color: var(--color-text);
}

.map-close {
  padding: 4px;
  border: none;
  background: transparent;
  color: var(--color-text-muted);
  cursor: pointer;
  border-radius: 5px;
  display: flex;
  align-items: center;
}
.map-close:hover { background: var(--color-bg-tertiary); color: var(--color-text); }

.map-body {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0;
  min-height: 160px;
  max-height: 280px;
}

.agents-col {
  border-right: 1px solid var(--color-border);
  padding: 10px 12px;
  overflow-y: auto;
}

.task-col {
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.col-label {
  font-size: 11px;
  color: var(--color-text-muted);
  font-weight: 600;
  margin: 0 0 6px;
}

.no-agents {
  font-size: 11px;
  color: var(--color-text-muted);
  padding: 8px 0;
}

.agent-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.agent-chip {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 5px 9px;
  border-radius: 20px;
  border: 1px solid var(--color-border);
  background: var(--color-bg-secondary);
  font-size: 12px;
  color: var(--color-text);
  cursor: pointer;
  transition: all 0.15s;
  position: relative;
}

.agent-chip:hover { border-color: var(--color-primary); background: var(--color-bg-tertiary); }
.agent-chip.selected {
  background: var(--color-primary);
  color: #fff;
  border-color: var(--color-primary);
}

.chip-icon { display: flex; align-items: center; flex-shrink: 0; }
.chip-name { font-weight: 500; }
.chip-check { display: flex; align-items: center; }

.task-textarea {
  flex: 1;
  padding: 8px 10px;
  border-radius: 7px;
  border: 1px solid var(--color-border);
  background: var(--color-bg-secondary);
  color: var(--color-text);
  font-size: 12px;
  line-height: 1.5;
  resize: none;
  font-family: inherit;
  min-height: 80px;
}
.task-textarea:focus { outline: none; border-color: var(--color-primary); }

.preview-box {
  display: flex;
  gap: 6px;
  align-items: flex-start;
  padding: 5px 8px;
  border-radius: 6px;
  background: var(--color-bg-tertiary, rgba(99,102,241,0.06));
  font-size: 11px;
  line-height: 1.4;
}

.preview-label {
  color: var(--color-primary);
  font-weight: 600;
  flex-shrink: 0;
}

.preview-text { color: var(--color-text-muted); word-break: break-all; }

.task-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.selected-hint {
  font-size: 11px;
  color: var(--color-text-muted);
}

.btn-dispatch {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 7px 14px;
  border-radius: 7px;
  background: var(--color-primary);
  color: #fff;
  font-size: 12px;
  font-weight: 600;
  border: none;
  cursor: pointer;
  flex-shrink: 0;
}
.btn-dispatch:disabled { opacity: 0.45; cursor: not-allowed; }
.btn-dispatch:not(:disabled):hover { background: var(--color-primary-hover, #4f46e5); }
</style>
