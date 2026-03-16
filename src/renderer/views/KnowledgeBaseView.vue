<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useToast } from '../composables/useToast'
import { useConfirm } from '../composables/useConfirm'
import type {
  KnowledgeImportFile,
  KnowledgeItem,
  KnowledgeTrainingResult
} from '../../shared/types'

const toast = useToast()
const { confirm } = useConfirm()

const items = ref<KnowledgeItem[]>([])
const isLoading = ref(false)
const isSaving = ref(false)
const searchQuery = ref('')
const activeTag = ref('')

const showModal = ref(false)
const isEditing = ref(false)
const editingItem = ref<KnowledgeItem | null>(null)
const form = ref({ title: '', content: '', tags: '' })

const trainingFiles = ref<KnowledgeImportFile[]>([])
const isSelectingFiles = ref(false)
const isTraining = ref(false)
const lastTrainingResult = ref<KnowledgeTrainingResult | null>(null)

const allTags = computed(() => {
  const values = new Set<string>()
  for (const item of items.value) {
    item.tags
      .split(',')
      .map(tag => tag.trim())
      .filter(Boolean)
      .forEach(tag => values.add(tag))
  }
  return Array.from(values).sort()
})

const suggestedTags = computed(() => {
  const values = [...allTags.value]
  for (const fallback of ['产品', '研发', '运维', '流程', 'FAQ', '项目']) {
    if (!values.includes(fallback)) values.push(fallback)
  }
  return values.slice(0, 8)
})

const formTagList = computed(() =>
  form.value.tags
    .split(',')
    .map(tag => tag.trim())
    .filter(Boolean)
)

const formTitleLength = computed(() => form.value.title.trim().length)
const formContentLength = computed(() => form.value.content.trim().length)
const estimatedChunks = computed(() => Math.max(1, Math.ceil(formContentLength.value / 500)))

const filteredItems = computed(() => {
  let result = items.value
  const query = searchQuery.value.trim().toLowerCase()
  if (query) {
    result = result.filter(item =>
      item.title.toLowerCase().includes(query) ||
      item.content.toLowerCase().includes(query) ||
      item.tags.toLowerCase().includes(query)
    )
  }

  if (activeTag.value) {
    result = result.filter(item =>
      item.tags.split(',').map(tag => tag.trim()).includes(activeTag.value)
    )
  }

  return result
})

function getItemTags(item: KnowledgeItem): string[] {
  return item.tags.split(',').map(tag => tag.trim()).filter(Boolean)
}

function formatDate(timestamp: number): string {
  return new Date(timestamp).toLocaleString()
}

function contentPreview(content: string): string {
  if (content.length <= 180) return content
  return `${content.slice(0, 180)}...`
}

function formatFileSize(size: number): string {
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  return `${(size / 1024 / 1024).toFixed(1)} MB`
}

async function loadItems() {
  isLoading.value = true
  try {
    items.value = await window.api.knowledgeList()
  } catch (error) {
    console.error('Failed to load knowledge items:', error)
    toast.error('Failed to load knowledge items.')
  } finally {
    isLoading.value = false
  }
}

function openAdd() {
  isEditing.value = false
  editingItem.value = null
  form.value = { title: '', content: '', tags: '' }
  showModal.value = true
}

function openEdit(item: KnowledgeItem) {
  isEditing.value = true
  editingItem.value = item
  form.value = { title: item.title, content: item.content, tags: item.tags }
  showModal.value = true
}

function closeModal() {
  showModal.value = false
}

function appendSuggestedTag(tag: string) {
  const uniqueTags = new Set(formTagList.value)
  uniqueTags.add(tag)
  form.value.tags = Array.from(uniqueTags).join(', ')
}

function removeFormTag(tag: string) {
  form.value.tags = formTagList.value.filter(item => item !== tag).join(', ')
}

