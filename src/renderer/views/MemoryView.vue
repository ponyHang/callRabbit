<script setup lang="ts">
import { ref, onMounted, computed } from 'vue'
import { useToast } from '../composables/useToast'
import type { MemoryLayer as StoreMemoryLayer } from '../../shared/types'
import UiNativeSelect from '../components/common/UiNativeSelect.vue'

const toast = useToast()

type MemoryLayer = 'all' | 'conversation' | 'session' | 'semantic' | 'user_profile' | 'global'

interface MemoryItem {
  id: string
  key: string
  content: string
  layer: string
  createdAt: number
  updatedAt: number
  source?: string
  conversationId?: string
  relevanceScore?: number
  expiresAt?: number
}

interface MemoryForm {
  key: string
  content: string
  layer: StoreMemoryLayer
}

const memories = ref<MemoryItem[]>([])
const isLoading = ref(false)
const activeLayer = ref<MemoryLayer>('all')
const searchQuery = ref('')
const isSearching = ref(false)
const showAddForm = ref(false)

const emptyForm: MemoryForm = {
  key: '',
  content: '',
  layer: 'global'
}

const form = ref<MemoryForm>({ ...emptyForm })
const memoryValidationMessage = computed(() => {
  if (!form.value.key.trim()) return '请输入记忆键名'
  if (!form.value.content.trim()) return '请输入记忆内容'
  return ''
})
const isMemoryFormValid = computed(() => !memoryValidationMessage.value)

const layers: { value: MemoryLayer; label: string }[] = [
  { value: 'all', label: '全部' },
  { value: 'conversation', label: '对话' },
  { value: 'session', label: '会话' },
  { value: 'semantic', label: '语义' },
  { value: 'user_profile', label: '用户画像' },
  { value: 'global', label: '全局' }
]

const writableLayers = layers.filter(l => l.value !== 'all')
const writableLayerOptions = writableLayers.map(layer => ({ value: layer.value, label: layer.label }))

const layerColors: Record<string, string> = {
  conversation: 'var(--color-primary)',
  session: 'var(--color-success)',
  semantic: 'var(--color-warning)',
  user_profile: '#e879f9',
  global: 'var(--color-danger)'
}

function layerLabel(layer: string): string {
  return layers.find(l => l.value === layer)?.label ?? layer
}

function layerColor(layer: string): string {
  return layerColors[layer] ?? 'var(--color-text-muted)'
}

const filteredMemories = computed(() => {
  return memories.value
})

function truncate(text: string, max: number): string {
  return text.length > max ? text.slice(0, max) + '...' : text
}

function formatTime(timestamp: number): string {
  try {
    const d = new Date(timestamp)
    return d.toLocaleString('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    })
  } catch {
    return ''
  }
}

async function loadMemories() {
  isLoading.value = true
  try {
    let result
    if (activeLayer.value === 'all') {
      result = await window.api.memoryGetAll()
    } else {
      result = await window.api.memoryGetByLayer(activeLayer.value)
    }
    memories.value = result ?? []
  } catch (e) {
    console.error('Failed to load memories:', e)
  } finally {
    isLoading.value = false
  }
}

async function searchMemories() {
  const query = searchQuery.value.trim()
  if (!query) {
    await loadMemories()
    return
  }

  isSearching.value = true
  try {
    const result = await window.api.memorySearch(query)
    memories.value = result ?? []
  } catch (e) {
    console.error('Failed to search memories:', e)
  } finally {
    isSearching.value = false
  }
}

async function switchLayer(layer: MemoryLayer) {
  activeLayer.value = layer
  searchQuery.value = ''
  await loadMemories()
}

function openAddForm() {
  form.value = { ...emptyForm }
  showAddForm.value = true
}

function cancelAddForm() {
  showAddForm.value = false
  form.value = { ...emptyForm }
}

async function addMemory() {
  const data = {
    key: form.value.key.trim(),
    content: form.value.content.trim(),
    layer: form.value.layer
  }

  if (memoryValidationMessage.value) {
    toast.warning(memoryValidationMessage.value)
    return
  }

  try {
    await window.api.memoryAdd(data)
    cancelAddForm()
    await loadMemories()
    toast.success('记忆已添加')
  } catch (e) {
    console.error('Failed to add memory:', e)
    toast.error('添加记忆失败')
  }
}

async function deleteMemory(id: string) {
  try {
    await window.api.memoryDelete(id)
    memories.value = memories.value.filter(m => m.id !== id)
    toast.success('记忆已删除')
  } catch (e) {
    console.error('Failed to delete memory:', e)
    toast.error('删除记忆失败')
  }
}

function handleSearchKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter') {
    searchMemories()
  }
}

onMounted(() => {
  loadMemories()
})
</script>

