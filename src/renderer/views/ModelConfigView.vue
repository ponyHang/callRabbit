<script setup lang="ts">
import { ref, onMounted, computed } from 'vue'
import { useToast } from '../composables/useToast'
import { useConfirm } from '../composables/useConfirm'
import { useModelStore } from '../stores/model.store'
import type { ModelProviderConfig } from '../../shared/types'
import UiNativeSelect from '../components/common/UiNativeSelect.vue'

const toast = useToast()
const { confirm } = useConfirm()
const modelStore = useModelStore()

type ProviderType = ModelProviderConfig['type']
type Provider = Omit<ModelProviderConfig, 'models'> & { models: string[] }

interface ProviderForm {
  name: string
  type: ProviderType
  baseUrl: string
  apiKey: string
  models: string
}

const providers = ref<Provider[]>([])
const isLoading = ref(false)
const showForm = ref(false)
const editingId = ref<string | null>(null)
const testingId = ref<string | null>(null)
const testResult = ref<{ success: boolean; message: string } | null>(null)

const emptyForm: ProviderForm = {
  name: '',
  type: 'openai',
  baseUrl: '',
  apiKey: '',
  models: ''
}

const form = ref<ProviderForm>({ ...emptyForm })

const providerTypes: Array<{ value: ProviderType; label: string }> = [
  { value: 'openai', label: 'OpenAI' },
  { value: 'claude', label: 'Claude (Anthropic)' },
  { value: 'deepseek', label: 'DeepSeek' },
  { value: 'ollama', label: 'Ollama (本地)' },
  { value: 'custom', label: '自定义' }
]

const presets: Array<{ label: string; type: ProviderType; baseUrl: string; models: string }> = [
  {
    label: 'OpenAI',
    type: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    models: 'gpt-image-1, gpt-4o, gpt-4o-mini, gpt-4-turbo, gpt-3.5-turbo'
  },
  {
    label: 'Claude',
    type: 'claude',
    baseUrl: 'https://api.anthropic.com/v1',
    models: 'claude-opus-4-20250514, claude-sonnet-4-20250514, claude-3-5-haiku-20241022'
  },
  {
    label: 'DeepSeek',
    type: 'deepseek',
    baseUrl: 'https://api.deepseek.com/v1',
    models: 'deepseek-chat, deepseek-reasoner'
  },
  {
    label: 'Ollama',
    type: 'ollama',
    baseUrl: 'http://localhost:11434/v1',
    models: 'llama3, mistral, codellama, qwen2.5'
  }
]