async function saveItem() {
  const title = form.value.title.trim()
  const content = form.value.content.trim()
  const tags = form.value.tags.trim()
  if (!title) {
    toast.warning('Title is required.')
    return
  }
  if (!content) {
    toast.warning('Content is required.')
    return
  }

  isSaving.value = true
  try {
    if (isEditing.value && editingItem.value) {
      const updated: KnowledgeItem = {
        ...editingItem.value,
        title,
        content,
        tags,
        updatedAt: Date.now()
      }
      await window.api.knowledgeUpdate(updated)
      const index = items.value.findIndex(item => item.id === updated.id)
      if (index >= 0) items.value[index] = updated
      toast.success('Knowledge item updated.')
    } else {
      const created = await window.api.knowledgeAdd({
        title,
        content,
        tags,
        source: 'user'
      })
      items.value.unshift(created)
      toast.success('Knowledge item added.')
    }
    closeModal()
  } catch (error: any) {
    toast.error(error?.message || 'Failed to save knowledge item.')
  } finally {
    isSaving.value = false
  }
}

async function deleteItem(id: string) {
  const ok = await confirm({
    title: 'Delete Knowledge Item',
    message: 'This action cannot be undone. Continue?',
    type: 'danger',
    confirmText: 'Delete'
  })
  if (!ok) return

  try {
    await window.api.knowledgeDelete(id)
    items.value = items.value.filter(item => item.id !== id)
    toast.success('Knowledge item deleted.')
  } catch (error: any) {
    toast.error(error?.message || 'Failed to delete knowledge item.')
  }
}

function selectTag(tag: string) {
  activeTag.value = activeTag.value === tag ? '' : tag
}

async function selectTrainingFiles() {
  isSelectingFiles.value = true
  try {
    const files = await window.api.knowledgeSelectFiles()
    if (!files || files.length === 0) return

    const existing = new Set(trainingFiles.value.map(file => file.filePath))
    const merged = [...trainingFiles.value]
    for (const file of files) {
      if (existing.has(file.filePath)) continue
      merged.push(file)
      existing.add(file.filePath)
    }
    trainingFiles.value = merged
  } catch (error: any) {
    toast.error(error?.message || 'Failed to select files.')
  } finally {
    isSelectingFiles.value = false
  }
}

function removeTrainingFile(filePath: string) {
  trainingFiles.value = trainingFiles.value.filter(file => file.filePath !== filePath)
}

function clearTrainingQueue() {
  trainingFiles.value = []
}

async function trainSelectedFiles() {
  if (trainingFiles.value.length === 0) {
    toast.warning('Please select files first.')
    return
  }

  isTraining.value = true
  try {
    const result = await window.api.knowledgeTrain(trainingFiles.value.map(file => file.filePath))
    lastTrainingResult.value = result
    await loadItems()
    if (result.processedFiles > 0) {
      toast.success(`Training complete: ${result.processedFiles} file(s), ${result.totalChunks} chunks.`)
      clearTrainingQueue()
    } else {
      toast.warning('No files were processed. Please check file content.')
    }
  } catch (error: any) {
    toast.error(error?.message || 'Knowledge training failed.')
  } finally {
    isTraining.value = false
  }
}

onMounted(loadItems)
</script>

