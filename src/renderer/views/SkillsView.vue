<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useToast } from '../composables/useToast'
import UiDisclosurePanel from '../components/common/UiDisclosurePanel.vue'

const toast = useToast()
const route = useRoute()
const router = useRouter()

type DetailSectionKey = 'tools' | 'prompt' | 'paths'

interface Skill {
  id: string
  dirName: string
  manifest: {
    name: string
    version: string
    description: string
    tools: Array<{
      name: string
      description: string
      category: string
    }>
    systemPrompt?: string
  }
  isEnabled: boolean
  isBuiltin: boolean
  loadedAt: number
  manifestPath?: string
  basePath?: string
}

const skills = ref<Skill[]>([])
const isLoading = ref(false)
const isQuickInstalling = ref(false)
const selectedSkillId = ref('')
const quickInstallInput = ref('')
const showQuickExamples = ref(false)
const isSkillListExpanded = ref(false)
const isToolListExpanded = ref(false)
const isPromptExpanded = ref(false)
const detailSections = reactive<Record<DetailSectionKey, boolean>>({
  tools: true,
  prompt: false,
  paths: false
})

const SKILL_PREVIEW_COUNT = 4
const TOOL_PREVIEW_COUNT = 3
const PROMPT_PREVIEW_LENGTH = 420

const quickExamples = [
  'npx skills add https://github.com/openclaw/skills --skill wechat-publisher',
  'npx skills add https://github.com/openai/skills --path skills/.curated/spreadsheets',
  'openai/skills/skills/.curated/slides',
  'https://github.com/openclaw/skills/tree/main/skills/0731coderlee-sudo/wechat-publisher',
  'C:\\skills\\my-skill',
  'C:\\skills\\my-skill\\SKILL.md'
]

const activeSkill = computed(() => {
  if (!skills.value.length) return null
  return skills.value.find(skill => skill.id === selectedSkillId.value) ?? skills.value[0]
})

const enabledSkillsCount = computed(() => skills.value.filter(skill => skill.isEnabled).length)
const builtinSkillsCount = computed(() => skills.value.filter(skill => skill.isBuiltin).length)
const customSkillsCount = computed(() => skills.value.filter(skill => !skill.isBuiltin).length)
const shouldShowSkillListToggle = computed(() => skills.value.length > SKILL_PREVIEW_COUNT)
const visibleSkills = computed(() => {
  if (isSkillListExpanded.value || skills.value.length <= SKILL_PREVIEW_COUNT) {
    return skills.value
  }

  const preview = skills.value.slice(0, SKILL_PREVIEW_COUNT)
  const current = activeSkill.value
  if (!current || preview.some(skill => skill.id === current.id)) {
    return preview
  }

  return [...preview.slice(0, SKILL_PREVIEW_COUNT - 1), current]
})
const hiddenSkillCount = computed(() => Math.max(0, skills.value.length - visibleSkills.value.length))
const visibleTools = computed(() => {
  const tools = activeSkill.value?.manifest.tools ?? []
  if (isToolListExpanded.value || tools.length <= TOOL_PREVIEW_COUNT) {
    return tools
  }
  return tools.slice(0, TOOL_PREVIEW_COUNT)
})
const hiddenToolCount = computed(() => {
  const total = activeSkill.value?.manifest.tools.length ?? 0
  return Math.max(0, total - visibleTools.value.length)
})
const promptText = computed(() => activeSkill.value?.manifest.systemPrompt?.trim() || '')
const hasLongPrompt = computed(() => promptText.value.length > PROMPT_PREVIEW_LENGTH)
const displayPrompt = computed(() => {
  if (!promptText.value) {
    return '当前未配置 System Prompt。'
  }

  if (isPromptExpanded.value || promptText.value.length <= PROMPT_PREVIEW_LENGTH) {
    return promptText.value
  }

  return `${promptText.value.slice(0, PROMPT_PREVIEW_LENGTH)}\n\n...[点击展开查看更多]`
})

async function loadSkills() {
  isLoading.value = true
  try {
    const result = await window.api.skillList()
    skills.value = result
    selectedSkillId.value = result.find(skill => skill.id === selectedSkillId.value)?.id || result[0]?.id || ''
  } catch (error) {
    console.error('Failed to load skills:', error)
    toast.error('加载技能列表失败')
  } finally {
    isLoading.value = false
  }
}

