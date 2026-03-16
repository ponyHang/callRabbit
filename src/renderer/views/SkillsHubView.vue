<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useToast } from '../composables/useToast'
import UiNativeSelect from '../components/common/UiNativeSelect.vue'

const toast = useToast()

interface SkillPackage {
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
  source?: 'online' | 'builtin' | 'user' | 'preset'
  systemPrompt?: string
}

const packages = ref<SkillPackage[]>([])
const isLoading = ref(false)
const searchQuery = ref('')
const selectedCategory = ref('')
const selectedSource = ref('')
const installingIds = ref<Set<string>>(new Set())

const showCreateDialog = ref(false)
const createForm = ref({
  name: '',
  description: '',
  systemPrompt: ''
})
const isCreating = ref(false)
const showImportDialog = ref(false)
const importSource = ref('')
const isInstallingFromSource = ref(false)
const expandedPackageIds = ref<Set<string>>(new Set())

const categories = computed(() => {
  const cats = new Set<string>()
  packages.value.forEach(p => { if (p.category) cats.add(p.category) })
  return Array.from(cats).sort()
})

const sourceOptions = [
  { value: '', label: '全部来源' },
  { value: 'builtin', label: '内置' },
  { value: 'user', label: '自建' },
  { value: 'preset', label: '推荐' },
  { value: 'online', label: '在线' }
]

const categoryOptions = computed(() => ([
  { value: '', label: '全部分类' },
  ...categories.value.map(cat => ({ value: cat, label: cat }))
]))

const filteredPackages = computed(() => {
  let result = packages.value
  if (searchQuery.value) {
    const q = searchQuery.value.toLowerCase()
    result = result.filter(p =>
      p.name.toLowerCase().includes(q) ||
      p.description.toLowerCase().includes(q) ||
      p.tags.some(t => t.toLowerCase().includes(q))
    )
  }
  if (selectedCategory.value) {
    result = result.filter(p => p.category === selectedCategory.value)
  }
  if (selectedSource.value) {
    result = result.filter(p => p.source === selectedSource.value)
  }
  return result
})

function sourceLabel(source?: string): string {
  switch (source) {
    case 'builtin': return '内置'
    case 'user': return '自建'
    case 'online': return '在线'
    case 'preset': return '推荐'
    default: return '在线'
  }
}

function sourceBadgeClass(source?: string): string {
  switch (source) {
    case 'builtin': return 'source-builtin'
    case 'user': return 'source-user'
    case 'online': return 'source-online'
    case 'preset': return 'source-preset'
    default: return 'source-online'
  }
}

function packageKey(pkg: SkillPackage): string {
  return pkg.dirName || pkg.id
}

function isPackageExpanded(pkg: SkillPackage): boolean {
  return expandedPackageIds.value.has(packageKey(pkg))
}

function togglePackageExpanded(pkg: SkillPackage): void {
  const key = packageKey(pkg)
  const next = new Set(expandedPackageIds.value)
  if (next.has(key)) next.delete(key)
  else next.add(key)
  expandedPackageIds.value = next
}

async function loadPackages() {
  isLoading.value = true
  try {
    const result = await window.api.skillHubListAll()
    packages.value = result ?? []
  } catch (e) {
    console.error('Failed to load skill hub:', e)
    toast.error('加载技能中心失败，请检查网络')
  } finally {
    isLoading.value = false
  }
}

async function installPackage(pkg: SkillPackage) {
  const installKey = pkg.dirName || pkg.id
  installingIds.value.add(installKey)
  installingIds.value = new Set(installingIds.value)
  try {
    const result = await window.api.skillHubInstall(pkg)
    if (result.success) {
      toast.success(result.message)
      await loadPackages()
    } else {
      toast.error(result.message)
    }
  } catch (e: any) {
    toast.error(e.message || '安装失败')
  } finally {
    installingIds.value.delete(installKey)
    installingIds.value = new Set(installingIds.value)
  }
}

