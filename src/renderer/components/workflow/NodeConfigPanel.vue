<script setup lang="ts">
import { computed, ref, onMounted, watch } from 'vue'
import UiNativeSelect from '../common/UiNativeSelect.vue'
import type { WorkflowNode } from '../../../shared/types'

const props = defineProps<{ node: WorkflowNode }>()
const emit = defineEmits<{ (e: 'update:node', node: WorkflowNode): void }>()

const nodeTypeDescriptions: Record<WorkflowNode['type'], string> = {
  start: '作为工作流入口，建议只保留一个开始节点。',
  agent: '类似 Dify 的核心推理节点，适合生成、分析和多步思考。',
  skill: '适合挂接工具型能力、外部脚本或可复用技能。',
  condition: '根据上一节点输出结果决定流程走向。',
  webhook: '对接外部事件、机器人消息或业务系统回调。',
  end: '作为工作流出口，建议在这里汇总最终产出。'
}

interface AgentOption { id: string; name: string }
interface SkillOption { id: string; name: string; dirName: string }
interface RoleOption { id: string; name: string }
interface ProviderOption { id: string; name: string; models: string[] }
interface IntegrationOption { id: string; name: string; type: string }

const agents = ref<AgentOption[]>([])
const skills = ref<SkillOption[]>([])
const roles = ref<RoleOption[]>([])
const providers = ref<ProviderOption[]>([])
const integrations = ref<IntegrationOption[]>([])

onMounted(async () => {
  try {
    const list = await window.api.agentList()
    agents.value = list.filter(a => a.isEnabled).map(a => ({ id: a.id, name: a.name }))
  } catch { /* ignore */ }
  try {
    const list = await window.api.skillList()
    skills.value = list.filter(s => s.isEnabled).map(s => ({ id: s.id, name: s.manifest.name, dirName: s.dirName }))
  } catch { /* ignore */ }
  try {
    const list = await window.api.roleList()
    roles.value = list.map(r => ({ id: r.id, name: r.name }))
  } catch { /* ignore */ }
  try {
    const list = await window.api.modelListProviders()
    providers.value = list.filter(p => p.isActive).map(p => ({
      id: p.id,
      name: p.name,
      models: Array.isArray(p.models)
        ? p.models.map(model => typeof model === 'string' ? model : String(model.id || model.name || '')).filter(Boolean)
        : []
    }))
  } catch { /* ignore */ }
  try {
    const list = await window.api.integrationList()
    integrations.value = list.filter(i => i.isActive).map(i => ({ id: i.id, name: i.name, type: i.type }))
  } catch { /* ignore */ }
})

// Local editable copy
const local = ref<WorkflowNode>(JSON.parse(JSON.stringify(props.node)))

watch(() => props.node, (n) => {
  local.value = JSON.parse(JSON.stringify(n))
}, { deep: true })

function push() {
  emit('update:node', JSON.parse(JSON.stringify(local.value)))
}

function onAgentChange(agentId: string) {
  const agent = agents.value.find(a => a.id === agentId)
  local.value.config.agentId = agentId
  if (agent) (local.value as any)._agentName = agent.name
  push()
}

function onProviderChange(providerId: string) {
  local.value.config.providerId = providerId
  local.value.config.model = undefined
  push()
}

const selectedProviderModels = () => {
  return providers.value.find(p => p.id === local.value.config.providerId)?.models ?? []
}

const agentSelectOptions = computed(() => ([
  { value: '', label: '-- 选择 Agent --' },
  ...agents.value.map(agent => ({ value: agent.id, label: agent.name }))
]))
const roleSelectOptions = computed(() => ([
  { value: '', label: '-- 不指定 --' },
  ...roles.value.map(role => ({ value: role.id, label: role.name }))
]))
const providerSelectOptions = computed(() => ([
  { value: '', label: '-- 使用默认 --' },
  ...providers.value.map(provider => ({ value: provider.id, label: provider.name }))
]))
const modelSelectOptions = computed(() => ([
  { value: '', label: '-- 使用默认 --' },
  ...selectedProviderModels().map(model => ({ value: model, label: model }))
]))
const skillSelectOptions = computed(() => ([
  { value: '', label: '-- 选择技能 --' },
  ...skills.value.map(skill => ({ value: skill.dirName, label: skill.name }))
]))
const integrationSelectOptions = computed(() => ([
  { value: '', label: '-- 选择集成 --' },
  ...integrations.value.map(item => ({ value: item.id, label: `${item.name} (${item.type})` }))
]))