async function toggleSkill(skill: Skill) {
  try {
    if (skill.isEnabled) {
      await window.api.skillDisable(skill.id)
      skill.isEnabled = false
      toast.success(`已停用技能：${skill.manifest.name}`)
    } else {
      await window.api.skillEnable(skill.id)
      skill.isEnabled = true
      toast.success(`已启用技能：${skill.manifest.name}`)
    }
  } catch (error) {
    console.error('Failed to toggle skill:', error)
    toast.error('切换技能状态失败')
  }
}

async function reloadSkills() {
  try {
    await window.api.skillReload()
    await loadSkills()
    toast.success('技能已重新加载')
  } catch (error) {
    console.error('Failed to reload skills:', error)
    toast.error('重新加载技能失败')
  }
}

async function importFile() {
  try {
    const result = await window.api.skillImportFile()
    if (!result) return
    await loadSkills()
    selectedSkillId.value = result.id
    toast.success(`已导入技能：${result.manifest.name}`)
  } catch (error: any) {
    console.error('Failed to import skill file:', error)
    toast.error(error?.message || '导入技能文件失败')
  }
}

async function importFolder() {
  try {
    const result = await window.api.skillImportFolder()
    if (!result) return
    await loadSkills()
    selectedSkillId.value = result.id
    toast.success(`已导入技能：${result.manifest.name}`)
  } catch (error: any) {
    console.error('Failed to import skill folder:', error)
    toast.error(error?.message || '导入技能文件夹失败')
  }
}

async function handleQuickInstall() {
  const input = quickInstallInput.value.trim()
  if (!input) {
    toast.error('请输入安装命令、GitHub 链接或本地路径')
    return
  }

  isQuickInstalling.value = true
  try {
    const result = await window.api.skillHubInstallFromSource(input)
    if (!result.success) {
      toast.error(result.message)
      return
    }

    await loadSkills()
    quickInstallInput.value = ''
    toast.success(result.message)
  } catch (error: any) {
    console.error('Failed to quick install skill:', error)
    toast.error(error?.message || '技能安装失败')
  } finally {
    isQuickInstalling.value = false
  }
}

async function openHubTab() {
  await router.replace({
    path: '/skills',
    query: {
      ...route.query,
      tab: 'hub'
    }
  })
}

function selectSkill(skillId: string) {
  selectedSkillId.value = skillId
}

function skillInitial(name: string): string {
  return name.trim().charAt(0).toUpperCase() || 'S'
}

function formatLoadedAt(timestamp: number): string {
  return new Date(timestamp).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  })
}

function categoryLabel(category: string): string {
  const labels: Record<string, string> = {
    browser: '浏览器',
    messaging: '消息',
    file: '文件',
    system: '系统',
    memory: '记忆',
    custom: '自定义'
  }
  return labels[category] || category
}

watch(
  () => activeSkill.value?.id,
  () => {
    isToolListExpanded.value = false
    isPromptExpanded.value = false
  }
)

onMounted(loadSkills)
</script>

