<script setup lang="ts">
import { ref, onMounted, computed } from 'vue'
import { useAgentStore } from '../stores/agent.store'
import { useToast } from '../composables/useToast'
import { useConfirm } from '../composables/useConfirm'
import type { Agent } from '../../shared/types'
import UiNativeSelect from '../components/common/UiNativeSelect.vue'

const agentStore = useAgentStore()
const toast = useToast()
const { confirm } = useConfirm()

const activeTab = ref<'my' | 'hub'>('my')
const showForm = ref(false)
const editingAgent = ref<Agent | null>(null)
const searchQuery = ref('')
const selectedCategory = ref('')

// Hub data
interface AgentHubPackage {
  id: string
  dirName?: string
  name: string
  version: string
  description: string
  author: string
  category: string
  tags: string[]
  downloadUrl: string
  installed?: boolean
  source: 'online' | 'builtin' | 'user' | 'preset'
  icon?: string
  skills?: string[]
  systemPrompt?: string
  maxIterations?: number
  timeout?: number
}

const hubPackages = ref<AgentHubPackage[]>([])
const hubLoading = ref(false)
const hubSearch = ref('')
const hubCategory = ref('')
const hubSource = ref('')
const installingHubIds = ref<Set<string>>(new Set())
const showHubInstallDialog = ref(false)
const hubInstallSource = ref('')
const isHubInstallingFromSource = ref(false)

interface AgentForm {
  name: string
  description: string
  icon: string
  category: string
  systemPrompt: string
  skills: string
  maxIterations: number
  timeout: number
}

const emptyForm: AgentForm = {
  name: '',
  description: '',
  icon: 'robot',
  category: 'general',
  systemPrompt: '',
  skills: '',
  maxIterations: 10,
  timeout: 120
}

const form = ref<AgentForm>({ ...emptyForm })

const iconSvgs: Record<string, string> = {
  robot: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="10" rx="2"/><path d="M12 11V7"/><circle cx="12" cy="5" r="2"/><path d="M7 15h.01"/><path d="M17 15h.01"/></svg>`,
  brain: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M9.5 2A2.5 2.5 0 0 1 12 4.5v15a2.5 2.5 0 0 1-4.96-.44 2.5 2.5 0 0 1-2.96-3.08 3 3 0 0 1-.34-5.58 2.5 2.5 0 0 1 1.32-4.24 2.5 2.5 0 0 1 4.44-2.1Z"/><path d="M14.5 2A2.5 2.5 0 0 0 12 4.5v15a2.5 2.5 0 0 0 4.96-.44 2.5 2.5 0 0 0 2.96-3.08 3 3 0 0 0 .34-5.58 2.5 2.5 0 0 0-1.32-4.24 2.5 2.5 0 0 0-4.44-2.1Z"/></svg>`,
  code: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>`,
  book: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>`,
  gear: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>`,
  light: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/></svg>`,
  star: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`,
  shield: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`,
  magic: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="m15 5 1 1"/><path d="m21 11-1 1"/><path d="m18 2-1 1"/><path d="M3 22 12 13"/><path d="m7 21 1-1"/><path d="M10 10 8 12"/><path d="M19 9a5 5 0 0 0-5-5"/></svg>`,
  user: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M20 21a8 8 0 1 0-16 0"/></svg>`,
  chat: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>`,
  search: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>`
}

const defaultIcons = Object.keys(iconSvgs)

const categories = computed(() => {
  const cats = new Set<string>()
  for (const agent of agentStore.agents) {
    if (agent.category) cats.add(agent.category)
  }
  return Array.from(cats)
})

const filteredAgents = computed(() => {
  let list = agentStore.agents
  if (searchQuery.value) {
    const q = searchQuery.value.toLowerCase()
    list = list.filter(a => a.name.toLowerCase().includes(q) || a.description.toLowerCase().includes(q))
  }
  if (selectedCategory.value) {
    list = list.filter(a => a.category === selectedCategory.value)
  }
  return list
})

const hubCategories = computed(() => {
  const cats = new Set<string>()
  hubPackages.value.forEach(p => { if (p.category) cats.add(p.category) })
  return Array.from(cats).sort()
})

const categoryOptions = computed(() => ([
  { value: '', label: '全部分类' },
  ...categories.value.map(cat => ({ value: cat, label: cat }))
]))

const hubSourceOptions = [
  { value: '', label: '全部来源' },
  { value: 'builtin', label: '内置' },
  { value: 'user', label: '自建' },
  { value: 'preset', label: '推荐' },
  { value: 'online', label: '在线' }
]

const hubCategoryOptions = computed(() => ([
  { value: '', label: '全部分类' },
  ...hubCategories.value.map(cat => ({ value: cat, label: cat }))
]))