function addInput() {
  if (!local.value.config.inputs) local.value.config.inputs = {}
  local.value.config.inputs[''] = ''
  push()
}

function removeInput(key: string) {
  if (local.value.config.inputs) {
    delete local.value.config.inputs[key]
    push()
  }
}

function updateInputKey(oldKey: string, newKey: string) {
  if (!local.value.config.inputs) return
  const val = local.value.config.inputs[oldKey]
  delete local.value.config.inputs[oldKey]
  local.value.config.inputs[newKey] = val
  push()
}
</script>

<template>
  <div class="config-panel">
    <div class="panel-header">
      <span class="panel-title">节点配置</span>
      <span class="node-type-badge" :class="`type-${local.type}`">{{ local.type }}</span>
    </div>

    <div class="panel-hero">
      <div class="panel-hero-title">{{ local.label }}</div>
      <div class="panel-hero-text">{{ nodeTypeDescriptions[local.type] }}</div>
    </div>

    <div class="field-group">
      <label class="field-label">节点名称</label>
      <input
        v-model="local.label"
        class="field-input"
        placeholder="节点名称"
        :disabled="local.type === 'start' || local.type === 'end'"
        @change="push"
      />
    </div>

    <!-- Agent node config -->
    <template v-if="local.type === 'agent'">
      <div class="field-group">
        <label class="field-label">选择 Agent</label>
        <UiNativeSelect
          :model-value="local.config.agentId ?? ''"
          class="field-input"
          width="100%"
          min-width="100%"
          :options="agentSelectOptions"
          @change="value => onAgentChange(String(value ?? ''))"
        />
      </div>
      <div class="field-group">
        <label class="field-label">角色（Role）</label>
        <UiNativeSelect
          :model-value="local.config.roleId ?? ''"
          class="field-input"
          width="100%"
          min-width="100%"
          :options="roleSelectOptions"
          @change="value => { local.config.roleId = value ? String(value) : undefined; push() }"
        />
      </div>
      <div class="field-group">
        <label class="field-label">模型供应商</label>
        <UiNativeSelect
          :model-value="local.config.providerId ?? ''"
          class="field-input"
          width="100%"
          min-width="100%"
          :options="providerSelectOptions"
          @change="value => onProviderChange(String(value ?? ''))"
        />
      </div>
      <div v-if="local.config.providerId" class="field-group">
        <label class="field-label">模型</label>
        <UiNativeSelect
          :model-value="local.config.model ?? ''"
          class="field-input"
          width="100%"
          min-width="100%"
          :options="modelSelectOptions"
          @change="value => { local.config.model = value ? String(value) : undefined; push() }"
        />
      </div>
      <div class="field-group">
        <label class="field-label">提示词</label>
        <textarea
          v-model="local.config.prompt"
          class="field-textarea"
          placeholder="&#123;&#123;output&#125;&#125; = 上一步输出&#10;&#123;&#123;outputs.nodeId&#125;&#125; = 指定节点输出"
          rows="4"
          @change="push"
        />
      </div>
    </template>

    <!-- Skill node config -->
    <template v-if="local.type === 'skill'">
      <div class="field-group">
        <label class="field-label">选择技能</label>
        <UiNativeSelect
          :model-value="local.config.skillName ?? ''"
          class="field-input"
          width="100%"
          min-width="100%"
          :options="skillSelectOptions"
          @change="value => { local.config.skillName = value ? String(value) : undefined; push() }"
        />
      </div>
      <div class="field-group">
        <div class="label-row">
          <label class="field-label">输入参数</label>
          <button class="btn-add-kv" @click="addInput">+ 添加</button>
        </div>
        <div v-if="local.config.inputs" class="kv-list">
          <div v-for="(val, key) in local.config.inputs" :key="String(key)" class="kv-row">
            <input
              class="kv-input"
              :value="key"
              placeholder="键"
              @blur="updateInputKey(String(key), ($event.target as HTMLInputElement).value)"
            />
            <input
              class="kv-input"
              :value="val"
              placeholder="值"
              @input="local.config.inputs![String(key)] = ($event.target as HTMLInputElement).value; push()"
            />
            <button class="kv-del" @click="removeInput(String(key))">✕</button>
          </div>
        </div>
      </div>
    </template>

    <!-- Condition node config -->
    <template v-if="local.type === 'condition'">
      <div class="field-group">
        <label class="field-label">条件表达式</label>
        <textarea
          v-model="local.config.condition"
          class="field-textarea"
          placeholder="例: output.length > 0&#10;变量: output (上步), outputs (全部)"
          rows="3"
          @change="push"
        />
      </div>
    </template>

    <!-- Webhook node config -->
    <template v-if="local.type === 'webhook'">
      <div class="field-group">
        <label class="field-label">集成（Integration）</label>
        <UiNativeSelect
          :model-value="local.config.integrationId ?? ''"
          class="field-input"
          width="100%"
          min-width="100%"
          :options="integrationSelectOptions"
          @change="value => { local.config.integrationId = value ? String(value) : undefined; push() }"
        />
      </div>
      <div class="field-group">
        <label class="field-label">事件类型</label>
        <input
          v-model="local.config.eventType"
          class="field-input"
          placeholder="如: message, push, webhook..."
          @change="push"
        />
      </div>
    </template>
  </div>