<template>
  <div class="skills-view">
    <section class="top-grid">
      <article class="skills-intro-panel">
        <div class="panel-kicker">Installed Skills</div>
        <h2 class="panel-title">已安装技能</h2>
        <p class="panel-desc">
          新装技能会立即进入 GoRabbit 当前运行时，并在聊天中按任务语义自动匹配。
          如果 skill 声明了可执行工具，系统会优先调用；如果只有 SKILL.md 说明，也会按说明读取并利用它完成任务。
        </p>

        <div class="metric-row">
          <article class="skills-metric-card">
            <span class="metric-label">总数</span>
            <strong class="metric-value">{{ skills.length }}</strong>
          </article>
          <article class="skills-metric-card">
            <span class="metric-label">已启用</span>
            <strong class="metric-value">{{ enabledSkillsCount }}</strong>
          </article>
          <article class="skills-metric-card">
            <span class="metric-label">用户技能</span>
            <strong class="metric-value">{{ customSkillsCount }}</strong>
          </article>
          <article class="skills-metric-card">
            <span class="metric-label">内置技能</span>
            <strong class="metric-value">{{ builtinSkillsCount }}</strong>
          </article>
        </div>

        <div class="hero-actions">
          <button type="button" class="skills-btn skills-btn--secondary" @click="importFile">导入文件</button>
          <button type="button" class="skills-btn skills-btn--secondary" @click="importFolder">导入文件夹</button>
          <button type="button" class="skills-btn skills-btn--secondary" @click="openHubTab">打开技能中心</button>
          <button type="button" class="skills-btn skills-btn--primary" @click="reloadSkills">重新加载</button>
        </div>
      </article>

      <article class="skills-command-panel">
        <div class="panel-head command-panel-head">
          <div class="command-head-copy">
            <div class="panel-kicker">Command Install</div>
            <h3 class="compact-title">命令式安装</h3>
            <p class="compact-desc">
              支持 `npx skills add ...`、`npx skillstore add ...`、`owner/repo`、GitHub 子目录、raw `SKILL.md`、本地目录与本地文件。
            </p>
          </div>

          <button
            type="button"
            class="skills-btn skills-btn--ghost skills-btn--ghost-inline"
            @click="showQuickExamples = !showQuickExamples"
          >
            {{ showQuickExamples ? '收起示例' : '展开示例' }}
          </button>
        </div>

        <div class="command-source-row">
          <span class="command-source-pill">`npx skills add`</span>
          <span class="command-source-pill">`npx skillstore add`</span>
          <span class="command-source-pill">GitHub 仓库 / 子目录</span>
          <span class="command-source-pill">本地目录 / `SKILL.md`</span>
        </div>

        <div class="command-shell">
          <input
            v-model="quickInstallInput"
            type="text"
            class="command-input"
            placeholder="例如：npx skills add https://github.com/openclaw/skills --skill wechat-publisher"
            @keydown.enter.prevent="handleQuickInstall"
          />
          <button
            type="button"
            class="skills-btn skills-btn--install"
            :disabled="isQuickInstalling"
            @click="handleQuickInstall"
          >
            {{ isQuickInstalling ? '安装中...' : '点击安装' }}
          </button>
        </div>

        <Transition name="fold">
          <div v-if="showQuickExamples" class="example-panel">
            <button
              v-for="example in quickExamples"
              :key="example"
              type="button"
              class="example-chip"
              @click="quickInstallInput = example"
            >
              {{ example }}
            </button>
          </div>
        </Transition>

        <div class="command-note">
          安装完成后会自动重载 skill，并立即参与对话中的任务匹配。
        </div>
      </article>
    </section>

    <div v-if="isLoading" class="skills-state-panel">
      <div class="state-title">正在加载技能列表...</div>
      <p class="state-desc">请稍候，系统正在整理当前运行时中的技能能力。</p>
    </div>

    <div v-else-if="skills.length === 0" class="skills-state-panel skills-empty-panel">
      <div class="state-title">当前还没有可用技能</div>
      <p class="state-desc">
        你可以直接在上方粘贴安装命令，也可以导入单个 `SKILL.md` 文件或一个包含 `SKILL.md` 的技能目录。
      </p>
      <div class="hero-actions center-actions">
        <button type="button" class="skills-btn skills-btn--secondary" @click="importFile">导入文件</button>
        <button type="button" class="skills-btn skills-btn--secondary" @click="importFolder">导入文件夹</button>
      </div>
    </div>

    <div v-else class="workspace-grid">
      <section class="skills-list-panel">
        <div class="panel-head">
          <div>
            <div class="panel-kicker">Library</div>
            <h3 class="compact-title">技能列表</h3>
            <p class="compact-desc">左侧默认预览核心技能，更多内容按需展开；详细说明放到右侧逐段查看。</p>
          </div>
          <span class="skills-panel-badge">{{ skills.length }} 个技能</span>
        </div>

        <div class="skills-list-shell" :class="{ 'is-expanded': isSkillListExpanded }">
          <button
            v-for="skill in visibleSkills"
            :key="skill.id"
            type="button"
            class="skills-library-card"
            :class="{ active: activeSkill?.id === skill.id, disabled: !skill.isEnabled, 'is-expanded-card': isSkillListExpanded }"
            @click="selectSkill(skill.id)"
          >
            <div class="skills-library-card-top">
              <div class="skill-avatar">{{ skillInitial(skill.manifest.name) }}</div>

              <div class="skill-main">
                <div class="skill-title-row">
                  <h4 class="skill-name">{{ skill.manifest.name }}</h4>
                  <span class="skill-version">v{{ skill.manifest.version }}</span>
                </div>

                <p class="skill-desc skill-desc--clamp">{{ skill.manifest.description || '未填写描述' }}</p>

                <div class="skill-footer-row">
                  <div class="skill-meta-row">
                    <span class="type-badge" :class="skill.isBuiltin ? 'builtin' : 'user'">
                      {{ skill.isBuiltin ? '内置' : '用户' }}
                    </span>
                    <span class="meta-pill">{{ skill.manifest.tools.length }} 个工具</span>
                  </div>
                  <span class="skill-inline-state" :class="skill.isEnabled ? 'enabled' : 'disabled'">
                    {{ skill.isEnabled ? '运行中' : '已暂停' }}
                  </span>
                </div>
              </div>

              <div class="skill-side">
                <label class="skills-switch" @click.stop>
                  <input type="checkbox" :checked="skill.isEnabled" @change="toggleSkill(skill)" />
                  <span class="skills-switch-track" />
                </label>
                <span class="skill-side-caption">{{ skill.isEnabled ? '已开启' : '已关闭' }}</span>
              </div>
            </div>
          </button>
        </div>

        <div v-if="shouldShowSkillListToggle" class="skills-list-toggle-row">
          <button type="button" class="section-inline-toggle" @click="isSkillListExpanded = !isSkillListExpanded">
            {{ isSkillListExpanded ? '收起列表' : `展开其余 ${hiddenSkillCount} 个技能` }}
          </button>
        </div>
      </section>

      <aside v-if="activeSkill" class="skills-detail-panel">
        <div class="panel-head detail-head">
          <div>
            <div class="panel-kicker">Skill Detail</div>
            <h3 class="panel-title panel-title--small">{{ activeSkill.manifest.name }}</h3>
            <p class="panel-desc panel-desc--compact">{{ activeSkill.manifest.description || '未填写描述' }}</p>
          </div>

          <div class="detail-status">
            <span class="type-badge" :class="activeSkill.isBuiltin ? 'builtin' : 'user'">
              {{ activeSkill.isBuiltin ? '内置' : '用户' }}
            </span>
            <span class="state-badge" :class="activeSkill.isEnabled ? 'enabled' : 'disabled'">
              {{ activeSkill.isEnabled ? '已启用' : '已停用' }}
            </span>
          </div>
        </div>

        <div class="overview-grid">
          <article class="skills-overview-card">
            <span class="overview-label">版本</span>
            <strong>{{ activeSkill.manifest.version }}</strong>
          </article>
          <article class="skills-overview-card">
            <span class="overview-label">工具数</span>
            <strong>{{ activeSkill.manifest.tools.length }}</strong>
          </article>
          <article class="skills-overview-card">
            <span class="overview-label">最近加载</span>
            <strong>{{ formatLoadedAt(activeSkill.loadedAt) }}</strong>
          </article>
        </div>

        <section class="detail-section">
          <UiDisclosurePanel
            v-model="detailSections.tools"
            title="工具能力"
            :badge="`${activeSkill.manifest.tools.length} 项`"
          >
            <div v-if="activeSkill.manifest.tools.length > 0" class="section-stack">
              <div class="detail-tool-grid">
                <article
                  v-for="tool in visibleTools"
                  :key="tool.name"
                  class="skills-tool-card"
                >
                  <div class="detail-tool-top">
                    <code>{{ tool.name }}</code>
                    <span class="tool-category">{{ categoryLabel(tool.category) }}</span>
                  </div>
                  <p class="detail-tool-desc">{{ tool.description || '未填写工具描述' }}</p>
                </article>
              </div>

              <button
                v-if="activeSkill.manifest.tools.length > TOOL_PREVIEW_COUNT"
                type="button"
                class="section-inline-toggle"
                @click="isToolListExpanded = !isToolListExpanded"
              >
                {{ isToolListExpanded ? '收起工具列表' : `展开其余 ${hiddenToolCount} 项` }}
              </button>
            </div>

            <div v-else class="detail-empty">
              这个 skill 没有声明独立工具，会以 SKILL.md 指令方式参与对话。
            </div>
          </UiDisclosurePanel>
        </section>

        <section class="detail-section">
          <UiDisclosurePanel
            v-model="detailSections.prompt"
            title="System Prompt"
            :badge="promptText ? `${promptText.length} 字符` : '未配置'"
          >
            <div class="section-stack">
              <pre class="detail-prompt">{{ displayPrompt }}</pre>

              <button
                v-if="hasLongPrompt"
                type="button"
                class="section-inline-toggle"
                @click="isPromptExpanded = !isPromptExpanded"
              >
                {{ isPromptExpanded ? '收起完整 Prompt' : '展开完整 Prompt' }}
              </button>
            </div>
          </UiDisclosurePanel>
        </section>

        <section class="detail-section">
          <UiDisclosurePanel
            v-model="detailSections.paths"
            title="路径信息"
            :badge="activeSkill.basePath || activeSkill.manifestPath ? '2 项' : '未记录'"
          >
            <div class="path-list">
              <div class="skills-path-item">
                <span class="path-label">目录</span>
                <code class="path-value">{{ activeSkill.basePath || '未记录' }}</code>
              </div>
              <div class="skills-path-item">
                <span class="path-label">SKILL.md</span>
                <code class="path-value">{{ activeSkill.manifestPath || '未记录' }}</code>
              </div>
            </div>
          </UiDisclosurePanel>
        </section>
      </aside>
    </div>
  </div>