async function uninstallPackage(pkg: SkillPackage) {
  try {
    const result = await window.api.skillHubUninstall(pkg.dirName || pkg.id)
    if (result.success) {
      toast.success(result.message)
      await loadPackages()
    } else {
      toast.error(result.message)
    }
  } catch (e: any) {
    toast.error(e.message || '卸载失败')
  }
}

function openCreateDialog() {
  createForm.value = { name: '', description: '', systemPrompt: '' }
  showCreateDialog.value = true
}

function closeCreateDialog() {
  showCreateDialog.value = false
}

function openImportDialog() {
  importSource.value = ''
  showImportDialog.value = true
}

function closeImportDialog() {
  showImportDialog.value = false
}

async function handleCreateSkill() {
  const { name, description, systemPrompt } = createForm.value
  if (!name.trim()) {
    toast.error('请输入技能名称')
    return
  }
  if (!description.trim()) {
    toast.error('请输入技能描述')
    return
  }

  isCreating.value = true
  try {
    const result = await window.api.skillCreate(name.trim(), description.trim(), systemPrompt.trim())
    if (result) {
      toast.success(`已创建技能: ${name}`)
      showCreateDialog.value = false
      await loadPackages()
    } else {
      toast.error('创建技能失败')
    }
  } catch (e: any) {
    toast.error(e.message || '创建技能失败')
  } finally {
    isCreating.value = false
  }
}

async function handleInstallFromSource() {
  const source = importSource.value.trim()
  if (!source) {
    toast.error('请输入安装命令、GitHub 链接或本地路径')
    return
  }

  isInstallingFromSource.value = true
  try {
    const result = await window.api.skillHubInstallFromSource(source)
    if (result.success) {
      toast.success(result.message)
      showImportDialog.value = false
      await loadPackages()
    } else {
      toast.error(result.message)
    }
  } catch (e: any) {
    toast.error(e.message || '从来源安装技能失败')
  } finally {
    isInstallingFromSource.value = false
  }
}

function handlePageRefresh() {
  loadPackages()
}

onMounted(() => {
  loadPackages()
  window.addEventListener('page-refresh', handlePageRefresh)
})

onUnmounted(() => {
  window.removeEventListener('page-refresh', handlePageRefresh)
})
</script>