const filteredHubPackages = computed(() => {
  let result = hubPackages.value
  if (hubSearch.value) {
    const q = hubSearch.value.toLowerCase()
    result = result.filter(p =>
      p.name.toLowerCase().includes(q) ||
      p.description.toLowerCase().includes(q) ||
      p.tags.some(t => t.toLowerCase().includes(q))
    )
  }
  if (hubCategory.value) {
    result = result.filter(p => p.category === hubCategory.value)
  }
  if (hubSource.value) {
    result = result.filter(p => p.source === hubSource.value)
  }
  return result
})

const isEditing = computed(() => editingAgent.value !== null)
const agentValidationMessage = computed(() => {
  if (!form.value.name.trim()) return '请输入 Agent 名称'
  if (!form.value.category.trim()) return '请输入 Agent 分类'
  if (!form.value.systemPrompt.trim()) return '请输入 System Prompt'
  if (!Number.isFinite(form.value.maxIterations) || form.value.maxIterations < 1 || form.value.maxIterations > 50) {
    return '最大迭代数需在 1 到 50 之间'
  }
  if (!Number.isFinite(form.value.timeout) || form.value.timeout < 30 || form.value.timeout > 600) {
    return '超时需在 30 到 600 秒之间'
  }
  return ''
})
const isAgentFormValid = computed(() => !agentValidationMessage.value)
const hubInstallValidationMessage = computed(() => hubInstallSource.value.trim() ? '' : '请输入 Agent 来源地址')
const isHubInstallValid = computed(() => !hubInstallValidationMessage.value)

function getIconDisplay(icon?: string): string {
  return iconSvgs[icon || 'robot'] || iconSvgs.robot
}

function hubSourceLabel(source?: string): string {
  switch (source) {
    case 'builtin': return '内置'
    case 'user': return '自建'
    case 'online': return '在线'
    case 'preset': return '推荐'
    default: return '在线'
  }
}

function hubSourceBadgeClass(source?: string): string {
  switch (source) {
    case 'builtin': return 'hub-source-builtin'
    case 'user': return 'hub-source-user'
    case 'online': return 'hub-source-online'
    case 'preset': return 'hub-source-preset'
    default: return 'hub-source-online'
  }
}

function openCreateForm() {
  editingAgent.value = null
  form.value = { ...emptyForm }
  showForm.value = true
}

function openEditForm(agent: Agent) {
  editingAgent.value = agent
  form.value = {
    name: agent.name,
    description: agent.description,
    icon: agent.icon || 'robot',
    category: agent.category || 'general',
    systemPrompt: agent.systemPrompt,
    skills: agent.skills.join(', '),
    maxIterations: agent.maxIterations,
    timeout: agent.timeout
  }
  showForm.value = true
}

function cancelForm() {
  showForm.value = false
  editingAgent.value = null
  form.value = { ...emptyForm }
}

async function saveAgent() {
  const data = {
    name: form.value.name.trim(),
    description: form.value.description.trim(),
    icon: form.value.icon,
    category: form.value.category,
    systemPrompt: form.value.systemPrompt.trim(),
    skills: form.value.skills.split(',').map(s => s.trim()).filter(Boolean),
    maxIterations: form.value.maxIterations,
    timeout: form.value.timeout,
    dirName: '',
    isBuiltin: false,
    isEnabled: true,
    source: 'user' as const
  }

  if (agentValidationMessage.value) {
    toast.warning(agentValidationMessage.value)
    return
  }

  try {
    if (isEditing.value && editingAgent.value) {
      const updated = { ...editingAgent.value, ...data, updatedAt: Date.now() }
      await agentStore.updateAgent(updated)
      toast.success('Agent 已更新')
    } else {
      await agentStore.createAgent(data)
      toast.success('Agent 已创建')
    }
    cancelForm()
  } catch (e) {
    console.error('Failed to save agent:', e)
    toast.error(isEditing.value ? '更新 Agent 失败' : '创建 Agent 失败')
  }
}

async function deleteAgent(id: string) {
  if (!await confirm({ title: '删除 Agent', message: '确定要删除此 Agent 吗？此操作不可恢复。', type: 'danger' })) return
  try {
    await agentStore.deleteAgent(id)
    toast.success('Agent 已删除')
  } catch (e) {
    console.error('Failed to delete agent:', e)
    toast.error('删除 Agent 失败')
  }
}

async function toggleAgent(agent: Agent) {
  if (agent.isEnabled) {
    await agentStore.disableAgent(agent.id)
    toast.success(`${agent.name} 已禁用`)
  } else {
    await agentStore.enableAgent(agent.id)
    toast.success(`${agent.name} 已启用`)
  }
}

async function loadHubPackages() {
  hubLoading.value = true
  try {
    const result = await window.api.agentHubList()
    hubPackages.value = result ?? []
  } catch (e) {
    console.error('Failed to load agent hub:', e)
    toast.error('加载 Agent Hub 失败')
  } finally {
    hubLoading.value = false
  }
}