</template>

<style scoped>
.skills-view {
  display: flex;
  flex-direction: column;
  gap: 20px;
  min-height: 100%;
  width: 100%;
}

.top-grid,
.workspace-grid {
  display: grid;
  gap: 18px;
}

.top-grid {
  grid-template-columns: minmax(0, 1fr);
  align-items: stretch;
}

.workspace-grid {
  grid-template-columns: minmax(320px, 42%) minmax(0, 1fr);
  align-items: stretch;
}

.skills-intro-panel,
.skills-command-panel,
.skills-list-panel,
.skills-detail-panel,
.skills-state-panel {
  position: relative;
  overflow: hidden;
  border-radius: 30px;
  border: 1px solid rgba(223, 230, 241, 0.58);
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.96) 0%, rgba(245, 248, 253, 0.92) 100%);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.88),
    0 20px 44px rgba(112, 137, 168, 0.1);
}

.skills-intro-panel,
.skills-command-panel,
.skills-list-panel,
.skills-detail-panel {
  padding: 24px;
}

.skills-intro-panel::before,
.skills-command-panel::before,
.skills-list-panel::before,
.skills-detail-panel::before {
  content: '';
  position: absolute;
  inset: 0 auto auto 0;
  width: 100%;
  height: 1px;
  background: linear-gradient(90deg, rgba(255, 255, 255, 0.92), transparent);
}