<template>
  <div class="memory-view workspace-page">
    <div class="view-header workspace-hero">
      <div class="header-info workspace-hero-copy">
        <h2 class="view-title">记忆管理</h2>
        <p class="view-desc">查看和管理多层级记忆系统</p>
      </div>
      <button class="btn-primary" @click="openAddForm">+ 添加记忆</button>
    </div>

    <!-- Search Bar -->
    <div class="search-bar">
      <div class="search-input-wrapper">
        <svg class="search-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="11" cy="11" r="8" /><path d="M21 21l-4.35-4.35" />
        </svg>
        <input
          v-model="searchQuery"
          class="search-input"
          placeholder="搜索记忆内容..."
          @keydown="handleSearchKeydown"
        />
        <button
          v-if="searchQuery"
          class="search-clear"
          @click="searchQuery = ''; loadMemories()"
        >
          &times;
        </button>
      </div>
      <button class="btn-search" :disabled="isSearching" @click="searchMemories">
        {{ isSearching ? '搜索中...' : '搜索' }}
      </button>
    </div>

    <!-- Layer Tabs -->
    <div class="layer-tabs">
      <button
        v-for="layer in layers"
        :key="layer.value"
        class="tab-btn"
        :class="{ active: activeLayer === layer.value }"
        @click="switchLayer(layer.value)"
      >
        {{ layer.label }}
        <span v-if="layer.value === 'all'" class="tab-count">{{ memories.length }}</span>
      </button>
    </div>

    <!-- Memory List -->
    <div v-if="isLoading" class="loading-hint">加载中...</div>

    <div v-else-if="filteredMemories.length === 0" class="empty-state">
      <p class="empty-text">
        {{ searchQuery ? '未找到匹配的记忆' : '当前层级暂无记忆' }}
      </p>
    </div>

    <div v-else class="memory-list">
      <div
        v-for="item in filteredMemories"
        :key="item.id"
        class="memory-card"
      >
        <div class="memory-header">
          <span class="memory-key">{{ item.key }}</span>
          <span
            class="layer-badge"
            :style="{ background: layerColor(item.layer) + '20', color: layerColor(item.layer) }"
          >
            {{ layerLabel(item.layer) }}
          </span>
        </div>
        <div class="memory-content">{{ truncate(item.content, 200) }}</div>
        <div class="memory-footer">
          <span class="memory-time">{{ formatTime(item.createdAt) }}</span>
          <button class="btn-delete" @click="deleteMemory(item.id)">删除</button>
        </div>
      </div>
    </div>

    <!-- Add Memory Form -->
    <Teleport to="body">
      <div v-if="showAddForm" class="form-overlay" @click.self="cancelAddForm">
        <div class="form-panel wide-panel">
          <div class="form-header">
            <h3>添加记忆</h3>
            <button class="btn-close" @click="cancelAddForm">&times;</button>
          </div>

          <div class="form-body">
            <div class="form-group">
              <label class="form-label">键名</label>
              <input v-model="form.key" class="form-input" placeholder="例：user_preference" />
            </div>

            <div class="form-group">
              <label class="form-label">层级</label>
              <UiNativeSelect
                v-model="form.layer"
                class="form-input"
                width="100%"
                min-width="100%"
                :options="writableLayerOptions"
              />
            </div>

            <div class="form-group">
              <label class="form-label">内容</label>
              <textarea
                v-model="form.content"
                class="form-textarea"
                rows="5"
                placeholder="输入记忆内容..."
              />
            </div>
          </div>

          <div v-if="memoryValidationMessage" class="form-validation-tip">
            {{ memoryValidationMessage }}
          </div>

          <div class="form-footer">
            <button class="btn-secondary" @click="cancelAddForm">取消</button>
            <button class="btn-primary" :disabled="!isMemoryFormValid" @click="addMemory">添加</button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.memory-view {
  padding: 24px;
  max-width: 900px;
  margin: 0 auto;
}

.view-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  margin-bottom: 20px;
  gap: 16px;
}

.view-title {
  font-size: 20px;
  font-weight: 600;
  color: var(--color-text);
  margin-bottom: 4px;
}

.view-desc {
  font-size: 13px;
  color: var(--color-text-secondary);
}

.btn-primary {
  padding: 8px 20px;
  border-radius: var(--radius);
  background: var(--color-primary);
  color: #fff;
  font-size: 14px;
  font-weight: 500;
  transition: background var(--transition);
  white-space: nowrap;
}

.btn-primary:hover {
  background: var(--color-primary-hover);
}

.btn-secondary {
  padding: 8px 16px;
  border-radius: var(--radius);
  background: var(--color-bg-tertiary);
  color: var(--color-text);
  font-size: 14px;
  transition: opacity var(--transition);
}

.btn-secondary:hover {
  opacity: 0.85;
}

/* ===== Search Bar ===== */
.search-bar {
  display: flex;
  gap: 8px;
  margin-bottom: 16px;
}

.search-input-wrapper {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 12px;
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  transition: border-color var(--transition);
}

.search-input-wrapper:focus-within {
  border-color: var(--color-primary);
}

.search-icon {
  flex-shrink: 0;
  color: var(--color-text-muted);
}