async function installHubAgent(pkg: AgentHubPackage) {
  installingHubIds.value.add(pkg.id)
  installingHubIds.value = new Set(installingHubIds.value)
  try {
    const success = await window.api.agentHubInstall(pkg)
    if (success) {
      toast.success(`已安装: ${pkg.name}`)
      await Promise.all([loadHubPackages(), agentStore.loadAgents()])
    } else {
      toast.error(`安装失败: ${pkg.name}`)
    }
  } catch (e) {
    console.error('Failed to install agent:', e)
    toast.error(`安装失败: ${pkg.name}`)
  } finally {
    installingHubIds.value.delete(pkg.id)
    installingHubIds.value = new Set(installingHubIds.value)
  }
}

async function uninstallHubAgent(pkg: AgentHubPackage) {
  try {
    const success = await window.api.agentHubUninstall(pkg.dirName || pkg.id)
    if (success) {
      toast.success(`已卸载: ${pkg.name}`)
      await Promise.all([loadHubPackages(), agentStore.loadAgents()])
    } else {
      toast.error(`卸载失败: ${pkg.name}`)
    }
  } catch (e) {
    console.error('Failed to uninstall agent:', e)
    toast.error(`卸载失败: ${pkg.name}`)
  }
}

function openHubInstallDialog() {
  hubInstallSource.value = ''
  showHubInstallDialog.value = true
}

function closeHubInstallDialog() {
  showHubInstallDialog.value = false
}

async function installHubAgentFromSource() {
  const source = hubInstallSource.value.trim()
  if (hubInstallValidationMessage.value) {
    toast.warning(hubInstallValidationMessage.value)
    return
  }

  isHubInstallingFromSource.value = true
  try {
    const result = await window.api.agentHubInstallFromSource(source)
    if (result.success) {
      toast.success(result.message)
      showHubInstallDialog.value = false
      await Promise.all([loadHubPackages(), agentStore.loadAgents()])
    } else {
      toast.error(result.message)
    }
  } catch (e: any) {
    console.error('Failed to install agent from source:', e)
    toast.error(e.message || '从链接安装 Agent 失败')
  } finally {
    isHubInstallingFromSource.value = false
  }
}

onMounted(() => {
  agentStore.loadAgents()
  loadHubPackages()
})
</script>