.skills-intro-panel {
  background:
    radial-gradient(circle at top right, rgba(113, 151, 255, 0.12) 0%, transparent 34%),
    linear-gradient(180deg, rgba(255, 255, 255, 0.98) 0%, rgba(245, 248, 253, 0.94) 100%);
}

.skills-command-panel {
  background:
    radial-gradient(circle at top right, rgba(70, 126, 255, 0.08) 0%, transparent 34%),
    linear-gradient(180deg, rgba(252, 253, 255, 0.98) 0%, rgba(244, 248, 255, 0.95) 100%);
}

.panel-kicker,
.skills-panel-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 30px;
  padding: 0 12px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--color-primary) 12%, white);
  color: var(--color-primary);
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.07em;
  text-transform: uppercase;
}

.panel-title {
  margin: 14px 0 10px;
  color: var(--color-text);
  font-size: clamp(28px, 3vw, 38px);
  line-height: 1.08;
  font-weight: 800;
}

.panel-title--small {
  font-size: 28px;
}

.panel-desc,
.compact-desc,
.state-desc,
.skill-desc,
.detail-tool-desc,
.command-note {
  margin: 0;
  color: var(--color-text-secondary);
  font-size: 14px;
  line-height: 1.78;
}

.panel-desc--compact {
  max-width: 640px;
}

.metric-row {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  gap: 12px;
  margin-top: 22px;
}

.skills-metric-card,
.skills-overview-card,
.skills-tool-card,
.skills-path-item {
  border-radius: 20px;
  background: rgba(255, 255, 255, 0.72);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.8),
    0 12px 26px rgba(121, 144, 173, 0.1);
}

.skills-metric-card {
  padding: 16px;
}

.metric-label,
.overview-label,
.path-label {
  display: block;
  color: var(--color-text-muted);
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.metric-value {
  display: block;
  margin-top: 10px;
  color: var(--color-text);
  font-size: 30px;
  line-height: 1;
}

.hero-actions,
.center-actions,
.detail-status,
.skill-meta-row,
.detail-tool-top {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
}

.hero-actions {
  margin-top: 20px;
}

.center-actions {
  justify-content: center;
  margin-top: 20px;
}

.panel-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 18px;
}

.compact-title {
  margin: 10px 0 6px;
  color: var(--color-text);
  font-size: 22px;
  font-weight: 800;
}