<template>
  <div class="kb-view workspace-page">
    <div class="kb-header workspace-hero">
      <div class="workspace-hero-copy">
        <h1 class="kb-title">知识库</h1>
        <p class="kb-subtitle">已收录 {{ items.length }} 条 · 当前展示 {{ filteredItems.length }} 条</p>
      </div>
      <div class="kb-header-right workspace-hero-actions">
        <input
          v-model="searchQuery"
          class="kb-search"
          placeholder="搜索知识内容..."
        />
        <button class="btn-primary" @click="openAdd">新增</button>
      </div>
    </div>

    <section class="training-panel">
      <div class="training-header">
        <div>
          <h2>文件训练</h2>
          <p>支持 `.txt`、`.md`、`.docx`。文件会自动分块、分类并向量化入库。</p>
        </div>
        <div class="training-actions">
          <button class="btn-secondary" :disabled="isSelectingFiles || isTraining" @click="selectTrainingFiles">
            {{ isSelectingFiles ? '选择中...' : '上传文件' }}
          </button>
          <button class="btn-primary" :disabled="isTraining || trainingFiles.length === 0" @click="trainSelectedFiles">
            {{ isTraining ? '训练中...' : '开始训练并入库' }}
          </button>
        </div>
      </div>

      <div v-if="trainingFiles.length > 0" class="training-list">
        <div v-for="file in trainingFiles" :key="file.filePath" class="training-file">
          <div>
            <p class="training-file-name">{{ file.name }}</p>
            <p class="training-file-meta">{{ file.extension }} · {{ formatFileSize(file.size) }}</p>
          </div>
          <button class="icon-btn" @click="removeTrainingFile(file.filePath)">移除</button>
        </div>
        <button class="btn-link" :disabled="isTraining" @click="clearTrainingQueue">清空队列</button>
      </div>

      <div v-if="lastTrainingResult" class="training-result">
        <p>
          最近一次：处理 {{ lastTrainingResult.processedFiles }}/{{ lastTrainingResult.totalFiles }} 个文件，
          生成 {{ lastTrainingResult.totalChunks }} 个分块。
        </p>
        <p v-if="Object.keys(lastTrainingResult.categories).length > 0" class="category-line">
          分类统计：
          <span v-for="(count, category) in lastTrainingResult.categories" :key="category">
            {{ category }}({{ count }})
          </span>
        </p>
        <p v-if="lastTrainingResult.skipped.length > 0" class="warning-line">
          跳过 {{ lastTrainingResult.skipped.length }} 个文件：
          <span v-for="item in lastTrainingResult.skipped.slice(0, 3)" :key="item.filePath">
            {{ item.filePath }} ({{ item.reason }})
          </span>
        </p>
      </div>
    </section>

    <div v-if="allTags.length > 0" class="tag-filter">
      <button
        v-for="tag in allTags"
        :key="tag"
        class="tag-chip"
        :class="{ active: activeTag === tag }"
        @click="selectTag(tag)"
      >
        {{ tag }}
      </button>
      <button v-if="activeTag" class="btn-link" @click="activeTag = ''">清空筛选</button>
    </div>

    <div v-if="isLoading" class="kb-state">正在加载知识条目...</div>
    <div v-else-if="filteredItems.length === 0" class="kb-state">没有符合条件的知识条目。</div>

    <div v-else class="kb-grid">
      <article v-for="item in filteredItems" :key="item.id" class="kb-card">
        <div class="kb-card-header">
          <h3 :title="item.title">{{ item.title }}</h3>
          <div class="kb-card-actions">
            <button class="icon-btn" @click="openEdit(item)">编辑</button>
            <button class="icon-btn danger" @click="deleteItem(item.id)">删除</button>
          </div>
        </div>
        <p class="kb-card-preview">{{ contentPreview(item.content) }}</p>
        <div class="kb-card-footer">
          <div class="kb-tags">
            <span v-for="tag in getItemTags(item)" :key="tag" class="tag-chip small" @click="selectTag(tag)">{{ tag }}</span>
          </div>
          <span class="kb-date">{{ formatDate(item.updatedAt) }}</span>
        </div>
      </article>
    </div>

    <Teleport to="body">
      <div v-if="showModal" class="kb-dialog-overlay dialog-overlay" @click.self="closeModal">
        <div class="kb-dialog dialog-content" role="dialog" aria-modal="true">
          <div class="kb-dialog-header">
            <div>
              <p class="kb-dialog-eyebrow">{{ isEditing ? '编辑模式' : '新增知识' }}</p>
              <h2>{{ isEditing ? '更新知识条目' : '创建知识条目' }}</h2>
              <p class="kb-dialog-subtitle">一条知识聚焦一个主题，更利于后续检索、训练和复用。</p>
            </div>
            <button class="icon-btn kb-dialog-close" type="button" aria-label="关闭" @click="closeModal">✕</button>
          </div>

          <div class="kb-dialog-body">
            <div class="kb-dialog-main">
              <section class="kb-main-panel">
                <label class="kb-field">
                  <span class="kb-field-label">标题 <em>*</em></span>
                  <span class="kb-field-hint">建议使用一句话概括核心结论。</span>
                  <input v-model="form.title" class="form-input" maxlength="80" placeholder="例如：钉钉机器人异常排查步骤" />
                </label>

                <label class="kb-field">
                  <div class="kb-field-top">
                    <span class="kb-field-label">标签</span>
                    <span class="kb-field-hint">当前 {{ formTagList.length }} 个</span>
                  </div>
                  <input v-model="form.tags" class="form-input" placeholder="例如：后端, 运维, 故障处理" />
                </label>

                <div v-if="suggestedTags.length" class="kb-tag-suggestion-row">
                  <span class="kb-field-hint">常用标签：</span>
                  <button
                    v-for="tag in suggestedTags"
                    :key="tag"
                    class="kb-tag-suggestion"
                    @click="appendSuggestedTag(tag)"
                  >
                    + {{ tag }}
                  </button>
                </div>
              </section>

              <section class="kb-main-panel kb-main-editor">
                <label class="kb-field kb-field-grow">
                  <div class="kb-field-top">
                    <span class="kb-field-label">内容 <em>*</em></span>
                    <span class="kb-field-hint">{{ formContentLength }} 字</span>
                  </div>
                  <textarea
                    v-model="form.content"
                    class="form-textarea kb-textarea"
                    rows="12"
                    placeholder="请输入知识内容，建议包含背景、步骤、注意事项与结论。"
                  />
                </label>
              </section>
            </div>

            <aside class="kb-dialog-side">
              <section class="kb-dialog-card">
                <h3>录入概览</h3>
                <div class="kb-metric">
                  <span>标题长度</span>
                  <strong>{{ formTitleLength }}/80</strong>
                </div>
                <div class="kb-metric">
                  <span>正文长度</span>
                  <strong>{{ formContentLength }} 字</strong>
                </div>
                <div class="kb-metric">
                  <span>预计分块</span>
                  <strong>{{ estimatedChunks }} 段</strong>
                </div>
              </section>

              <section class="kb-dialog-card">
                <h3>当前标签</h3>
                <div v-if="formTagList.length" class="kb-form-tags">
                  <button
                    v-for="tag in formTagList"
                    :key="tag"
                    class="kb-form-tag"
                    @click="removeFormTag(tag)"
                  >
                    {{ tag }} ×
                  </button>
                </div>
                <p v-else class="kb-card-empty">添加标签后，后续检索与筛选会更准确。</p>
              </section>
            </aside>
          </div>

          <div class="kb-dialog-footer">
            <p class="kb-dialog-footer-note">
              {{ isEditing ? '保存后会立即覆盖当前知识内容。' : '创建后即可参与知识检索与训练。' }}
            </p>
            <div class="kb-dialog-actions">
              <button class="btn-secondary" @click="closeModal">取消</button>
              <button class="btn-primary" :disabled="isSaving" @click="saveItem">
                {{ isSaving ? '保存中...' : isEditing ? '保存修改' : '创建条目' }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.kb-view {
  display: flex;
  flex-direction: column;
  height: 100%;
  padding: 24px;
  gap: 14px;
  overflow: auto;
}

.kb-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
  flex-wrap: wrap;
}