<template>
  <div class="agent-center-view">
    <section class="hero-panel">
      <div class="hero-main">
        <span class="hero-kicker">Agent Studio</span>
        <h1 class="view-title">智能体编排中心</h1>
        <p class="view-desc">把我的 Agent、Hub 安装中心和创建流程统一成更清晰的视觉层级，让浏览、筛选、安装和维护都更舒展。</p>

        <div class="hero-metrics">
          <article class="metric-chip">
            <strong>{{ agentStore.agents.length }}</strong>
            <span>已安装 Agent</span>
          </article>
          <article class="metric-chip">
            <strong>{{ agentStore.agents.filter(agent => agent.isEnabled).length }}</strong>
            <span>启用中</span>
          </article>
          <article class="metric-chip">
            <strong>{{ hubPackages.filter(pkg => pkg.installed).length }}</strong>
            <span>Hub 已安装</span>
          </article>
        </div>
      </div>

      <div class="hero-actions">
        <button type="button" class="btn-secondary" @click="activeTab = 'hub'">浏览 Hub</button>
        <button type="button" class="btn-primary" @click="openCreateForm">创建 Agent</button>
      </div>
    </section>

    <section class="tab-shell">
      <button type="button" class="tab-btn" :class="{ active: activeTab === 'my' }" @click="activeTab = 'my'">
        <span class="tab-title">我的智能体</span>
        <span class="tab-desc">查看和维护本地已安装 Agent</span>
      </button>
      <button type="button" class="tab-btn" :class="{ active: activeTab === 'hub' }" @click="activeTab = 'hub'">
        <span class="tab-title">安装中心</span>
        <span class="tab-desc">发现、安装与管理 Agent 包</span>
      </button>
    </section>

    <Transition name="panel-swap" mode="out-in">
      <section :key="activeTab" class="workspace-panel">
        <template v-if="activeTab === 'my'">
          <div class="toolbar-row">
            <div class="toolbar-group grow">
              <input
                v-model="searchQuery"
                class="search-input"
                type="text"
                placeholder="搜索 Agent 名称或描述..."
              />
              <UiNativeSelect
                v-model="selectedCategory"
                class="chat-scene-select is-mode"
                :options="categoryOptions"
                min-width="180px"
              />
            </div>
            <div class="toolbar-group">
              <button type="button" class="btn-secondary" @click="agentStore.loadAgents()">刷新列表</button>
              <button type="button" class="btn-primary" @click="openCreateForm">创建 Agent</button>
            </div>
          </div>

          <div v-if="agentStore.loading" class="state-panel">
            <div class="state-title">正在加载本地 Agent...</div>
            <p class="state-desc">请稍等，系统正在整理已安装的智能体能力。</p>
          </div>

          <div v-else-if="filteredAgents.length === 0" class="state-panel empty-panel">
            <div class="state-title">{{ searchQuery || selectedCategory ? '没有匹配的 Agent' : '还没有创建任何 Agent' }}</div>
            <p class="state-desc">{{ searchQuery || selectedCategory ? '可以尝试调整搜索词或切换分类筛选。' : '先创建一个 Agent，或者前往安装中心导入现成能力包。' }}</p>
            <div class="state-actions">
              <button type="button" class="btn-secondary" @click="activeTab = 'hub'">前往安装中心</button>
              <button v-if="!searchQuery && !selectedCategory" type="button" class="btn-primary" @click="openCreateForm">创建第一个 Agent</button>
            </div>
          </div>

          <div v-else class="agent-grid">
            <article
              v-for="agent in filteredAgents"
              :key="agent.id"
              class="agent-card"
              :class="{ disabled: !agent.isEnabled }"
            >
              <div class="agent-card-top">
                <div class="agent-icon" v-html="getIconDisplay(agent.icon)" />

                <div class="agent-main">
                  <div class="agent-title-row">
                    <h3 class="agent-name">{{ agent.name }}</h3>
                    <span class="source-badge" :class="agent.isBuiltin ? 'source-builtin' : 'source-user'">
                      {{ agent.isBuiltin ? '内置' : '自建' }}
                    </span>
                  </div>
                  <span class="agent-category">{{ agent.category || '未分类' }}</span>
                </div>

                <label class="toggle-switch-sm" @click.stop>
                  <input
                    type="checkbox"
                    :checked="agent.isEnabled"
                    @change="toggleAgent(agent)"
                  />
                  <span class="toggle-slider-sm" />
                </label>
              </div>

              <p class="agent-desc">{{ agent.description || '暂无描述' }}</p>

              <div class="chip-row" v-if="agent.skills.length > 0">
                <span v-for="skill in agent.skills.slice(0, 4)" :key="skill" class="skill-chip">{{ skill }}</span>
                <span v-if="agent.skills.length > 4" class="skill-chip more">+{{ agent.skills.length - 4 }}</span>
              </div>

              <div class="agent-stats">
                <span class="stat-chip">{{ agent.maxIterations }} 轮迭代</span>
                <span class="stat-chip">{{ agent.timeout }}s 超时</span>
                <span class="stat-chip" :class="agent.isEnabled ? 'enabled' : 'disabled'">
                  {{ agent.isEnabled ? '运行中' : '已停用' }}
                </span>
              </div>

              <div class="agent-footer">
                <span class="footer-note">{{ agent.isBuiltin ? '系统内置能力' : '用户维护 Agent' }}</span>
                <div class="agent-actions">
                  <button v-if="!agent.isBuiltin" type="button" class="btn-action" @click="openEditForm(agent)">编辑</button>
                  <button v-if="!agent.isBuiltin" type="button" class="btn-action danger" @click="deleteAgent(agent.id)">删除</button>
                </div>
              </div>
            </article>
          </div>
        </template>

        <template v-else>
          <div class="toolbar-row">
            <div class="toolbar-group grow">
              <input
                v-model="hubSearch"
                class="search-input"
                type="text"
                placeholder="搜索 Agent、描述或标签..."
              />
              <UiNativeSelect
                v-model="hubSource"
                class="chat-scene-select is-mode"
                :options="hubSourceOptions"
                min-width="180px"
              />
              <UiNativeSelect
                v-model="hubCategory"
                class="chat-scene-select is-mode"
                :options="hubCategoryOptions"
                min-width="180px"
              />
            </div>
            <div class="toolbar-group">
              <button type="button" class="btn-secondary" @click="openHubInstallDialog">链接安装</button>
              <button type="button" class="btn-primary" @click="loadHubPackages" :disabled="hubLoading">刷新列表</button>
            </div>
          </div>

          <div v-if="hubLoading" class="state-panel">
            <div class="state-title">正在同步 Agent Hub...</div>
            <p class="state-desc">请稍等，系统正在拉取并整理远程与本地 Agent 包。</p>
          </div>

          <div v-else-if="filteredHubPackages.length === 0" class="state-panel empty-panel">
            <div class="state-title">{{ hubSearch || hubCategory || hubSource ? '没有匹配的 Agent' : '暂无可用 Agent 包' }}</div>
            <p class="state-desc">{{ hubSearch || hubCategory || hubSource ? '可以尝试清空筛选条件，查看更多候选 Agent。' : '稍后刷新，或者使用链接安装直接导入 Agent。' }}</p>
            <div class="state-actions">
              <button type="button" class="btn-secondary" @click="openHubInstallDialog">从链接安装</button>
              <button type="button" class="btn-primary" @click="loadHubPackages">重新加载</button>
            </div>
          </div>

          <div v-else class="agent-grid">
            <article
              v-for="pkg in filteredHubPackages"
              :key="pkg.id"
              class="agent-card hub-card"
              :class="{ installed: pkg.installed }"
            >
              <div class="agent-card-top">
                <div class="agent-icon" v-html="getIconDisplay(pkg.icon)" />

                <div class="agent-main">
                  <div class="agent-title-row">
                    <h3 class="agent-name">{{ pkg.name }}</h3>
                    <span class="source-badge" :class="hubSourceBadgeClass(pkg.source)">{{ hubSourceLabel(pkg.source) }}</span>
                  </div>
                  <span class="agent-category">{{ pkg.category || '未分类' }}</span>
                </div>
              </div>

              <p class="agent-desc">{{ pkg.description }}</p>

              <div class="chip-row" v-if="pkg.tags.length > 0">
                <span v-for="tag in pkg.tags.slice(0, 4)" :key="tag" class="skill-chip">{{ tag }}</span>
                <span v-if="pkg.tags.length > 4" class="skill-chip more">+{{ pkg.tags.length - 4 }}</span>
              </div>

              <div class="agent-stats">
                <span class="stat-chip">v{{ pkg.version }}</span>
                <span v-if="pkg.maxIterations" class="stat-chip">{{ pkg.maxIterations }} 轮</span>
                <span v-if="pkg.timeout" class="stat-chip">{{ pkg.timeout }}s</span>
                <span v-if="pkg.installed" class="stat-chip success">已安装</span>
              </div>

              <div class="chip-row" v-if="pkg.skills && pkg.skills.length > 0">
                <span v-for="skill in pkg.skills.slice(0, 4)" :key="skill" class="skill-chip secondary">{{ skill }}</span>
              </div>

              <div class="agent-footer">
                <span class="footer-note">{{ pkg.author }}</span>
                <div class="agent-actions">
                  <template v-if="pkg.source === 'online' || pkg.source === 'preset'">
                    <button
                      v-if="pkg.installed"
                      type="button"
                      class="btn-action danger"
                      @click="uninstallHubAgent(pkg)"
                    >
                      卸载
                    </button>
                    <button
                      v-else
                      type="button"
                      class="btn-primary install-btn"
                      :disabled="installingHubIds.has(pkg.id)"
                      @click="installHubAgent(pkg)"
                    >
                      {{ installingHubIds.has(pkg.id) ? '安装中...' : '安装 Agent' }}
                    </button>
                  </template>
                  <span v-else class="inline-note">{{ pkg.source === 'builtin' ? '内置 Agent' : '本地维护' }}</span>
                </div>
              </div>
            </article>
          </div>
        </template>
      </section>
    </Transition>

    <Teleport to="body">
      <div v-if="showForm" class="form-overlay" @click.self="cancelForm">
        <div class="form-panel xl-panel">
          <div class="form-header">
            <div>
              <h3>{{ isEditing ? '编辑 Agent' : '创建 Agent' }}</h3>
              <p>{{ isEditing ? '调整已有 Agent 的能力组合与策略。' : '定义一个新的智能体角色、技能与执行参数。' }}</p>
            </div>
            <button type="button" class="btn-close" @click="cancelForm">×</button>
          </div>

          <div class="form-body">
            <div class="form-group">
              <label class="form-label">名称</label>
              <input v-model="form.name" class="form-input" placeholder="例：研究助手" />
            </div>

            <div class="form-group">
              <label class="form-label">描述</label>
              <input v-model="form.description" class="form-input" placeholder="简短描述 Agent 的能力" />
            </div>

            <div class="form-row">
              <div class="form-group flex-1">
                <label class="form-label">图标</label>
                <div class="icon-picker">
                  <button
                    v-for="icon in defaultIcons"
                    :key="icon"
                    type="button"
                    class="icon-option"
                    :class="{ active: form.icon === icon }"
                    @click="form.icon = icon"
                    v-html="iconSvgs[icon]"
                  />
                </div>
              </div>

              <div class="form-group compact-field">
                <label class="form-label">分类</label>
                <input v-model="form.category" class="form-input" placeholder="例：research" />
              </div>
            </div>

            <div class="form-group">
              <label class="form-label">关联技能 <span class="hint">（逗号分隔技能 ID）</span></label>
              <input v-model="form.skills" class="form-input" placeholder="web-browser, research-assistant" />
            </div>

            <div class="form-row">
              <div class="form-group compact-field">
                <label class="form-label">最大迭代数</label>
                <input v-model.number="form.maxIterations" class="form-input" type="number" min="1" max="50" />
              </div>
              <div class="form-group compact-field">
                <label class="form-label">超时(秒)</label>
                <input v-model.number="form.timeout" class="form-input" type="number" min="30" max="600" />
              </div>
            </div>

            <div class="form-group">
              <label class="form-label">System Prompt</label>
              <textarea
                v-model="form.systemPrompt"
                class="form-textarea"
                rows="8"
                placeholder="定义 Agent 的行为、工作方式和输出规范..."
              />
            </div>
          </div>

          <div v-if="agentValidationMessage" class="form-validation-tip">
            {{ agentValidationMessage }}
          </div>

          <div class="form-footer">
            <button type="button" class="btn-secondary" @click="cancelForm">取消</button>
            <button type="button" class="btn-primary" :disabled="!isAgentFormValid" @click="saveAgent">
              {{ isEditing ? '更新 Agent' : '创建 Agent' }}
            </button>
          </div>
        </div>
      </div>

      <div v-if="showHubInstallDialog" class="form-overlay" @click.self="closeHubInstallDialog">
        <div class="form-panel compact-panel">
          <div class="form-header">
            <div>
              <h3>从链接安装 Agent</h3>
              <p>支持 GitHub 仓库、owner/repo 以及原始 AGENT.md 链接。</p>
            </div>
            <button type="button" class="btn-close" @click="closeHubInstallDialog">×</button>
          </div>

          <div class="form-body">
            <div class="form-group">
              <label class="form-label">来源地址</label>
              <input
                v-model="hubInstallSource"
                class="form-input"
                placeholder="支持 GitHub 仓库、owner/repo、raw AGENT.md 链接"
              />
              <p class="hub-source-help">示例：`owner/repo`、`https://github.com/owner/repo`、`https://raw.githubusercontent.com/.../AGENT.md`</p>
            </div>
          </div>

          <div v-if="hubInstallValidationMessage" class="form-validation-tip">
            {{ hubInstallValidationMessage }}
          </div>

          <div class="form-footer">
            <button type="button" class="btn-secondary" @click="closeHubInstallDialog">取消</button>
            <button type="button" class="btn-primary" @click="installHubAgentFromSource" :disabled="!isHubInstallValid || isHubInstallingFromSource">
              {{ isHubInstallingFromSource ? '安装中...' : '开始安装' }}
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.agent-center-view {
  display: flex;
  flex-direction: column;
  gap: 18px;
  min-height: 100%;
  padding: 2px 0 8px;
}