.skills-btn {
  border: none;
  border-radius: 16px;
  font-size: 13px;
  font-weight: 700;
  white-space: nowrap;
  transition:
    transform 0.18s ease,
    background 0.18s ease,
    border-color 0.18s ease,
    opacity 0.18s ease,
    box-shadow 0.18s ease;
}

.skills-btn--primary,
.skills-btn--secondary,
.skills-btn--ghost {
  min-height: 42px;
  padding: 0 16px;
}

.skills-btn--install {
  min-width: 132px;
  min-height: 54px;
  padding: 0 22px;
  border-radius: 18px;
}

.skills-btn:hover:not(:disabled) {
  transform: translateY(-1px);
}

.skills-btn:disabled {
  opacity: 0.56;
  cursor: not-allowed;
}

.skills-btn--primary,
.skills-btn--install {
  color: #fff;
  background: linear-gradient(135deg, #4d84ff 0%, #2f6cff 100%);
  box-shadow: 0 16px 30px rgba(56, 107, 255, 0.24);
}

.skills-btn--secondary,
.skills-btn--ghost {
  border: 1px solid rgba(214, 222, 235, 0.86);
  background: rgba(255, 255, 255, 0.82);
  color: var(--color-text-secondary);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.88);
}

.command-panel-head {
  margin-bottom: 14px;
}

.command-head-copy {
  max-width: 760px;
}

.skills-btn--ghost-inline {
  align-self: flex-start;
}

.command-source-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 16px;
}

.command-source-pill {
  display: inline-flex;
  align-items: center;
  min-height: 32px;
  padding: 0 12px;
  border-radius: 999px;
  background: rgba(237, 243, 255, 0.92);
  color: #5f7090;
  font-size: 12px;
  font-weight: 700;
}

.command-shell {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 12px;
  padding: 14px;
  border: 1px solid rgba(177, 197, 228, 0.3);
  border-radius: 26px;
  background: linear-gradient(135deg, rgba(228, 238, 255, 0.88) 0%, rgba(245, 249, 255, 0.94) 100%);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.7),
    0 18px 36px rgba(86, 115, 163, 0.12);
}

.command-input {
  flex: 1;
  min-width: 0;
  height: 54px;
  padding: 0 18px;
  border: 1px solid rgba(209, 219, 235, 0.88);
  border-radius: 18px;
  background: rgba(255, 255, 255, 0.96);
  color: var(--color-text);
  font-size: 14px;
  font-family: Consolas, 'SFMono-Regular', monospace;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.86);
}

.command-input::placeholder {
  color: #8a99b2;
}

.example-panel {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 14px;
  padding-top: 6px;
}

.example-chip {
  min-height: 38px;
  max-width: 100%;
  padding: 0 14px;
  border: 1px solid rgba(220, 228, 241, 0.86);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.9);
  color: var(--color-text-secondary);
  font-size: 12px;
  font-family: Consolas, 'SFMono-Regular', monospace;
  text-align: left;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.88);
}

.command-note {
  margin-top: 14px;
  color: #667791;
}

.skills-state-panel {
  padding: 44px 24px;
  text-align: center;
}

.state-title {
  color: var(--color-text);
  font-size: 20px;
  font-weight: 800;
}

.skills-list-panel {
  display: flex;
  flex-direction: column;
}

.skills-detail-panel {
  position: relative;
  max-height: none;
  overflow: visible;
}

.skills-list-panel,
.skills-detail-panel {
  overflow: visible;
}

.skills-list-shell {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding-right: 2px;
  padding-bottom: 8px;
}

.skills-list-shell.is-expanded {
  max-height: none;
  overflow: visible;
}

.skills-list-shell::-webkit-scrollbar,
.skills-detail-panel::-webkit-scrollbar {
  width: 8px;
}

.skills-list-shell::-webkit-scrollbar-thumb,
.skills-detail-panel::-webkit-scrollbar-thumb {
  border-radius: 999px;
  background: rgba(148, 163, 184, 0.32);
}

.skills-list-toggle-row {
  display: flex;
  justify-content: center;
  margin-top: 14px;
}

.skills-library-card {
  position: relative;
  overflow: hidden;
  width: 100%;
  min-height: 120px;
  padding: 18px;
  border: 1px solid rgba(223, 230, 242, 0.72);
  border-radius: 26px;
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.96) 0%, rgba(247, 250, 255, 0.92) 100%);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.82),
    0 10px 28px rgba(95, 120, 160, 0.08);
  text-align: left;
  color: inherit;
  transition:
    transform 0.18s ease,
    box-shadow 0.18s ease,
    border-color 0.18s ease;
}