const isEditing = computed(() => editingId.value !== null)
const formTitle = computed(() => isEditing.value ? '编辑供应商' : '添加供应商')
const normalizedModels = computed(() => form.value.models.split(',').map(model => model.trim()).filter(Boolean))
const isApiKeyRequired = computed(() => form.value.type !== 'ollama')
const providerValidationMessage = computed(() => {
  const name = form.value.name.trim()
  const baseUrl = form.value.baseUrl.trim()

  if (!name) return '请输入供应商名称'
  if (!baseUrl) return '请输入接口地址'
  if (!/^https?:\/\//i.test(baseUrl)) return '接口地址需以 http:// 或 https:// 开头'
  if (isApiKeyRequired.value && !form.value.apiKey.trim()) return '除 Ollama 外请输入 API Key'
  if (normalizedModels.value.length === 0) return '请至少填写一个模型'

  return ''
})
const isProviderFormValid = computed(() => !providerValidationMessage.value)

function typeLabel(type: string): string {
  return providerTypes.find(t => t.value === type)?.label ?? type
}

function statusColor(isActive: boolean): string {
  return isActive ? 'var(--color-success)' : 'var(--color-text-muted)'
}

function statusText(isActive: boolean): string {
  return isActive ? '已启用' : '未激活'
}

async function loadProviders() {
  isLoading.value = true
  try {
    const result = await window.api.modelListProviders()
    providers.value = (result ?? []).map(provider => ({
      ...provider,
      models: Array.isArray(provider.models)
        ? provider.models
            .map(model => typeof model === 'string' ? model : String(model.id || model.name || ''))
            .filter(Boolean)
        : []
    }))
  } catch (e) {
    console.error('Failed to load providers:', e)
  } finally {
    isLoading.value = false
  }
}

function openAddForm() {
  editingId.value = null
  form.value = { ...emptyForm }
  testResult.value = null
  showForm.value = true
}

function openEditForm(provider: Provider) {
  editingId.value = provider.id
  form.value = {
    name: provider.name,
    type: provider.type,
    baseUrl: provider.baseUrl,
    apiKey: provider.apiKey,
    models: provider.models.join(', ')
  }
  testResult.value = null
  showForm.value = true
}

function cancelForm() {
  showForm.value = false
  editingId.value = null
  form.value = { ...emptyForm }
  testResult.value = null
}

function applyPreset(preset: typeof presets[0]) {
  form.value.type = preset.type
  form.value.baseUrl = preset.baseUrl
  form.value.models = preset.models
  if (!form.value.name) {
    form.value.name = preset.label
  }
}

async function saveProvider() {
  const data = {
    name: form.value.name.trim(),
    type: form.value.type,
    baseUrl: form.value.baseUrl.trim(),
    apiKey: form.value.apiKey.trim(),
    models: normalizedModels.value,
    isActive: true
  }

  if (providerValidationMessage.value) {
    toast.warning(providerValidationMessage.value)
    return
  }

  try {
    if (isEditing.value) {
      const existing = providers.value.find(p => p.id === editingId.value)
      if (!existing) {
        toast.error('未找到待更新的供应商')
        return
      }
      await window.api.modelUpdateProvider({ ...existing, ...data, id: editingId.value! })
      toast.success('供应商已更新')
    } else {
      await window.api.modelAddProvider(data)
      toast.success('供应商已添加')
    }
    cancelForm()
    await loadProviders()
    // Sync the shared model store so other views (e.g. SettingsView) see updated models
    await modelStore.loadProviders()
  } catch (e) {
    console.error('Failed to save provider:', e)
    toast.error(isEditing.value ? '更新供应商失败' : '添加供应商失败')
  }
}

async function deleteProvider(id: string) {
  if (!await confirm({ title: '删除供应商', message: '确定要删除此供应商吗？此操作不可恢复。', type: 'danger' })) return
  try {
    await window.api.modelDeleteProvider(id)
    providers.value = providers.value.filter(p => p.id !== id)
    // Sync the shared model store so other views see the deletion
    await modelStore.loadProviders()
    toast.success('供应商已删除')
  } catch (e) {
    console.error('Failed to delete provider:', e)
    toast.error('删除供应商失败')
  }
}

async function testProvider(id: string) {
  testingId.value = id
  try {
    const result = await window.api.modelTestConnection(id)
    testResult.value = result ?? { success: false, message: '无响应' }
    if (result?.success) {
      toast.success('连接测试成功')
    } else {
      toast.error('连接测试失败: ' + (result?.message || '未知错误'))
    }
  } catch (e) {
    testResult.value = { success: false, message: String(e) }
    toast.error('连接测试异常')
  } finally {
    testingId.value = null
  }
}

onMounted(() => {
  loadProviders()
})
</script>

<template>
  <div class="model-config-view workspace-page">
    <div class="view-header workspace-hero">
      <div class="header-info workspace-hero-copy">
        <h2 class="view-title">模型配置</h2>
        <p class="view-desc">管理 AI 模型供应商及 API 配置</p>
      </div>
      <button class="btn-primary" @click="openAddForm">
        + 添加供应商
      </button>
    </div>

    <!-- Provider List -->
    <div v-if="isLoading" class="loading-hint">加载中...</div>

    <div v-else-if="providers.length === 0 && !showForm" class="empty-state">
      <p class="empty-text">尚未配置任何模型供应商</p>
      <button class="btn-primary" @click="openAddForm">添加第一个供应商</button>
    </div>

    <div v-else class="provider-grid">
      <div
        v-for="provider in providers"
        :key="provider.id"
        class="provider-card"
      >
        <div class="provider-header">
          <div class="provider-name">{{ provider.name }}</div>
          <span class="type-badge">{{ typeLabel(provider.type) }}</span>
        </div>
        <div class="provider-url">{{ provider.baseUrl }}</div>
        <div class="provider-models">
          <span
            v-for="model in provider.models.slice(0, 3)"
            :key="model"
            class="model-tag"
          >
            {{ model }}
          </span>
          <span v-if="provider.models.length > 3" class="model-tag more">
            +{{ provider.models.length - 3 }}
          </span>
        </div>
        <div class="provider-footer">
          <div class="provider-status">
            <span class="status-dot" :style="{ background: statusColor(provider.isActive) }" />
            <span class="status-label">{{ statusText(provider.isActive) }}</span>
          </div>
          <div class="provider-actions">
            <button class="btn-action" @click="testProvider(provider.id)" :disabled="testingId === provider.id">
              {{ testingId === provider.id ? '测试中...' : '测试' }}
            </button>
            <button class="btn-action" @click="openEditForm(provider)">编辑</button>
            <button class="btn-action danger" @click="deleteProvider(provider.id)">删除</button>
          </div>
        </div>
      </div>
    </div>

    <!-- Add/Edit Form -->
    <Teleport to="body">
      <div v-if="showForm" class="form-overlay" @click.self="cancelForm">
        <div class="form-panel wide-panel">
          <div class="form-header">
            <h3>{{ formTitle }}</h3>
            <button class="btn-close" @click="cancelForm">&times;</button>
          </div>

          <!-- Presets -->
          <div v-if="!isEditing" class="preset-row">
            <span class="preset-label">快速填充：</span>
            <button
              v-for="preset in presets"
              :key="preset.label"
              class="btn-preset"
              @click="applyPreset(preset)"
            >
              {{ preset.label }}
            </button>
          </div>

          <div class="form-body">
            <div class="form-group">
              <label class="form-label">名称</label>
              <input
                v-model="form.name"
                class="form-input"
                placeholder="例：My OpenAI"
              />
            </div>

            <div class="form-group">
              <label class="form-label">类型</label>
              <UiNativeSelect
                v-model="form.type"
                class="form-input"
                width="100%"
                min-width="100%"
                :options="providerTypes"
              />
            </div>

            <div class="form-group">
              <label class="form-label">接口地址（Base URL）</label>
              <input
                v-model="form.baseUrl"
                class="form-input"
                placeholder="https://api.openai.com/v1"
              />
            </div>

            <div class="form-group">
              <label class="form-label">密钥（API Key）</label>
              <input
                v-model="form.apiKey"
                type="password"
                class="form-input"
                placeholder="sk-..."
              />
            </div>

            <div class="form-group">
              <label class="form-label">模型列表 <span class="hint">（逗号分隔）</span></label>
              <input
                v-model="form.models"
                class="form-input"
                placeholder="gpt-4o, gpt-4o-mini"
              />
            </div>
          </div>

          <div v-if="providerValidationMessage" class="form-validation-tip">
            {{ providerValidationMessage }}
          </div>

          <!-- Test Result -->
          <div v-if="testResult" class="test-result" :class="testResult.success ? 'success' : 'error'">
            {{ testResult.success ? '连接成功' : '连接失败' }}：{{ testResult.message }}
          </div>

          <div class="form-footer">
            <button class="btn-secondary" @click="cancelForm">取消</button>
            <button class="btn-primary" :disabled="!isProviderFormValid" @click="saveProvider">
              {{ isEditing ? '更新' : '添加' }}
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.model-config-view {
  padding: 24px;
  max-width: min(960px, calc(100% - 48px));
  margin: 0 auto;
}

.view-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  margin-bottom: 24px;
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
  padding: 8px 20px;
  border-radius: var(--radius);
  background: var(--color-bg-tertiary);
  color: var(--color-text);
  font-size: 14px;
  font-weight: 500;
  transition: background var(--transition);
}