.hero-panel,
.tab-shell,
.workspace-panel,
.agent-card,
.form-panel,
.state-panel,
.metric-chip {
  border: 1px solid color-mix(in srgb, var(--color-border) 84%, transparent);
  background:
    linear-gradient(180deg, color-mix(in srgb, var(--color-bg-secondary) 96%, white 4%) 0%, color-mix(in srgb, var(--color-bg-secondary) 92%, var(--color-primary-light) 8%) 100%);
  box-shadow: 0 16px 38px color-mix(in srgb, var(--color-shadow-rgb) 10%, transparent);
}

.hero-panel {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 18px;
  padding: 24px;
  border-radius: 28px;
}

.hero-main {
  max-width: 760px;
}

.hero-kicker {
  display: inline-flex;
  align-items: center;
  padding: 5px 10px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--color-primary) 12%, transparent);
  color: var(--color-primary);
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.view-title {
  margin-top: 10px;
  font-size: clamp(24px, 3vw, 34px);
  line-height: 1.16;
  color: var(--color-text);
}

.view-desc {
  margin-top: 10px;
  color: var(--color-text-secondary);
  font-size: 14px;
  line-height: 1.7;
}

.hero-metrics {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 18px;
}

.metric-chip {
  min-width: 132px;
  border-radius: 20px;
  padding: 14px 16px;
}