<template>
  <div class="skills-hub-view">
    <section class="hero-panel">
      <div class="hero-copy">
        <span class="hero-kicker">Skills Hub</span>
        <h1 class="hero-title">发现、导入与安装技能</h1>
        <p class="hero-desc">把在线技能、推荐技能、自建技能与内置技能汇聚到统一卡片视图里，筛选和安装都更轻松。</p>
      </div>

      <div class="hero-metrics">
        <article class="metric-card">
          <span class="metric-label">技能包总数</span>
          <strong class="metric-value">{{ packages.length }}</strong>
          <span class="metric-desc">已汇聚的本地与远程能力包</span>
        </article>
        <article class="metric-card">
          <span class="metric-label">已安装</span>
          <strong class="metric-value">{{ packages.filter(pkg => pkg.installed).length }}</strong>
          <span class="metric-desc">可以立即被 Agent 调用</span>
        </article>
        <article class="metric-card">
          <span class="metric-label">当前结果</span>
          <strong class="metric-value">{{ filteredPackages.length }}</strong>
          <span class="metric-desc">匹配筛选条件的技能包</span>
        </article>
      </div>
    </section>

    <section class="toolbar-panel">
      <div class="toolbar-filters">
        <input
          v-model="searchQuery"
          class="search-input"
          type="text"
          placeholder="搜索技能包、描述或标签..."
        />
        <UiNativeSelect
          v-model="selectedSource"
          class="toolbar-select"
          :options="sourceOptions"
          min-width="180px"
        />
        <UiNativeSelect
          v-model="selectedCategory"
          class="toolbar-select"
          :options="categoryOptions"
          min-width="180px"
        />
      </div>

      <div class="toolbar-actions">
        <button type="button" class="btn-secondary" @click="openCreateDialog">创建技能</button>
        <button type="button" class="btn-secondary" @click="openImportDialog">链接安装</button>
        <button type="button" class="btn-primary" @click="loadPackages" :disabled="isLoading">刷新列表</button>
      </div>
    </section>

    <div v-if="isLoading" class="state-panel">
      <div class="state-title">正在同步技能中心...</div>
      <p class="state-desc">系统正在拉取并整理内置、自建、推荐与在线技能包。</p>
    </div>

    <div v-else-if="filteredPackages.length === 0" class="state-panel empty-panel">
      <div class="state-title">没有找到匹配的技能包</div>
      <p class="state-desc">
        {{ packages.length === 0 ? '当前没有可展示的技能包，请稍后刷新或检查网络连接。' : '试试清空搜索关键词，或者切换来源与分类筛选。' }}
      </p>
      <div class="state-actions">
        <button type="button" class="btn-secondary" @click="openImportDialog">从链接安装</button>
        <button type="button" class="btn-primary" @click="loadPackages">重新加载</button>
      </div>
    </div>

    <div v-else class="package-grid">
      <article
        v-for="pkg in filteredPackages"
        :key="pkg.id"
        class="package-card"
        :class="{ installed: pkg.installed }"
      >
        <div class="package-card-top">
          <div class="package-avatar">{{ pkg.name.trim().charAt(0).toUpperCase() || 'S' }}</div>

          <div class="package-heading">
            <div class="package-title-row">
              <h3 class="package-name">{{ pkg.name }}</h3>
              <span class="package-version">v{{ pkg.version }}</span>
            </div>
            <div class="package-badges">
              <span class="source-badge" :class="sourceBadgeClass(pkg.source)">{{ sourceLabel(pkg.source) }}</span>
              <span v-if="pkg.category" class="info-chip">{{ pkg.category }}</span>
              <span v-if="pkg.installed" class="status-chip">已安装</span>
            </div>
          </div>
        </div>

        <p class="package-desc" :class="{ 'package-desc--expanded': isPackageExpanded(pkg) }">
          {{ pkg.description }}
        </p>

        <div class="package-summary-row">
          <div class="package-inline-meta">
            <span class="info-chip subtle">{{ pkg.author || '未知作者' }}</span>
            <span class="info-chip subtle">{{ pkg.tags?.length || 0 }} 个标签</span>
          </div>
          <button
            v-if="(pkg.tags && pkg.tags.length > 0) || pkg.description.length > 72"
            type="button"
            class="package-expand-toggle"
            @click="togglePackageExpanded(pkg)"
          >
            {{ isPackageExpanded(pkg) ? '收起详情' : '展开详情' }}
          </button>
        </div>

        <Transition name="package-expand">
          <div v-if="isPackageExpanded(pkg)" class="package-expand">
            <div class="package-tags" v-if="pkg.tags && pkg.tags.length > 0">
              <span v-for="tag in pkg.tags" :key="tag" class="tag-chip">{{ tag }}</span>
            </div>

            <div class="package-meta">
              <span>{{ pkg.author }}</span>
              <span>{{ pkg.source === 'builtin' ? '系统维护' : pkg.source === 'user' ? '本地维护' : '可安装来源' }}</span>
            </div>
          </div>
        </Transition>

        <div class="package-actions">
          <template v-if="pkg.source === 'online' || pkg.source === 'preset'">
            <button
              v-if="pkg.installed"
              type="button"
              class="btn-danger"
              @click="uninstallPackage(pkg)"
            >
              卸载
            </button>
            <button
              v-else
              type="button"
              class="btn-primary"
              :disabled="installingIds.has(pkg.dirName || pkg.id)"
              @click="installPackage(pkg)"
            >
              {{ installingIds.has(pkg.dirName || pkg.id) ? '安装中...' : '安装技能' }}
            </button>
          </template>
          <template v-else>
            <span class="inline-note">{{ pkg.source === 'builtin' ? '内置技能，已随系统提供' : '自建技能，可在本地继续维护' }}</span>
          </template>
        </div>
      </article>
    </div>

    <Teleport to="body">
      <div v-if="showCreateDialog" class="dialog-overlay" @click.self="closeCreateDialog">
        <div class="dialog-panel">
          <div class="dialog-header">
            <div>
              <h3>创建新技能</h3>
              <p>快速生成一个新的本地技能模板。</p>
            </div>
            <button type="button" class="dialog-close" @click="closeCreateDialog">×</button>
          </div>
          <div class="dialog-body">
            <div class="form-group">
              <label class="form-label">技能名称 <span class="required">*</span></label>
              <input v-model="createForm.name" type="text" placeholder="例如：翻译助手" class="form-input" />
            </div>
            <div class="form-group">
              <label class="form-label">技能描述 <span class="required">*</span></label>
              <input v-model="createForm.description" type="text" placeholder="简要描述技能的功能" class="form-input" />
            </div>
            <div class="form-group">
              <label class="form-label">System Prompt</label>
              <textarea
                v-model="createForm.systemPrompt"
                placeholder="定义该技能的系统提示词，描述 AI 在使用该技能时应该如何行动..."
                class="form-textarea"
                rows="6"
              />
            </div>
          </div>
          <div class="dialog-footer">
            <button type="button" class="btn-secondary" @click="closeCreateDialog">取消</button>
            <button type="button" class="btn-primary" @click="handleCreateSkill" :disabled="isCreating">
              {{ isCreating ? '创建中...' : '创建技能' }}
            </button>
          </div>
        </div>
      </div>
    </Teleport>

    <Teleport to="body">
      <div v-if="showImportDialog" class="dialog-overlay" @click.self="closeImportDialog">
        <div class="dialog-panel compact">
          <div class="dialog-header">
            <div>
              <h3>从来源安装技能</h3>
              <p>支持安装命令、GitHub 仓库 / 子目录、raw SKILL.md、本地文件夹、本地 SKILL.md 与 file://。</p>
            </div>
            <button type="button" class="dialog-close" @click="closeImportDialog">×</button>
          </div>
          <div class="dialog-body">
            <div class="form-group">
                <label class="form-label">来源或命令 <span class="required">*</span></label>
              <input
                v-model="importSource"
                type="text"
                placeholder="支持 npx skills add ...、GitHub 仓库、本地路径或 raw SKILL.md"
                class="form-input"
              />
              <p class="source-help">示例：`npx skills add https://github.com/openclaw/skills --skill wechat-publisher`、`owner/repo/path`、`C:\skills\my-skill`、`https://raw.githubusercontent.com/.../SKILL.md`</p>
            </div>
          </div>
          <div class="dialog-footer">
            <button type="button" class="btn-secondary" @click="closeImportDialog">取消</button>
            <button type="button" class="btn-primary" @click="handleInstallFromSource" :disabled="isInstallingFromSource">
              {{ isInstallingFromSource ? '安装中...' : '开始安装' }}
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.skills-hub-view {
  display: flex;
  flex-direction: column;
  gap: 18px;
  min-height: 100%;
  width: 100%;
}