.kb-title {
  margin: 0;
  font-size: 24px;
}

.kb-subtitle {
  margin: 4px 0 0;
  color: var(--color-text-muted);
  font-size: 13px;
}

.kb-header-right {
  display: flex;
  gap: 10px;
  align-items: center;
}

.kb-search {
  width: 260px;
  max-width: 52vw;
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid var(--color-border);
  background: var(--color-bg-secondary);
  color: var(--color-text);
}

.training-panel {
  border: 1px solid var(--color-border);
  border-radius: 12px;
  background: var(--color-bg-secondary);
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.training-header {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  align-items: center;
  flex-wrap: wrap;
}

.training-header h2 {
  margin: 0;
  font-size: 16px;
}

.training-header p {
  margin: 4px 0 0;
  color: var(--color-text-muted);
  font-size: 12px;
}

.training-actions {
  display: flex;
  gap: 8px;
}

.training-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.training-file {
  display: flex;
  justify-content: space-between;
  align-items: center;
  border: 1px solid var(--color-border);
  border-radius: 8px;
  padding: 8px 10px;
  background: var(--color-bg-secondary);
}

.training-file-name {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
}

.training-file-meta {
  margin: 2px 0 0;
  color: var(--color-text-muted);
  font-size: 12px;
}

.training-result {
  border-top: 1px dashed var(--color-border);
  padding-top: 10px;
  font-size: 12px;
  color: var(--color-text-secondary);
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.category-line span,
.warning-line span {
  margin-left: 8px;
}

.tag-filter {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
}

.tag-chip {
  border: 1px solid var(--color-border);
  border-radius: 999px;
  padding: 4px 9px;
  font-size: 12px;
  cursor: pointer;
  background: var(--color-bg-secondary);
}

.tag-chip.active {
  border-color: var(--color-primary);
  color: var(--color-primary);
}

.tag-chip.small {
  font-size: 11px;
  padding: 2px 8px;
}

.kb-state {
  padding: 22px;
  border: 1px dashed var(--color-border);
  border-radius: 10px;
  color: var(--color-text-muted);
}

.kb-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 12px;
}

.kb-card {
  border: 1px solid var(--color-border);
  border-radius: 12px;
  padding: 12px;
  background: var(--color-bg-secondary);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.kb-card-header {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  align-items: flex-start;
}

.kb-card-header h3 {
  margin: 0;
  font-size: 14px;
}

.kb-card-actions {
  display: flex;
  gap: 6px;
}

.kb-card-preview {
  margin: 0;
  color: var(--color-text-secondary);
  font-size: 13px;
  line-height: 1.5;
  min-height: 58px;
}

.kb-card-footer {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  align-items: flex-end;
}

.kb-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.kb-date {
  color: var(--color-text-muted);
  font-size: 11px;
}

.kb-dialog-overlay {
  position: fixed;
  inset: 0;
  padding: 28px;
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1250;
}

.kb-dialog {
  width: min(860px, 100%);
  max-height: min(84vh, 780px);
  border-radius: var(--radius-xl);
  border: 1px solid var(--color-border);
  background: linear-gradient(
    160deg,
    color-mix(in srgb, var(--color-bg-secondary) 95%, white 5%) 0%,
    var(--color-bg-secondary) 100%
  );
  box-shadow: var(--shadow-lg);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  animation: kb-dialog-enter 0.24s cubic-bezier(0.22, 1, 0.36, 1);
}

.kb-dialog-header,
.kb-dialog-footer {
  padding: 20px 22px;
  border-bottom: 1px solid color-mix(in srgb, var(--color-border) 82%, transparent);
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
}

.kb-dialog-footer {
  border-bottom: none;
  border-top: 1px solid color-mix(in srgb, var(--color-border) 82%, transparent);
  align-items: center;
  justify-content: space-between;
}

@keyframes kb-dialog-enter {
  from {
    opacity: 0;
    transform: translateY(10px) scale(0.97);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

.kb-dialog-eyebrow {
  margin: 0 0 8px;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--color-primary);
}

.kb-dialog-header h2 {
  margin: 0;
  font-size: 26px;
}

.kb-dialog-subtitle {
  margin: 10px 0 0;
  color: var(--color-text-muted);
  font-size: 13px;
  line-height: 1.6;
}

.kb-dialog-close {
  flex-shrink: 0;
  width: 32px;
  height: 32px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border-radius: 9px;
  background: color-mix(in srgb, var(--color-bg-secondary) 94%, var(--color-primary) 6%);
  color: var(--color-text-muted);
}

.kb-dialog-close:hover {
  border-color: color-mix(in srgb, var(--color-primary) 30%, var(--color-border));
  color: var(--color-primary);
  background: color-mix(in srgb, var(--color-primary) 10%, var(--color-bg-secondary));
}

.kb-dialog-body {
  padding: 18px 22px 22px;
  display: grid;
  grid-template-columns: minmax(0, 1.6fr) minmax(250px, 0.84fr);
  gap: 16px;
  overflow: auto;
}

.kb-dialog-main,
.kb-dialog-side {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.kb-dialog-side {
  position: sticky;
  top: 0;
  align-self: flex-start;
}

.kb-main-panel {
  border: 1px solid color-mix(in srgb, var(--color-border) 82%, transparent);
  border-radius: var(--radius-xl);
  background: color-mix(in srgb, var(--color-bg-secondary) 96%, white 4%);
  padding: 18px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  box-shadow:
    inset 0 1px 0 color-mix(in srgb, white 30%, transparent),
    0 10px 28px rgba(var(--color-shadow-rgb), 0.08);
}

.kb-main-editor {
  flex: 1;
}

.kb-field {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.kb-field-grow {
  flex: 1;
}

.kb-field-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.kb-field-label {
  font-size: 13px;
  font-weight: 700;
  color: var(--color-text);
}

.kb-field-label em {
  font-style: normal;
  color: rgb(220, 73, 102);
}

.kb-field-hint {
  color: var(--color-text-muted);
  font-size: 12px;
}

.kb-tag-suggestion-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  padding: 12px;
  border-radius: 14px;
  border: 1px dashed color-mix(in srgb, var(--color-primary) 22%, var(--color-border));
  background: color-mix(in srgb, var(--color-primary) 7%, var(--color-bg-secondary));
}

.kb-tag-suggestion {
  border: 1px solid color-mix(in srgb, var(--color-primary) 26%, var(--color-border));
  border-radius: 999px;
  padding: 5px 10px;
  background: color-mix(in srgb, var(--color-primary) 8%, var(--color-bg-secondary));
  color: var(--color-primary);
  font-size: 12px;
  cursor: pointer;
}

.kb-dialog-card {
  border: 1px solid color-mix(in srgb, var(--color-border) 88%, transparent);
  border-radius: var(--radius-xl);
  background: color-mix(in srgb, var(--color-bg-secondary) 96%, white 4%);
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  box-shadow: 0 10px 28px rgba(var(--color-shadow-rgb), 0.08);
}

.kb-dialog-card h3 {
  margin: 0;
  font-size: 14px;
}

.kb-metric {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 13px;
  color: var(--color-text-secondary);
}

.kb-metric strong {
  font-size: 14px;
  color: var(--color-text);
}

.kb-form-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.kb-form-tag {
  border: 1px solid color-mix(in srgb, var(--color-primary) 20%, var(--color-border));
  border-radius: 999px;
  padding: 5px 11px;
  background: color-mix(in srgb, var(--color-primary) 10%, var(--color-bg-secondary));
  color: var(--color-text);
  font-size: 12px;
  cursor: pointer;
}

.kb-card-empty {
  margin: 0;
  color: var(--color-text-muted);
  font-size: 12px;
  line-height: 1.6;
}

.form-input,
.form-textarea {
  width: 100%;
  border-radius: 14px;
  border: 1px solid color-mix(in srgb, var(--color-border) 92%, transparent);
  padding: 12px 14px;
  background: var(--color-bg-secondary);
  color: var(--color-text);
  transition: border-color 0.2s ease, box-shadow 0.2s ease, transform 0.2s ease;
}

.form-input:focus,
.form-textarea:focus {
  outline: none;
  border-color: color-mix(in srgb, var(--color-primary) 75%, var(--color-border));
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--color-primary) 16%, transparent);
}

.kb-textarea {
  min-height: 320px;
  resize: vertical;
}

.kb-dialog-footer-note {
  margin: 0;
  color: var(--color-text-muted);
  font-size: 12px;
}

.kb-dialog-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}

.btn-primary,
.btn-secondary,
.icon-btn,
.btn-link {
  border-radius: 8px;
  border: 1px solid var(--color-border);
  padding: 7px 12px;
  cursor: pointer;
  background: var(--color-bg-secondary);
  color: var(--color-text);
}

.btn-primary {
  background: var(--color-primary);
  border-color: var(--color-primary);
  color: #fff;
}

.icon-btn {
  padding: 5px 8px;
  font-size: 12px;
}

.icon-btn.danger {
  border-color: rgba(218, 50, 75, 0.4);
  color: rgb(210, 63, 84);
}

.btn-link {
  border: none;
  background: transparent;
  color: var(--color-text-muted);
  padding: 0;
}

.btn-primary:disabled,
.btn-secondary:disabled,
.icon-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

@media (max-width: 900px) {
  .kb-view {
    padding: 14px;
  }

  .kb-search {
    width: 100%;
    max-width: none;
  }

  .kb-header-right {
    width: 100%;
  }

  .kb-dialog-overlay {
    padding: 12px;
  }

  .kb-dialog {
    border-radius: 18px;
  }

  .kb-dialog-header,
  .kb-dialog-footer {
    padding: 16px;
  }

  .kb-dialog-body {
    padding: 0 16px 16px;
    grid-template-columns: 1fr;
  }

  .kb-dialog-side {
    position: static;
  }

  .kb-main-panel {
    padding: 16px;
  }

  .kb-dialog-footer {
    flex-direction: column;
    align-items: stretch;
  }

  .kb-dialog-actions {
    justify-content: flex-end;
  }

  .kb-textarea {
    min-height: 240px;
  }
}
</style>