.metric-chip strong {
  display: block;
  color: var(--color-text);
  font-size: 24px;
  line-height: 1;
}

.metric-chip span {
  display: block;
  margin-top: 8px;
  color: var(--color-text-secondary);
  font-size: 12px;
}

.hero-actions,
.toolbar-group,
.agent-stats,
.chip-row,
.agent-actions,
.form-footer,
.state-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
}

.tab-shell {
  display: inline-flex;
  gap: 8px;
  padding: 8px;
  border-radius: 24px;
}

.tab-btn {
  min-width: 220px;
  padding: 14px 18px;
  border: 1px solid transparent;
  border-radius: 18px;
  background: transparent;
  color: var(--color-text-muted);
  text-align: left;
}

.tab-btn.active {
  color: var(--color-text);
  border-color: color-mix(in srgb, var(--color-primary) 24%, var(--color-border));
  background:
    linear-gradient(180deg, color-mix(in srgb, var(--color-primary-light) 68%, var(--color-bg-secondary) 32%) 0%, color-mix(in srgb, var(--color-bg-secondary) 96%, white 4%) 100%);
  box-shadow: 0 14px 28px color-mix(in srgb, var(--color-primary) 12%, transparent);
}

.tab-title {
  display: block;
  font-size: 14px;
  font-weight: 700;
}

.tab-desc {
  display: block;
  margin-top: 4px;
  font-size: 12px;
  color: var(--color-text-muted);
}