.btn-secondary:hover {
  opacity: 0.85;
}

/* ===== Provider Grid ===== */
.provider-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
  gap: 16px;
}

.provider-card {
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  padding: 18px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  transition: border-color var(--transition);
}

.provider-card:hover {
  border-color: var(--color-primary);
}

.provider-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.provider-name {
  font-size: 15px;
  font-weight: 600;
  color: var(--color-text);
}

.type-badge {
  padding: 2px 10px;
  border-radius: 12px;
  background: var(--color-primary-light);
  color: var(--color-primary);
  font-size: 11px;
  font-weight: 500;
}

.provider-url {
  font-size: 12px;
  color: var(--color-text-muted);
  word-break: break-all;
}

.provider-models {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.model-tag {
  padding: 2px 8px;
  border-radius: 4px;
  background: var(--color-bg-tertiary);
  color: var(--color-text-secondary);
  font-size: 11px;
}

.model-tag.more {
  font-style: italic;
  color: var(--color-text-muted);
}

.provider-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 4px;
  padding-top: 10px;
  border-top: 1px solid var(--color-border);
}

.provider-status {
  display: flex;
  align-items: center;
  gap: 6px;
}

.status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}

.status-label {
  font-size: 12px;
  color: var(--color-text-secondary);
}

.provider-actions {
  display: flex;
  gap: 6px;
}

.btn-action {
  padding: 4px 10px;
  border-radius: 4px;
  background: var(--color-bg-tertiary);
  color: var(--color-text-secondary);
  font-size: 12px;
  transition: all var(--transition);
}

.btn-action:hover {
  color: var(--color-text);
  background: var(--color-border);
}

.btn-action:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.btn-action.danger:hover {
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
  --dialog-height: min(74vh, 620px);
  --dialog-min-height: 420px;
  width: 480px;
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

.preset-row {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 12px 20px;
  border-bottom: 1px solid var(--color-border);
  background: var(--color-bg-secondary);
}

.preset-label {
  font-size: 12px;
  color: var(--color-text-secondary);
  flex-shrink: 0;
}

.btn-preset {
  padding: 4px 12px;
  border-radius: 4px;
  background: var(--color-bg-tertiary);
  color: var(--color-text-secondary);
  font-size: 12px;
  transition: all var(--transition);
}

.btn-preset:hover {
  background: var(--color-primary-light);
  color: var(--color-primary);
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

.form-label .hint {
  font-weight: 400;
  color: var(--color-text-muted);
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

select.form-input {
  cursor: pointer;
}

.test-result {
  flex: 0 0 auto;
  margin: 0 20px;
  padding: 10px 14px;
  border-radius: var(--radius);
  font-size: 13px;
}

.test-result.success {
  background: rgba(34, 197, 94, 0.1);
  color: var(--color-success);
}

.test-result.error {
  background: rgba(239, 68, 68, 0.1);
  color: var(--color-danger);
}

.form-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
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
  gap: 16px;
  padding: 64px 24px;
}

.empty-text {
  font-size: 14px;
  color: var(--color-text-muted);
}
</style>