.search-input {
  flex: 1;
  border: none;
  background: transparent;
  color: var(--color-text);
  font-size: 14px;
  padding: 9px 0;
}

.search-input::placeholder {
  color: var(--color-text-muted);
}

.search-clear {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: var(--color-bg-tertiary);
  color: var(--color-text-muted);
  font-size: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.search-clear:hover {
  color: var(--color-text);
}

.btn-search {
  padding: 0 16px;
  border-radius: var(--radius);
  background: var(--color-bg-tertiary);
  color: var(--color-text);
  font-size: 13px;
  transition: all var(--transition);
  white-space: nowrap;
}

.btn-search:hover:not(:disabled) {
  background: var(--color-border);
}

.btn-search:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

/* ===== Layer Tabs ===== */
.layer-tabs {
  display: flex;
  gap: 4px;
  margin-bottom: 20px;
  padding-bottom: 1px;
  border-bottom: 1px solid var(--color-border);
}

.tab-btn {
  padding: 8px 16px;
  border-radius: var(--radius) var(--radius) 0 0;
  background: transparent;
  color: var(--color-text-secondary);
  font-size: 13px;
  font-weight: 500;
  transition: all var(--transition);
  position: relative;
  display: flex;
  align-items: center;
  gap: 6px;
}

.tab-btn:hover {
  color: var(--color-text);
  background: var(--color-bg-secondary);
}

.tab-btn.active {
  color: var(--color-primary);
  background: var(--color-primary-light);
}

.tab-btn.active::after {
  content: '';
  position: absolute;
  bottom: -1px;
  left: 0;
  right: 0;
  height: 2px;
  background: var(--color-primary);
  border-radius: 1px 1px 0 0;
}

.tab-count {
  font-size: 11px;
  padding: 0 6px;
  border-radius: 10px;
  background: var(--color-bg-tertiary);
  color: var(--color-text-muted);
}

.tab-btn.active .tab-count {
  background: var(--color-primary);
  color: #fff;
}

/* ===== Memory List ===== */
.memory-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.memory-card {
  padding: 14px 16px;
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  transition: border-color var(--transition);
}

.memory-card:hover {
  border-color: var(--color-primary);
}

.memory-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
  gap: 8px;
}

.memory-key {
  font-size: 13px;
  font-weight: 600;
  color: var(--color-text);
  font-family: 'Fira Code', 'Consolas', monospace;
}

.layer-badge {
  padding: 2px 10px;
  border-radius: 10px;
  font-size: 11px;
  font-weight: 500;
  flex-shrink: 0;
}

.memory-content {
  font-size: 13px;
  color: var(--color-text-secondary);
  line-height: 1.6;
  margin-bottom: 10px;
  word-break: break-word;
}

.memory-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-top: 8px;
  border-top: 1px solid var(--color-border);
}

.memory-time {
  font-size: 11px;
  color: var(--color-text-muted);
}

.btn-delete {
  padding: 3px 10px;
  border-radius: 4px;
  background: transparent;
  color: var(--color-text-muted);
  font-size: 12px;
  transition: all var(--transition);
}

.btn-delete:hover {
  background: var(--color-danger);
  color: #fff;
}

/* ===== Form Overlay ===== */
.form-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.4);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 100;
}

.form-panel {
  --dialog-width: 520px;
  --dialog-height: min(68vh, 520px);
  --dialog-min-height: 340px;
  width: 460px;
  max-height: 80vh;
  background: var(--color-bg);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  box-shadow: var(--shadow);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.form-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 20px;
  border-bottom: 1px solid var(--color-border);
}

.form-header h3 {
  font-size: 16px;
  font-weight: 600;
}

.btn-close {
  width: 28px;
  height: 28px;
  border-radius: 4px;
  background: transparent;
  color: var(--color-text-muted);
  font-size: 20px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.btn-close:hover {
  background: var(--color-bg-tertiary);
  color: var(--color-text);
}

.form-body {
  min-height: 0;
  padding: 16px 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  overflow-y: auto;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.form-label {
  font-size: 13px;
  font-weight: 500;
  color: var(--color-text-secondary);
}

.form-input {
  padding: 8px 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-bg);
  color: var(--color-text);
  font-size: 14px;
  transition: border-color var(--transition);
}

.form-input:focus {
  border-color: var(--color-primary);
}

.form-textarea {
  padding: 10px 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-bg);
  color: var(--color-text);
  font-size: 13px;
  line-height: 1.6;
  resize: vertical;
  transition: border-color var(--transition);
}

.form-textarea:focus {
  border-color: var(--color-primary);
}

.form-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  flex-wrap: wrap;
  padding: 14px 20px;
  border-top: 1px solid var(--color-border);
}

/* ===== Empty & Loading ===== */
.loading-hint {
  padding: 48px;
  text-align: center;
  color: var(--color-text-muted);
  font-size: 14px;
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 48px 24px;
}

.empty-text {
  font-size: 14px;
  color: var(--color-text-muted);
}
</style>