.workspace-panel {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 18px;
  border-radius: 28px;
}

.toolbar-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 14px;
}

.toolbar-group.grow {
  flex: 1 1 620px;
}

.search-input,
.toolbar-select,
.form-input,
.form-textarea {
  width: 100%;
  border-radius: 14px;
  border: 1px solid color-mix(in srgb, var(--color-border) 88%, transparent);
  background: color-mix(in srgb, var(--color-bg) 16%, var(--color-bg-secondary) 84%);
  color: var(--color-text);
}

.search-input,
.toolbar-select,
.form-input {
  height: 44px;
  padding: 0 14px;
}

.search-input {
  flex: 1 1 300px;
}

.toolbar-select {
  flex: 0 1 180px;
}

.form-textarea {
  padding: 12px 14px;
  min-height: 180px;
  resize: vertical;
  font-family: 'SFMono-Regular', 'Consolas', 'Liberation Mono', monospace;
}

.btn-primary,
.btn-secondary,
.btn-action {
  height: 42px;
  padding: 0 16px;
  border-radius: 14px;
  font-size: 13px;
  font-weight: 700;
}

.btn-primary {
  color: #fff;
  background: linear-gradient(135deg, var(--color-primary) 0%, var(--color-primary-hover) 100%);
  box-shadow: 0 10px 22px color-mix(in srgb, var(--color-primary) 22%, transparent);
}

.btn-secondary,
.btn-action {
  border: 1px solid color-mix(in srgb, var(--color-border) 88%, transparent);
  background: color-mix(in srgb, var(--color-bg) 14%, var(--color-bg-secondary) 86%);
  color: var(--color-text-secondary);
}

.btn-action.danger {
  border-color: color-mix(in srgb, var(--color-danger) 34%, var(--color-border));
  color: var(--color-danger);
}

.install-btn {
  min-width: 114px;
}

.agent-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 16px;
}

.agent-card {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 18px;
  border-radius: 24px;
}

.agent-card:hover {
  transform: translateY(-2px);
  border-color: color-mix(in srgb, var(--color-primary) 22%, var(--color-border));
  box-shadow: 0 18px 34px color-mix(in srgb, var(--color-primary) 12%, transparent);
}

.agent-card.disabled {
  opacity: 0.78;
}

.agent-card.installed {
  border-color: color-mix(in srgb, var(--color-success) 30%, var(--color-border));
}

.agent-card-top {
  display: flex;
  align-items: flex-start;
  gap: 14px;
}

.agent-icon {
  flex-shrink: 0;
  width: 48px;
  height: 48px;
  border-radius: 16px;
  display: grid;
  place-items: center;
  background: linear-gradient(135deg, color-mix(in srgb, var(--color-primary) 16%, transparent) 0%, color-mix(in srgb, var(--color-primary-light) 76%, white 24%) 100%);
  color: var(--color-primary);
}

.agent-main {
  min-width: 0;
  flex: 1;
}

.agent-title-row {
  display: flex;
  align-items: baseline;
  gap: 8px;
  flex-wrap: wrap;
}

.agent-name {
  font-size: 16px;
  color: var(--color-text);
}

.agent-category {
  display: inline-block;
  margin-top: 6px;
  color: var(--color-text-muted);
  font-size: 12px;
}

.source-badge,
.skill-chip,
.stat-chip,
.inline-note {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 6px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;
}

.source-builtin,
.hub-source-builtin {
  background: color-mix(in srgb, var(--color-primary) 12%, transparent);
  color: var(--color-primary);
}

.source-user,
.hub-source-user {
  background: color-mix(in srgb, var(--color-success) 12%, transparent);
  color: var(--color-success);
}

.hub-source-online {
  background: color-mix(in srgb, var(--color-warning) 15%, transparent);
  color: var(--color-warning);
}

.hub-source-preset {
  background: color-mix(in srgb, #8b5cf6 16%, transparent);
  color: #8b5cf6;
}

.skill-chip,
.stat-chip,
.inline-note {
  background: color-mix(in srgb, var(--color-bg) 14%, var(--color-bg-tertiary) 86%);
  color: var(--color-text-secondary);
}

.skill-chip.secondary {
  background: color-mix(in srgb, var(--color-primary) 8%, transparent);
  color: var(--color-primary);
}

.skill-chip.more,
.stat-chip.success {
  color: var(--color-primary);
}

.stat-chip.enabled {
  color: var(--color-success);
}

.stat-chip.disabled {
  color: var(--color-warning);
}

.agent-desc {
  color: var(--color-text-secondary);
  font-size: 13px;
  line-height: 1.72;
}

.agent-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  margin-top: auto;
}

.footer-note {
  color: var(--color-text-muted);
  font-size: 12px;
}

.toggle-switch-sm {
  position: relative;
  flex-shrink: 0;
  width: 42px;
  height: 24px;
}