.skills-library-card::before {
  content: '';
  position: absolute;
  right: -24px;
  bottom: -44px;
  width: 132px;
  height: 132px;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(95, 140, 255, 0.12) 0%, rgba(95, 140, 255, 0) 72%);
  pointer-events: none;
}

.skills-library-card::after {
  content: '';
  position: absolute;
  inset: 0;
  border: 1px solid rgba(93, 132, 255, 0.26);
  border-radius: inherit;
  background: linear-gradient(135deg, rgba(255, 255, 255, 0.16) 0%, rgba(255, 255, 255, 0) 48%);
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.18s ease, border-color 0.18s ease;
}

.skills-library-card:hover {
  transform: translateY(-2px);
  border-color: color-mix(in srgb, var(--color-primary) 18%, rgba(203, 213, 225, 0.54));
  box-shadow: 0 16px 32px rgba(88, 119, 167, 0.12);
}

.skills-library-card.active {
  border-color: rgba(138, 168, 237, 0.54);
  background: linear-gradient(180deg, rgba(242, 247, 255, 0.98) 0%, rgba(255, 255, 255, 0.94) 100%);
  box-shadow: 0 20px 38px rgba(69, 110, 173, 0.14);
}

.skills-library-card.active::after {
  opacity: 1;
}

.skills-library-card.disabled {
  opacity: 0.76;
}

.skills-library-card.is-expanded-card {
  padding: 20px 18px;
}

.skills-library-card-top {
  display: grid;
  grid-template-columns: 54px minmax(0, 1fr) auto;
  align-items: start;
  gap: 16px;
}

.skills-library-card.is-expanded-card .skills-library-card-top {
  grid-template-columns: 54px minmax(0, 1fr);
  gap: 14px 16px;
}

.skill-avatar {
  flex-shrink: 0;
  width: 54px;
  height: 54px;
  border-radius: 18px;
  display: grid;
  place-items: center;
  background: linear-gradient(135deg, rgba(70, 126, 255, 0.16) 0%, rgba(223, 236, 255, 0.98) 100%);
  color: var(--color-primary);
  font-size: 20px;
  font-weight: 800;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.82);
}

.skill-main {
  min-width: 0;
  flex: 1;
}

.skill-title-row {
  display: flex;
  align-items: baseline;
  gap: 8px;
  flex-wrap: wrap;
}

.skill-name {
  margin: 0;
  color: var(--color-text);
  font-size: 17px;
  font-weight: 800;
}

.skill-version {
  color: var(--color-text-muted);
  font-size: 12px;
}

.skill-desc {
  margin-top: 8px;
}

.skill-desc--clamp {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.skills-library-card.is-expanded-card .skill-desc--clamp {
  display: block;
  overflow: visible;
  -webkit-box-orient: initial;
  -webkit-line-clamp: unset;
}

.skill-footer-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 14px;
}

.type-badge,
.state-badge,
.meta-pill,
.tool-category {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 6px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;
}

.type-badge.builtin {
  background: rgba(16, 105, 255, 0.1);
  color: var(--color-primary);
}

.type-badge.user,
.state-badge.enabled {
  background: rgba(22, 163, 74, 0.12);
  color: #148043;
}

.state-badge.disabled {
  background: rgba(234, 141, 36, 0.14);
  color: #c46d17;
}

.meta-pill,
.tool-category {
  background: rgba(242, 246, 253, 0.92);
  color: var(--color-text-secondary);
  font-weight: 600;
}

.skill-inline-state {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--color-text-secondary);
  font-size: 12px;
  font-weight: 700;
}

.skill-inline-state::before {
  content: '';
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: currentColor;
  box-shadow: 0 0 0 4px color-mix(in srgb, currentColor 14%, transparent);
}

.skill-inline-state.enabled {
  color: #148043;
}

.skill-inline-state.disabled {
  color: #c46d17;
}

.skill-side {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  justify-content: center;
  gap: 8px;
  min-width: 64px;
}

.skills-library-card.is-expanded-card .skill-side {
  grid-column: 2;
  flex-direction: row;
  align-items: center;
  justify-content: flex-start;
  gap: 12px;
  min-width: 0;
  margin-top: -2px;
}

.skill-side-caption {
  color: var(--color-text-muted);
  font-size: 12px;
  font-weight: 700;
}

.skills-switch {
  position: relative;
  flex-shrink: 0;
  width: 52px;
  height: 30px;
}