</template>

<style scoped>
.config-panel {
  width: 240px;
  height: 100%;
  background: var(--color-bg);
  border-left: 1px solid var(--color-border);
  display: flex;
  flex-direction: column;
  overflow-y: auto;
  padding: 14px;
  gap: 12px;
  flex-shrink: 0;
}

.panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 4px;
}

.panel-title {
  font-size: 13px;
  font-weight: 700;
  color: var(--color-text);
}

.node-type-badge {
  padding: 2px 8px;
  border-radius: 8px;
  font-size: 10px;
  font-weight: 600;
  text-transform: uppercase;
}

.node-type-badge.type-start { background: rgba(34,197,94,0.1); color: #16a34a; }
.node-type-badge.type-end { background: rgba(239,68,68,0.1); color: #dc2626; }
.node-type-badge.type-agent { background: var(--color-primary-light, #eff6ff); color: var(--color-primary, #3b82f6); }
.node-type-badge.type-skill { background: #f5f3ff; color: #8b5cf6; }
.node-type-badge.type-condition { background: #fefce8; color: #ca8a04; }
.node-type-badge.type-webhook { background: #f0f9ff; color: #0ea5e9; }

.field-group { display: flex; flex-direction: column; gap: 4px; }

.field-label {
  font-size: 11px;
  font-weight: 500;
  color: var(--color-text-secondary);
}

.field-input, .field-textarea {
  padding: 6px 8px;
  border-radius: 6px;
  border: 1px solid var(--color-border);
  background: var(--color-bg-secondary);
  color: var(--color-text);
  font-size: 12px;
  width: 100%;
  box-sizing: border-box;
}

.field-textarea { resize: vertical; font-family: inherit; }

.field-input:disabled { opacity: 0.5; }

.label-row { display: flex; justify-content: space-between; align-items: center; }

.btn-add-kv {
  font-size: 11px;
  color: var(--color-primary);
  background: transparent;
  border: none;
  cursor: pointer;
  padding: 2px 4px;
}

.kv-list { display: flex; flex-direction: column; gap: 4px; }

.kv-row { display: flex; gap: 4px; align-items: center; }

.kv-input {
  flex: 1;
  padding: 4px 6px;
  border-radius: 5px;
  border: 1px solid var(--color-border);
  background: var(--color-bg-secondary);
  color: var(--color-text);
  font-size: 11px;
  min-width: 0;
}

.kv-del {
  width: 20px;
  height: 20px;
  border-radius: 4px;
  background: transparent;
  border: none;
  cursor: pointer;
  color: var(--color-text-muted);
  font-size: 10px;
  flex-shrink: 0;
}

.kv-del:hover { color: #dc2626; background: rgba(239,68,68,0.1); }


.config-panel {
  width: 300px;
  min-width: 0;
  border-left: none;
  border: 1px solid rgba(148,163,184,0.14);
  border-radius: 20px;
  background: rgba(255,255,255,0.92);
  box-shadow: 0 18px 42px rgba(15,23,42,0.05);
  padding: 16px;
  gap: 10px;
}

.panel-header {
  margin-bottom: 0;
}

.panel-hero {
  padding: 12px 14px;
  border-radius: 16px;
  border: 1px solid rgba(99,102,241,0.12);
  background: linear-gradient(135deg, rgba(99,102,241,0.1), rgba(59,130,246,0.06));
}

.panel-hero-title {
  font-size: 14px;
  font-weight: 700;
  color: var(--color-text);
}

.panel-hero-text {
  margin-top: 6px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--color-text-secondary);
}

.field-group {
  gap: 6px;
  padding: 12px;
  border-radius: 16px;
  border: 1px solid rgba(148,163,184,0.12);
  background: rgba(248,250,252,0.88);
}

.field-label {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.field-input, .field-textarea, .kv-input {
  border-radius: 12px;
  border-color: rgba(148,163,184,0.16);
  background: rgba(255,255,255,0.92);
  padding: 8px 10px;
}

.field-input:focus, .field-textarea:focus, .kv-input:focus {
  outline: none;
  border-color: rgba(99,102,241,0.24);
  box-shadow: 0 0 0 4px rgba(99,102,241,0.08);
}

.btn-add-kv {
  min-height: 24px;
  padding: 0 8px;
  border-radius: 999px;
  background: rgba(99,102,241,0.08);
}

.kv-row {
  gap: 6px;
}

.kv-del {
  width: 24px;
  height: 24px;
  border-radius: 8px;
}

@media (max-width: 1480px) {
  .config-panel {
    width: 280px;
  }
}

@media (max-width: 1240px) {
  .config-panel {
    width: 100%;
    height: auto;
    max-height: 360px;
  }
}

@media (max-width: 960px) {
  .config-panel {
    max-height: none;
  }
}


[data-theme='dark'] .config-panel {
  border-color: var(--border-float);
  background: linear-gradient(180deg, color-mix(in srgb, var(--surface-card-strong) 95%, rgba(255, 255, 255, 0.05) 5%) 0%, color-mix(in srgb, var(--surface-card-muted) 98%, rgba(0, 0, 0, 0.1) 2%) 100%);
  box-shadow: var(--shadow-card-soft);
}

[data-theme='dark'] .panel-hero {
  border-color: color-mix(in srgb, var(--color-primary) 18%, var(--border-float));
  background: linear-gradient(135deg, color-mix(in srgb, var(--color-primary) 14%, var(--surface-card-strong)) 0%, color-mix(in srgb, var(--surface-card-muted) 96%, transparent) 100%);
}

[data-theme='dark'] .field-group {
  border-color: var(--border-float);
  background: color-mix(in srgb, var(--surface-card-muted) 94%, transparent);
}

[data-theme='dark'] .field-input,
[data-theme='dark'] .field-textarea,
[data-theme='dark'] .kv-input {
  border-color: var(--border-float);
  background: color-mix(in srgb, var(--surface-card-strong) 94%, transparent);
  color: var(--color-text);
}

[data-theme='dark'] .btn-add-kv {
  background: color-mix(in srgb, var(--color-primary) 12%, var(--surface-card-muted));
}

[data-theme='dark'] .kv-del:hover {
  background: color-mix(in srgb, var(--color-danger) 14%, var(--surface-card-muted));
}

</style>