.toggle-switch-sm input {
  opacity: 0;
  width: 0;
  height: 0;
}

.toggle-slider-sm {
  position: absolute;
  inset: 0;
  border-radius: 999px;
  background: color-mix(in srgb, var(--color-text-muted) 38%, transparent);
  transition: all var(--transition-smooth);
}

.toggle-slider-sm::before {
  content: '';
  position: absolute;
  top: 3px;
  left: 3px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 4px 10px rgba(0, 0, 0, 0.16);
  transition: transform var(--transition-smooth);
}

.toggle-switch-sm input:checked + .toggle-slider-sm {
  background: linear-gradient(135deg, var(--color-primary) 0%, var(--color-primary-hover) 100%);
}

.toggle-switch-sm input:checked + .toggle-slider-sm::before {
  transform: translateX(18px);
}

.state-panel {
  padding: 46px 24px;
  border-radius: 24px;
  text-align: center;
}

.state-title {
  color: var(--color-text);
  font-size: 18px;
  font-weight: 700;
}

.state-desc {
  max-width: 620px;
  margin: 10px auto 0;
  color: var(--color-text-secondary);
  font-size: 14px;
  line-height: 1.7;
}

.empty-panel .state-actions {
  justify-content: center;
  margin-top: 18px;
}

.form-overlay {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background: var(--color-overlay);
  backdrop-filter: blur(12px);
  z-index: 1000;
}

.form-panel {
  --dialog-width: 720px;
  --dialog-height: min(80vh, 780px);
  --dialog-min-height: 520px;
  width: min(680px, 100%);
  max-height: min(88vh, 960px);
  border-radius: 28px;
  overflow: hidden;
}

.compact-panel {
  --dialog-width: 560px;
  --dialog-height: min(54vh, 360px);
  --dialog-min-height: 260px;
  width: min(560px, 100%);
}

.form-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding: 22px 24px 12px;
}

.form-header h3 {
  font-size: 20px;
  color: var(--color-text);
}

.form-header p {
  margin-top: 6px;
  color: var(--color-text-secondary);
  font-size: 13px;
  line-height: 1.6;
}

.btn-close {
  width: 34px;
  height: 34px;
  border-radius: 12px;
  background: color-mix(in srgb, var(--color-bg) 16%, var(--color-bg-secondary) 84%);
  color: var(--color-text-secondary);
  font-size: 22px;
  line-height: 1;
}

.form-body {
  min-height: 0;
  padding: 6px 24px 0;
  display: flex;
  flex-direction: column;
  gap: 14px;
  overflow-y: auto;
}

.form-row {
  display: flex;
  gap: 14px;
}

.flex-1 {
  flex: 1;
}

.compact-field {
  width: 180px;
  flex: 0 0 auto;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.form-label {
  font-size: 13px;
  font-weight: 700;
  color: var(--color-text);
}

.form-label .hint {
  font-weight: 500;
  color: var(--color-text-muted);
}

.icon-picker {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.icon-option {
  width: 38px;
  height: 38px;
  border-radius: 12px;
  background: color-mix(in srgb, var(--color-bg) 14%, var(--color-bg-secondary) 86%);
  border: 1px solid transparent;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--color-text-secondary);
}

.icon-option.active {
  border-color: color-mix(in srgb, var(--color-primary) 30%, var(--color-border));
  background: color-mix(in srgb, var(--color-primary-light) 68%, var(--color-bg-secondary) 32%);
  color: var(--color-primary);
}

.form-footer {
  justify-content: flex-end;
  flex-wrap: wrap;
  padding: 20px 24px 24px;
}

.hub-source-help {
  color: var(--color-text-muted);
  font-size: 12px;
  line-height: 1.6;
}

.panel-swap-enter-active,
.panel-swap-leave-active {
  transition: opacity 0.24s ease, transform 0.24s ease;
}

.panel-swap-enter-from,
.panel-swap-leave-to {
  opacity: 0;
  transform: translateY(12px) scale(0.985);
}

@media (max-width: 840px) {
  .tab-shell {
    display: grid;
    grid-template-columns: 1fr;
  }

  .tab-btn {
    min-width: 0;
  }
}

@media (max-width: 760px) {
  .hero-panel,
  .tab-shell,
  .workspace-panel,
  .agent-card,
  .form-panel,
  .state-panel,
  .metric-chip {
    border-radius: 22px;
  }

  .hero-panel,
  .workspace-panel,
  .form-body,
  .form-footer,
  .form-header {
    padding-left: 18px;
    padding-right: 18px;
  }

  .form-row {
    flex-direction: column;
  }

  .compact-field {
    width: 100%;
  }

  .toolbar-group,
  .toolbar-group.grow,
  .hero-actions {
    width: 100%;
  }

  .hero-actions > *,
  .toolbar-group > * {
    flex: 1;
  }

  .agent-footer {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