.skills-switch input {
  opacity: 0;
  width: 0;
  height: 0;
}

.skills-switch-track {
  position: absolute;
  inset: 0;
  border-radius: 999px;
  background: rgba(148, 163, 184, 0.46);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.34);
  transition: all 0.2s ease;
}

.skills-switch-track::before {
  content: '';
  position: absolute;
  top: 3px;
  left: 3px;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 4px 10px rgba(0, 0, 0, 0.16);
  transition: transform 0.2s ease;
}

.skills-switch input:checked + .skills-switch-track {
  background: linear-gradient(135deg, var(--color-primary) 0%, var(--color-primary-hover) 100%);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.24),
    0 10px 20px rgba(56, 107, 255, 0.22);
}

.skills-switch input:checked + .skills-switch-track::before {
  transform: translateX(22px);
}

.overview-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 16px;
}

.skills-overview-card {
  padding: 14px;
}

.skills-overview-card strong {
  display: block;
  margin-top: 8px;
  color: var(--color-text);
  font-size: 16px;
  line-height: 1.5;
}

.detail-section + .detail-section {
  margin-top: 12px;
}

.section-stack {
  display: grid;
  gap: 12px;
}

.section-inline-toggle {
  align-self: flex-start;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 36px;
  padding: 0 14px;
  border: 1px solid rgba(214, 222, 235, 0.86);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.92);
  color: var(--color-text-secondary);
  font-size: 12px;
  font-weight: 700;
  transition:
    transform 0.18s ease,
    border-color 0.18s ease,
    box-shadow 0.18s ease;
}

.section-inline-toggle:hover {
  transform: translateY(-1px);
  border-color: rgba(164, 184, 220, 0.9);
  box-shadow: 0 10px 20px rgba(121, 144, 173, 0.08);
}

.detail-tool-grid,
.path-list {
  display: grid;
  gap: 10px;
}

.skills-tool-card,
.detail-empty,
.skills-path-item {
  padding: 14px 16px;
}

.detail-tool-top {
  justify-content: space-between;
  margin-bottom: 10px;
}

.detail-tool-top code {
  color: var(--color-text);
  font-size: 12px;
  font-weight: 700;
}

.detail-empty {
  border-radius: 18px;
  background: rgba(245, 248, 253, 0.92);
  color: var(--color-text-secondary);
  font-size: 13px;
  line-height: 1.72;
}

.detail-prompt {
  margin: 0;
  padding: 16px;
  border-radius: 18px;
  background: rgba(245, 248, 253, 0.92);
  color: var(--color-text-secondary);
  font-size: 12px;
  line-height: 1.8;
  white-space: pre-wrap;
  word-break: break-word;
  font-family: Consolas, 'SFMono-Regular', monospace;
}

.path-value {
  display: block;
  margin-top: 8px;
  color: var(--color-text-secondary);
  font-size: 12px;
  line-height: 1.7;
  white-space: pre-wrap;
  word-break: break-all;
}

.fold-enter-active,
.fold-leave-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
}

.fold-enter-from,
.fold-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}

@media (max-width: 1260px) {
  .workspace-grid {
    grid-template-columns: 1fr;
  }

  .skills-detail-panel {
    position: static;
    max-height: none;
    overflow: visible;
  }

  .skills-list-shell.is-expanded {
    max-height: none;
    overflow: visible;
  }
}

@media (max-width: 860px) {
  .metric-row,
  .overview-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .command-shell {
    grid-template-columns: 1fr;
  }

  .panel-head {
    flex-direction: column;
  }

  .skills-btn--install {
    width: 100%;
  }
}

@media (max-width: 640px) {
  .skills-intro-panel,
  .skills-command-panel,
  .skills-list-panel,
  .skills-detail-panel,
  .skills-state-panel {
    padding: 18px;
    border-radius: 22px;
  }

  .metric-row,
  .overview-grid {
    grid-template-columns: 1fr;
  }

  .hero-actions {
    flex-direction: column;
    align-items: stretch;
  }

  .skills-library-card-top,
  .skills-library-card.is-expanded-card .skills-library-card-top {
    grid-template-columns: 48px minmax(0, 1fr);
  }

  .skill-footer-row {
    align-items: flex-start;
  }

  .skill-side,
  .skills-library-card.is-expanded-card .skill-side {
    grid-column: 1 / -1;
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
  }

  .skill-side-caption {
    order: -1;
  }
}
</style>