.hero-panel,
.toolbar-panel,
.metric-card,
.package-card,
.state-panel,
.dialog-panel {
  position: relative;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--color-border) 76%, transparent);
  background:
    linear-gradient(180deg, color-mix(in srgb, var(--color-bg-secondary) 97%, white 3%) 0%, color-mix(in srgb, var(--color-bg-secondary) 92%, var(--color-primary-light) 8%) 100%);
  box-shadow:
    inset 0 1px 0 color-mix(in srgb, white 68%, transparent),
    0 18px 40px color-mix(in srgb, var(--color-shadow-rgb) 11%, transparent);
}

.hero-panel {
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(260px, 1fr);
  gap: 16px;
  border-radius: 28px;
  padding: 24px;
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

.hero-title {
  margin-top: 10px;
  font-size: clamp(24px, 3vw, 34px);
  line-height: 1.16;
  color: var(--color-text);
}

.hero-desc {
  margin-top: 10px;
  color: var(--color-text-secondary);
  font-size: 14px;
  line-height: 1.7;
}

.hero-metrics {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

.metric-card {
  border-radius: 22px;
  padding: 16px 18px;
}

.metric-label {
  display: block;
  color: var(--color-text-muted);
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.metric-value {
  display: block;
  margin-top: 10px;
  color: var(--color-text);
  font-size: 30px;
  line-height: 1;
}

.metric-desc {
  display: block;
  margin-top: 8px;
  color: var(--color-text-secondary);
  font-size: 12px;
  line-height: 1.6;
}

.toolbar-panel {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 18px;
  border-radius: 26px;
}

.toolbar-filters,
.toolbar-actions,
.package-badges,
.package-meta,
.package-actions,
.package-tags,
.state-actions,
.dialog-footer {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
}

.toolbar-filters {
  flex: 1 1 620px;
}

.toolbar-actions {
  justify-content: flex-end;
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

.form-textarea {
  padding: 12px 14px;
  min-height: 140px;
  resize: vertical;
  font-family: 'SFMono-Regular', 'Consolas', 'Liberation Mono', monospace;
}

.search-input {
  flex: 1 1 300px;
}

.toolbar-select {
  flex: 0 1 180px;
}

.btn-primary,
.btn-secondary,
.btn-danger {
  height: 42px;
  padding: 0 16px;
  border-radius: 14px;
  font-size: 13px;
  font-weight: 700;
  transition:
    transform 0.18s ease,
    box-shadow 0.18s ease,
    opacity 0.18s ease;
}

.btn-primary:hover,
.btn-secondary:hover,
.btn-danger:hover {
  transform: translateY(-1px);
}

.btn-primary {
  color: #fff;
  background: linear-gradient(135deg, var(--color-primary) 0%, var(--color-primary-hover) 100%);
  box-shadow: 0 10px 22px color-mix(in srgb, var(--color-primary) 22%, transparent);
}

.btn-secondary,
.btn-danger {
  border: 1px solid color-mix(in srgb, var(--color-border) 88%, transparent);
  background: color-mix(in srgb, var(--color-bg) 14%, var(--color-bg-secondary) 86%);
  color: var(--color-text-secondary);
}

.btn-danger {
  border-color: color-mix(in srgb, var(--color-danger) 35%, var(--color-border));
  color: var(--color-danger);
}

.package-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 18px;
}

.package-card {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 18px;
  border-radius: 26px;
  background:
    linear-gradient(180deg, rgba(255, 255, 255, 0.9) 0%, rgba(246, 249, 255, 0.88) 100%);
}

.package-card:hover {
  transform: translateY(-2px);
  border-color: color-mix(in srgb, var(--color-primary) 22%, var(--color-border));
  box-shadow: 0 20px 38px color-mix(in srgb, var(--color-primary) 12%, transparent);
}

.package-card.installed {
  border-color: color-mix(in srgb, var(--color-success) 30%, var(--color-border));
}

.package-card-top {
  display: flex;
  align-items: flex-start;
  gap: 14px;
}

.package-avatar {
  flex-shrink: 0;
  width: 46px;
  height: 46px;
  border-radius: 16px;
  display: grid;
  place-items: center;
  background: linear-gradient(135deg, color-mix(in srgb, var(--color-primary) 16%, transparent) 0%, color-mix(in srgb, var(--color-primary-light) 76%, white 24%) 100%);
  color: var(--color-primary);
  font-size: 18px;
  font-weight: 800;
}

.package-heading {
  min-width: 0;
  flex: 1;
}

.package-title-row {
  display: flex;
  align-items: baseline;
  gap: 8px;
  flex-wrap: wrap;
}

.package-name {
  margin: 0;
  font-size: 16px;
  color: var(--color-text);
}

.package-version {
  color: var(--color-text-muted);
  font-size: 12px;
}

.source-badge,
.info-chip,
.status-chip,
.tag-chip,
.inline-note {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 6px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;
}

.info-chip,
.tag-chip,
.inline-note {
  background: color-mix(in srgb, var(--color-bg) 14%, var(--color-bg-tertiary) 86%);
  color: var(--color-text-secondary);
}

.info-chip.subtle {
  background: rgba(242, 246, 253, 0.92);
}

.tag-chip.more {
  color: var(--color-primary);
}

.status-chip {
  background: color-mix(in srgb, var(--color-success) 12%, transparent);
  color: var(--color-success);
}

.source-builtin {
  background: color-mix(in srgb, var(--color-primary) 12%, transparent);
  color: var(--color-primary);
}

.source-user {
  background: color-mix(in srgb, var(--color-success) 12%, transparent);
  color: var(--color-success);
}

.source-online {
  background: color-mix(in srgb, var(--color-warning) 15%, transparent);
  color: var(--color-warning);
}

.source-preset {
  background: color-mix(in srgb, #8b5cf6 16%, transparent);
  color: #8b5cf6;
}

.package-desc {
  color: var(--color-text-secondary);
  font-size: 13px;
  line-height: 1.72;
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.package-desc--expanded {
  display: block;
  overflow: visible;
}

.package-summary-row,
.package-inline-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
}

.package-summary-row {
  justify-content: space-between;
}

.package-expand-toggle {
  border: none;
  padding: 0;
  background: transparent;
  color: var(--color-primary);
  font-size: 13px;
  font-weight: 700;
}

.package-expand {
  display: grid;
  gap: 12px;
  margin-top: -4px;
}

.package-meta {
  justify-content: space-between;
  color: var(--color-text-muted);
  font-size: 12px;
  padding-top: 2px;
}

.package-actions {
  justify-content: space-between;
  margin-top: auto;
  padding-top: 4px;
}

.inline-note {
  justify-content: flex-start;
  text-align: left;
  font-weight: 600;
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

.dialog-overlay {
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

.dialog-panel {
  width: min(640px, 100%);
  border-radius: 28px;
  overflow: hidden;
}

.dialog-panel.compact {
  width: min(560px, 100%);
}

.dialog-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding: 22px 24px 12px;
}

.dialog-header h3 {
  font-size: 20px;
  color: var(--color-text);
}

.dialog-header p {
  margin-top: 6px;
  color: var(--color-text-secondary);
  font-size: 13px;
  line-height: 1.6;
}

.dialog-close {
  width: 34px;
  height: 34px;
  border-radius: 12px;
  background: color-mix(in srgb, var(--color-bg) 16%, var(--color-bg-secondary) 84%);
  color: var(--color-text-secondary);
  font-size: 22px;
  line-height: 1;
}

.dialog-body {
  padding: 6px 24px 0;
}

.form-group + .form-group {
  margin-top: 14px;
}

.form-label {
  display: block;
  margin-bottom: 8px;
  font-size: 13px;
  font-weight: 700;
  color: var(--color-text);
}

.required {
  color: var(--color-danger);
}

.source-help {
  margin-top: 8px;
  color: var(--color-text-muted);
  font-size: 12px;
  line-height: 1.6;
}

.dialog-footer {
  justify-content: flex-end;
  padding: 20px 24px 24px;
}

.package-expand-enter-active,
.package-expand-leave-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
}

.package-expand-enter-from,
.package-expand-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}

@media (max-width: 1080px) {
  .hero-panel {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 760px) {
  .hero-panel,
  .toolbar-panel,
  .package-card,
  .state-panel,
  .dialog-panel {
    border-radius: 22px;
  }

  .hero-panel,
  .toolbar-panel,
  .package-card,
  .dialog-body,
  .dialog-footer,
  .dialog-header {
    padding-left: 18px;
    padding-right: 18px;
  }

  .hero-metrics {
    grid-template-columns: 1fr;
  }

  .toolbar-filters,
  .toolbar-actions {
    width: 100%;
  }

  .toolbar-actions {
    justify-content: stretch;
  }

  .toolbar-actions > * {
    flex: 1;
  }

  .package-meta,
  .package-actions {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
