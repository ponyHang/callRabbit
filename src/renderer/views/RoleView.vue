<script setup lang="ts">
import { ref, onMounted, computed } from 'vue'
import { useToast } from '../composables/useToast'
import { useConfirm } from '../composables/useConfirm'
import type { Role } from '../../shared/types'

const toast = useToast()
const { confirm } = useConfirm()

interface RoleForm {
  name: string
  description: string
  icon: string
  systemPrompt: string
}

const roles = ref<Role[]>([])
const isLoading = ref(false)
const showForm = ref(false)
const editingRole = ref<Role | null>(null)
const selectedRole = ref<Role | null>(null)
const showEditor = ref(false)
const editedPrompt = ref('')

const emptyForm: RoleForm = {
  name: '',
  description: '',
  icon: 'robot',
  systemPrompt: ''
}

const form = ref<RoleForm>({ ...emptyForm })

const defaultIcons = [
  'robot', 'brain', 'code', 'book', 'pen', 'chat',
  'star', 'shield', 'magic', 'gear', 'user', 'light'
]

const iconMap: Record<string, string> = {
  robot: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="10" rx="2"/><path d="M12 11V7"/><circle cx="12" cy="5" r="2"/><path d="M7 15h.01"/><path d="M17 15h.01"/></svg>`,
  brain: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M9.5 2A2.5 2.5 0 0 1 12 4.5v15a2.5 2.5 0 0 1-4.96-.44 2.5 2.5 0 0 1-2.96-3.08 3 3 0 0 1-.34-5.58 2.5 2.5 0 0 1 1.32-4.24 2.5 2.5 0 0 1 4.44-2.1Z"/><path d="M14.5 2A2.5 2.5 0 0 0 12 4.5v15a2.5 2.5 0 0 0 4.96-.44 2.5 2.5 0 0 0 2.96-3.08 3 3 0 0 0 .34-5.58 2.5 2.5 0 0 0-1.32-4.24 2.5 2.5 0 0 0-4.44-2.1Z"/></svg>`,
  code: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>`,
  book: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>`,
  pen: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="m16.5 3.5 4 4L7 21H3v-4z"/></svg>`,
  chat: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>`,
  star: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`,
  shield: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`,
  magic: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="m15 5 1 1"/><path d="m21 11-1 1"/><path d="m18 2-1 1"/><path d="M3 22 12 13"/><path d="m7 21 1-1"/><path d="M10 10 8 12"/><path d="M19 9a5 5 0 0 0-5-5"/></svg>`,
  gear: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>`,
  user: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M20 21a8 8 0 1 0-16 0"/></svg>`,
  light: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/></svg>`
}

const iconAccentMap: Record<string, string> = {
  robot: '#5b8cff',
  brain: '#d96bff',
  code: '#36c2ff',
  book: '#31c48d',
  pen: '#ff9f43',
  chat: '#94a3b8',
  star: '#f6c445',
  shield: '#4f8dfd',
  magic: '#f59e0b',
  gear: '#8b5cf6',
  user: '#7c3aed',
  light: '#fbbf24'
}

const isEditing = computed(() => editingRole.value !== null)
const roleValidationMessage = computed(() => {
  if (!form.value.name.trim()) return '请输入角色名称'
  if (!form.value.systemPrompt.trim()) return '请输入系统提示词'
  return ''
})
const isRoleFormValid = computed(() => !roleValidationMessage.value)
const promptValidationMessage = computed(() => {
  if (selectedRole.value?.isBuiltin) return ''
  if (!editedPrompt.value.trim()) return '系统提示词不能为空'
  return ''
})
const isPromptFormValid = computed(() => !promptValidationMessage.value)

function getIconDisplay(icon?: string): string {
  const resolved = icon || 'robot'
  return iconMap[resolved] || iconMap.robot
}

function getIconAccentStyle(icon?: string): Record<string, string> {
  const resolved = icon || 'robot'
  const accent = iconAccentMap[resolved] || iconAccentMap.robot
  return {
    '--icon-accent': accent,
    '--icon-accent-bg': `linear-gradient(180deg, color-mix(in srgb, ${accent} 12%, var(--color-bg)) 0%, color-mix(in srgb, ${accent} 8%, var(--color-bg-secondary)) 100%)`
  }
}

async function loadRoles() {
  isLoading.value = true
  try {
    const result = await window.api.roleList()
    roles.value = result ?? []
  } catch (e) {
    console.error('Failed to load roles:', e)
  } finally {
    isLoading.value = false
  }
}

function openCreateForm() {
  editingRole.value = null
  form.value = { ...emptyForm }
  showForm.value = true
}

function openEditForm(role: Role) {
  editingRole.value = role
  form.value = {
    name: role.name,
    description: role.description,
    icon: role.icon || 'robot',
    systemPrompt: role.systemPrompt
  }
  showForm.value = true
}

function cancelForm() {
  showForm.value = false
  editingRole.value = null
  form.value = { ...emptyForm }
}

function viewRole(role: Role) {
  selectedRole.value = role
  editedPrompt.value = role.systemPrompt
  showEditor.value = true
}

function closeEditor() {
  showEditor.value = false
  selectedRole.value = null
}

async function savePrompt() {
  if (!selectedRole.value) return
  if (promptValidationMessage.value) {
    toast.warning(promptValidationMessage.value)
    return
  }
  try {
    const updated = { ...selectedRole.value, systemPrompt: editedPrompt.value.trim(), updatedAt: Date.now() }
    await window.api.roleUpdate(updated)
    selectedRole.value.systemPrompt = editedPrompt.value.trim()
    closeEditor()
    await loadRoles()
    toast.success('提示词已保存')
  } catch (e) {
    console.error('Failed to update prompt:', e)
    toast.error('保存提示词失败')
  }
}

async function saveRole() {
  const data: Omit<Role, 'id' | 'createdAt' | 'updatedAt'> = {
    name: form.value.name.trim(),
    description: form.value.description.trim(),
    icon: form.value.icon,
    systemPrompt: form.value.systemPrompt.trim(),
    isBuiltin: editingRole.value?.isBuiltin ?? false,
    variables: editingRole.value?.variables ? { ...editingRole.value.variables } : {},
  }

  if (roleValidationMessage.value) {
    toast.warning(roleValidationMessage.value)
    return
  }

  try {
    if (isEditing.value && editingRole.value) {
      const updated = { ...editingRole.value, ...data, variables: editingRole.value.variables ?? {}, updatedAt: Date.now() }
      await window.api.roleUpdate(updated)
      toast.success('角色已更新')
    } else {
      await window.api.roleCreate(data)
      toast.success('角色已创建')
    }
    cancelForm()
    await loadRoles()
  } catch (e) {
    console.error('Failed to save role:', e)
    toast.error(isEditing.value ? '更新角色失败' : '创建角色失败')
  }
}

async function deleteRole(id: string) {
  if (!await confirm({ title: '删除角色', message: '确定要删除此角色吗？此操作不可恢复。', type: 'danger' })) return
  try {
    await window.api.roleDelete(id)
    roles.value = roles.value.filter(r => r.id !== id)
    toast.success('角色已删除')
  } catch (e) {
    console.error('Failed to delete role:', e)
    toast.error('删除角色失败')
  }
}

async function duplicateRole(role: Role) {
  try {
    const copy = {
      name: `${role.name} (副本)`,
      description: role.description,
      icon: role.icon || 'robot',
      systemPrompt: role.systemPrompt,
      isBuiltin: false,
      variables: role.variables ? { ...role.variables } : {}
    }
    await window.api.roleCreate(copy)
    await loadRoles()
    toast.success('已复制为自定义角色')
  } catch (e) {
    console.error('Failed to duplicate role:', e)
    toast.error('复制角色失败')
  }
}

async function exportRoles() {
  if (!selectedRole.value) {
    toast.warning('请先选择要导出的角色')
    return
  }
  try {
    const filePath = `${selectedRole.value.name}.md`
    await window.api.roleExport(selectedRole.value.id, filePath)
    toast.success('角色已导出')
  } catch (e) {
    console.error('Failed to export roles:', e)
    toast.error('导出角色失败')
  }
}

async function importRoles() {
  toast.info('导入功能需要文件选择对话框，暂未实现')
}

onMounted(() => {
  loadRoles()
})
</script>

<template>
  <div class="role-view workspace-page">
    <div class="view-header workspace-hero">
      <div class="header-info workspace-hero-copy">
        <h2 class="view-title">角色管理</h2>
        <p class="view-desc">管理 AI 角色模板及系统提示词</p>
      </div>
      <div class="header-actions workspace-hero-actions">
        <button class="btn-secondary" @click="importRoles">导入</button>
        <button class="btn-secondary" @click="exportRoles">导出</button>
        <button class="btn-primary" @click="openCreateForm">+ 创建角色</button>
      </div>
    </div>

    <!-- Loading -->
    <div v-if="isLoading" class="loading-hint">加载中...</div>

    <!-- Empty -->
    <div v-else-if="roles.length === 0 && !showForm" class="empty-state">
      <p class="empty-text">尚未创建任何角色</p>
      <button class="btn-primary" @click="openCreateForm">创建第一个角色</button>
    </div>

    <!-- Role Grid -->
    <div v-else class="role-grid">
      <div
        v-for="role in roles"
        :key="role.id"
        class="role-card"
        @click="viewRole(role)"
      >
        <div class="role-icon" :style="getIconAccentStyle(role.icon)" v-html="getIconDisplay(role.icon)" />
        <div class="role-body">
          <div class="role-name-row">
            <span class="role-name">{{ role.name }}</span>
            <span v-if="role.isBuiltin" class="built-in-badge">内置</span>
          </div>
          <p class="role-desc">{{ role.description || '暂无描述' }}</p>
        </div>
        <div class="role-actions" @click.stop>
          <button v-if="role.isBuiltin" class="btn-icon" title="复制为自定义" @click="duplicateRole(role)">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
          </button>
          <button v-if="!role.isBuiltin" class="btn-icon" title="编辑" @click="openEditForm(role)">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
          </button>
          <button v-if="!role.isBuiltin" class="btn-icon danger" title="删除" @click="deleteRole(role.id)">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
          </button>
        </div>
      </div>
    </div>

    <!-- Create/Edit Form -->
    <Teleport to="body">
      <div v-if="showForm" class="form-overlay" @click.self="cancelForm">
        <div class="form-panel wide-panel">
          <div class="form-header">
            <h3>{{ isEditing ? '编辑角色' : '创建角色' }}</h3>
            <button class="btn-close" @click="cancelForm">&times;</button>
          </div>

          <div class="form-body">
            <div class="form-group">
              <label class="form-label">角色名称</label>
              <input v-model="form.name" class="form-input" placeholder="例：代码专家" />
            </div>

            <div class="form-group">
              <label class="form-label">描述</label>
              <input v-model="form.description" class="form-input" placeholder="简短描述角色的能力" />
            </div>

            <div class="form-group">
              <label class="form-label">图标</label>
              <div class="icon-picker">
                <button
                  v-for="icon in defaultIcons"
                  :key="icon"
                  class="icon-option"
                  :class="{ active: form.icon === icon }"
                  :style="getIconAccentStyle(icon)"
                  @click="form.icon = icon"
                  v-html="getIconDisplay(icon)"
                />
              </div>
            </div>

            <div class="form-group">
              <label class="form-label">系统提示词 <span class="hint">（支持 Markdown）</span></label>
              <textarea
                v-model="form.systemPrompt"
                class="form-textarea"
                rows="8"
                placeholder="输入系统提示词以定义角色行为..."
              />
            </div>
          </div>

          <div v-if="roleValidationMessage" class="form-validation-tip">
            {{ roleValidationMessage }}
          </div>

          <div class="form-footer">
            <button class="btn-secondary" @click="cancelForm">取消</button>
            <button class="btn-primary" :disabled="!isRoleFormValid" @click="saveRole">
              {{ isEditing ? '更新' : '创建' }}
            </button>
          </div>
        </div>
      </div>
    </Teleport>

    <!-- Prompt Editor -->
    <Teleport to="body">
      <div v-if="showEditor && selectedRole" class="form-overlay" @click.self="closeEditor">
        <div class="form-panel editor-panel xl-panel">
          <div class="form-header">
            <div class="editor-title-row">
              <span class="editor-icon" :style="getIconAccentStyle(selectedRole.icon)" v-html="getIconDisplay(selectedRole.icon)" />
              <h3>{{ selectedRole.name }}</h3>
            </div>
            <button class="btn-close" @click="closeEditor">&times;</button>
          </div>

          <div class="form-body">
            <div class="form-group">
              <label class="form-label">系统提示词</label>
              <textarea
                v-model="editedPrompt"
                class="form-textarea"
                rows="14"
                :readonly="selectedRole.isBuiltin"
                :placeholder="selectedRole.isBuiltin ? '' : '编辑系统提示词...'"
              />
            </div>
          </div>

          <div v-if="promptValidationMessage" class="form-validation-tip">
            {{ promptValidationMessage }}
          </div>

          <div class="form-footer">
            <button class="btn-secondary" @click="closeEditor">关闭</button>
            <button v-if="!selectedRole.isBuiltin" class="btn-primary" :disabled="!isPromptFormValid" @click="savePrompt">保存</button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.role-view {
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

.header-actions {
  display: flex;
  gap: 8px;
  flex-shrink: 0;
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
  white-space: nowrap;
}

.btn-secondary:hover {
  opacity: 0.85;
}

/* ===== Role Grid ===== */
.role-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 14px;
}

.role-card {
  display: flex;
  align-items: flex-start;
  gap: 14px;
  padding: 16px;
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  cursor: pointer;
  transition: all var(--transition);
}

.role-card:hover {
  border-color: var(--color-primary);
  box-shadow: var(--shadow);
}

.role-icon {
  --icon-accent: var(--color-primary);
  --icon-accent-bg: linear-gradient(180deg, color-mix(in srgb, var(--icon-accent) 12%, var(--color-bg)) 0%, color-mix(in srgb, var(--icon-accent) 8%, var(--color-bg-secondary)) 100%);
  flex-shrink: 0;
  width: 54px;
  height: 54px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 16px;
  border: 1px solid color-mix(in srgb, var(--icon-accent) 22%, var(--color-border));
  background: var(--icon-accent-bg);
  color: var(--icon-accent);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.24), 0 10px 24px color-mix(in srgb, var(--icon-accent) 16%, transparent);
}

.role-icon svg {
  width: 24px;
  height: 24px;
}

.role-body {
  flex: 1;
  min-width: 0;
}

.role-name-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
}

.role-name {
  font-size: 14px;
  font-weight: 600;
  color: var(--color-text);
}

.built-in-badge {
  padding: 1px 8px;
  border-radius: 10px;
  background: var(--color-primary-light);
  color: var(--color-primary);
  font-size: 10px;
  font-weight: 500;
}

.role-desc {
  font-size: 12px;
  color: var(--color-text-secondary);
  line-height: 1.5;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.role-actions {
  display: flex;
  gap: 4px;
  flex-shrink: 0;
  opacity: 0;
  transition: opacity var(--transition);
}

.role-card:hover .role-actions {
  opacity: 1;
}

.btn-icon {
  width: 28px;
  height: 28px;
  border-radius: 4px;
  background: var(--color-bg-tertiary);
  color: var(--color-text-secondary);
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all var(--transition);
}

.btn-icon:hover {
  color: var(--color-text);
}

.btn-icon.danger:hover {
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
  --dialog-width: 540px;
  --dialog-height: min(76vh, 680px);
  --dialog-min-height: 460px;
  width: 500px;
  max-height: 85vh;
  background: var(--color-bg);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  box-shadow: var(--shadow);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.editor-panel {
  --dialog-width: 720px;
  --dialog-height: min(82vh, 820px);
  --dialog-min-height: 560px;
  width: 600px;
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

.editor-title-row {
  display: flex;
  align-items: center;
  gap: 10px;
}

.editor-icon {
  --icon-accent: var(--color-primary);
  --icon-accent-bg: linear-gradient(180deg, color-mix(in srgb, var(--icon-accent) 12%, var(--color-bg)) 0%, color-mix(in srgb, var(--icon-accent) 8%, var(--color-bg-secondary)) 100%);
  width: 42px;
  height: 42px;
  border-radius: 14px;
  border: 1px solid color-mix(in srgb, var(--icon-accent) 22%, var(--color-border));
  background: var(--icon-accent-bg);
  color: var(--icon-accent);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.2), 0 8px 18px color-mix(in srgb, var(--icon-accent) 14%, transparent);
}

.editor-icon svg {
  width: 20px;
  height: 20px;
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

.form-textarea {
  padding: 10px 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-bg);
  color: var(--color-text);
  font-size: 13px;
  line-height: 1.6;
  resize: vertical;
  font-family: 'Fira Code', 'Consolas', monospace;
  transition: border-color var(--transition);
}

.form-textarea:focus {
  border-color: var(--color-primary);
}

.form-textarea[readonly] {
  background: var(--color-bg-secondary);
  cursor: default;
}

.icon-picker {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 10px;
  padding: 12px;
  border-radius: 18px;
  border: 1px solid color-mix(in srgb, var(--color-border) 86%, transparent);
  background: linear-gradient(180deg, color-mix(in srgb, var(--color-bg-secondary) 96%, white 4%) 0%, color-mix(in srgb, var(--color-bg) 98%, transparent) 100%);
}

.icon-option {
  --icon-accent: var(--color-primary);
  --icon-accent-bg: linear-gradient(180deg, color-mix(in srgb, var(--icon-accent) 12%, var(--color-bg)) 0%, color-mix(in srgb, var(--icon-accent) 8%, var(--color-bg-secondary)) 100%);
  width: 44px;
  height: 44px;
  border-radius: 14px;
  border: 1px solid color-mix(in srgb, var(--color-border) 86%, transparent);
  background: linear-gradient(180deg, color-mix(in srgb, var(--color-bg) 12%, white 88%) 0%, color-mix(in srgb, var(--color-bg-secondary) 96%, transparent) 100%);
  color: color-mix(in srgb, var(--icon-accent) 84%, var(--color-text) 16%);
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.36), 0 6px 16px rgba(var(--color-shadow-rgb), 0.06);
  transition: transform var(--transition), border-color var(--transition), background var(--transition), box-shadow var(--transition), color var(--transition);
}

.icon-option svg {
  width: 20px;
  height: 20px;
}

.icon-option:hover {
  transform: translateY(-1px);
  border-color: color-mix(in srgb, var(--icon-accent) 28%, var(--color-border));
  background: var(--icon-accent-bg);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.28), 0 12px 22px color-mix(in srgb, var(--icon-accent) 12%, transparent);
}

.icon-option.active {
  border-color: color-mix(in srgb, var(--icon-accent) 34%, var(--color-border));
  background: var(--icon-accent-bg);
  color: var(--icon-accent);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.32), 0 14px 24px color-mix(in srgb, var(--icon-accent) 16%, transparent);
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
  gap: 16px;
  padding: 64px 24px;
}

.empty-text {
  font-size: 14px;
  color: var(--color-text-muted);
}

[data-theme='dark'] .icon-picker {
  border-color: var(--border-float);
  background: linear-gradient(180deg, color-mix(in srgb, var(--surface-card-strong) 95%, rgba(255, 255, 255, 0.04) 5%) 0%, color-mix(in srgb, var(--surface-card-muted) 98%, rgba(0, 0, 0, 0.1) 2%) 100%);
}

[data-theme='dark'] .icon-option {
  border-color: var(--border-float);
  background: linear-gradient(180deg, color-mix(in srgb, var(--surface-card-strong) 96%, rgba(255, 255, 255, 0.04) 4%) 0%, color-mix(in srgb, var(--surface-card-muted) 98%, rgba(0, 0, 0, 0.08) 2%) 100%);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.06), 0 10px 20px rgba(0, 0, 0, 0.22);
}

[data-theme='dark'] .icon-option:hover,
[data-theme='dark'] .icon-option.active,
[data-theme='dark'] .role-icon,
[data-theme='dark'] .editor-icon {
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08), 0 14px 26px rgba(0, 0, 0, 0.28);
}

</style>
