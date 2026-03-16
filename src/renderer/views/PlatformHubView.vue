<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useToast } from '../composables/useToast'
import type { Platform } from '../../shared/types'

const toast = useToast()

const platforms = ref<Platform[]>([])
const installingPlatform = ref<string | null>(null)
const loading = ref(true)
const showConfigModal = ref(false)
const configPlatform = ref<Platform | null>(null)
const configForm = ref({
  apiKey: '',
  apiEndpoint: ''
})
const showTerminal = ref(false)
const terminalLogs = ref<string[]>([])
const runningPlatforms = ref<Set<string>>(new Set())

async function loadPlatforms() {
  try {
    loading.value = true
    const dbPlatforms = await window.api.platformList()

    const presetPlatforms = [
      {
        name: 'copaw',
        displayName: 'CoPaw',
        description: 'AI协作平台，提供多模态AI能力、团队协作工具和智能工作流引擎',
        icon: '🐾',
        website: 'https://copaw.ai',
        features: ['多模态AI', '团队协作', '智能工作流', 'API集成']
      },
      {
        name: 'openclaw',
        displayName: 'OpenClaw',
        description: '开源AI开发平台，支持自定义模型、插件生态和本地部署',
        icon: '🦅',
        website: 'https://openclaw.org',
        features: ['开源生态', '自定义模型', '插件系统', '本地部署']
      }
    ]

    platforms.value = presetPlatforms.map(preset => {
      const dbPlatform = dbPlatforms.find(p => p.name === preset.name)
      return {
        id: dbPlatform?.id || preset.name,
        name: preset.name,
        displayName: preset.displayName,
        description: preset.description,
        icon: preset.icon,
        website: preset.website,
        status: dbPlatform?.status || 'not_installed',
        config: dbPlatform?.config || {},
        apiKey: dbPlatform?.apiKey,
        apiEndpoint: dbPlatform?.apiEndpoint,
        installedAt: dbPlatform?.installedAt,
        createdAt: dbPlatform?.createdAt || Date.now(),
        updatedAt: dbPlatform?.updatedAt || Date.now(),
        features: preset.features
      } as Platform & { features: string[] }
    })
  } catch (error: any) {
    toast.error(`加载平台列表失败: ${error.message}`)
  } finally {
    loading.value = false
  }
}

async function installPlatform(platform: Platform & { features?: string[] }) {
  if (platform.status === 'installed' || platform.status === 'installing') {
    return
  }

  installingPlatform.value = platform.id
  platform.status = 'installing'

  showTerminal.value = true
  terminalLogs.value = []
  addTerminalLog(`开始安装 ${platform.displayName}...`)

  try {
    await new Promise(resolve => setTimeout(resolve, 500))
    addTerminalLog('正在下载平台SDK...')
    await new Promise(resolve => setTimeout(resolve, 800))
    addTerminalLog('正在配置环境...')
    await new Promise(resolve => setTimeout(resolve, 600))
    addTerminalLog('正在初始化服务...')

    const result = await window.api.platformInstall(platform.name)

    if (result.success) {
      addTerminalLog(`✓ ${result.message}`)
      toast.success(result.message)
      await loadPlatforms()
    } else {
      addTerminalLog(`✗ ${result.message}`)
      toast.error(result.message)
      platform.status = 'error'
    }
  } catch (error: any) {
    addTerminalLog(`✗ 安装失败: ${error.message}`)
    toast.error(`安装失败: ${error.message}`)
    platform.status = 'error'
  } finally {
    installingPlatform.value = null
  }
}

function openConfigModal(platform: Platform) {
  configPlatform.value = platform
  configForm.value = {
    apiKey: platform.apiKey || '',
    apiEndpoint: platform.apiEndpoint || ''
  }
  showConfigModal.value = true
}

async function saveConfig() {
  if (!configPlatform.value) return

  try {
    const result = await window.api.platformUpdateConfig(configPlatform.value.id, {
      apiKey: configForm.value.apiKey,
      apiEndpoint: configForm.value.apiEndpoint
    })

    if (result.success) {
      toast.success('配置已保存')
      showConfigModal.value = false
      await loadPlatforms()
    } else {
      toast.error(result.message || '保存配置失败')
    }
  } catch (error: any) {
    toast.error(`保存配置失败: ${error.message}`)
  }
}

async function startPlatform(platform: Platform) {
  if (!platform.apiKey) {
    toast.warning('请先配置API Key')
    openConfigModal(platform)
    return
  }

  addTerminalLog(`启动 ${platform.displayName}...`)
  showTerminal.value = true

  try {
    addTerminalLog('正在连接API服务...')
    addTerminalLog(`API Endpoint: ${platform.apiEndpoint || '默认地址'}`)
    addTerminalLog('正在验证凭证...')

    const result = await window.api.platformStart(platform.id)

    if (result.success) {
      addTerminalLog(`✓ ${result.message}`)
      runningPlatforms.value.add(platform.id)
      toast.success(result.message || `${platform.displayName} 已启动`)

      // Open dashboard URL if available
      if (result.url) {
        addTerminalLog(`正在打开管理页面: ${result.url}`)
        window.open(result.url, '_blank')
      }
    } else {
      addTerminalLog(`✗ ${result.message}`)
      toast.error(result.message || '启动失败')
    }
  } catch (error: any) {
    addTerminalLog(`✗ 启动失败: ${error.message}`)
    toast.error(`启动失败: ${error.message}`)
  }
}

async function stopPlatform(platform: Platform) {
  addTerminalLog(`停止 ${platform.displayName}...`)
  showTerminal.value = true

  try {
    addTerminalLog('正在断开连接...')

    const result = await window.api.platformStop(platform.id)

    if (result.success) {
      addTerminalLog(`✓ ${result.message}`)
      runningPlatforms.value.delete(platform.id)
      toast.success(result.message || `${platform.displayName} 已停止`)
    } else {
      addTerminalLog(`✗ ${result.message}`)
      toast.error(result.message || '停止失败')
    }
  } catch (error: any) {
    addTerminalLog(`✗ 停止失败: ${error.message}`)
    toast.error(`停止失败: ${error.message}`)
  }
}

function addTerminalLog(message: string) {
  terminalLogs.value.push(`[${new Date().toLocaleTimeString()}] ${message}`)
}

onMounted(() => {
  loadPlatforms()
})
</script>

<template>
  <div class="platform-hub">
    <div class="hub-header">
      <div class="header-left">
        <h1 class="hub-title">开放平台</h1>
        <p class="hub-subtitle">连接第三方AI平台，扩展能力边界</p>
      </div>
      <div class="header-stats">
        <div class="stat-item">
          <span class="stat-value">{{ platforms.filter(p => p.status === 'installed').length }}</span>
          <span class="stat-label">已安装</span>
        </div>
        <div class="stat-divider"></div>
        <div class="stat-item">
          <span class="stat-value">{{ platforms.length }}</span>
          <span class="stat-label">可用平台</span>
        </div>
      </div>
    </div>

    <div v-if="loading" class="hub-loading">
      <div class="loading-spinner"></div>
      <p>加载中...</p>
    </div>

    <div v-else class="hub-grid">
      <div
        v-for="platform in platforms"
        :key="platform.id"
        class="platform-card"
        :class="`status-${platform.status}`"
      >
        <div class="card-badge" v-if="platform.status === 'installed'">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M20 6L9 17l-5-5"/>
          </svg>
        </div>

        <div class="card-icon">{{ platform.icon }}</div>

        <h3 class="card-title">{{ platform.displayName }}</h3>
        <p class="card-desc">{{ platform.description }}</p>

        <div v-if="platform.features" class="card-tags">
          <span v-for="(tag, i) in platform.features.slice(0, 3)" :key="i" class="tag">
            {{ tag }}
          </span>
        </div>

        <div class="card-footer">
          <template v-if="platform.status === 'not_installed'">
            <button class="btn btn-primary" @click="installPlatform(platform)">
              安装平台
            </button>
          </template>

          <template v-else-if="platform.status === 'installing'">
            <button class="btn btn-loading" disabled>
              <span class="btn-spinner"></span>
              安装中
            </button>
          </template>

          <template v-else-if="platform.status === 'installed'">
            <button class="btn btn-secondary" @click="openConfigModal(platform)">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="3"/>
                <path d="M12 1v6m0 6v6M1 12h6m6 0h6"/>
              </svg>
              配置
            </button>
            <button
              v-if="!runningPlatforms.has(platform.id)"
              class="btn btn-success"
              @click="startPlatform(platform)"
            >
              <svg viewBox="0 0 24 24" fill="currentColor">
                <path d="M8 5v14l11-7z"/>
              </svg>
              启动
            </button>
            <button
              v-else
              class="btn btn-warning"
              @click="stopPlatform(platform)"
            >
              <svg viewBox="0 0 24 24" fill="currentColor">
                <rect x="6" y="6" width="12" height="12"/>
              </svg>
              停止
            </button>
          </template>

          <template v-else-if="platform.status === 'error'">
            <button class="btn btn-danger" @click="installPlatform(platform)">
              重试安装
            </button>
          </template>
        </div>

        <a v-if="platform.website" :href="platform.website" target="_blank" class="card-link">
          访问官网
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6M15 3h6v6M10 14L21 3"/>
          </svg>
        </a>
      </div>
    </div>

    <!-- Config Modal -->
    <div v-if="showConfigModal" class="modal-overlay" @click="showConfigModal = false">
      <div class="modal-content" @click.stop>
        <div class="modal-header">
          <h2>配置 {{ configPlatform?.displayName }}</h2>
          <button class="modal-close" @click="showConfigModal = false">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M18 6L6 18M6 6l12 12"/>
            </svg>
          </button>
        </div>

        <div class="modal-body">
          <div class="form-group">
            <label>API Endpoint</label>
            <input
              v-model="configForm.apiEndpoint"
              type="text"
              placeholder="https://api.example.com/v1"
            />
          </div>

          <div class="form-group">
            <label>API Key</label>
            <input
              v-model="configForm.apiKey"
              type="password"
              placeholder="sk-..."
            />
          </div>
        </div>

        <div class="modal-footer">
          <button class="btn btn-secondary" @click="showConfigModal = false">
            取消
          </button>
          <button class="btn btn-primary" @click="saveConfig">
            保存
          </button>
        </div>
      </div>
    </div>

    <!-- Terminal -->
    <div v-if="showTerminal" class="terminal-overlay">
      <div class="terminal-window">
        <div class="terminal-header">
          <span>终端输出</span>
          <button @click="showTerminal = false">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M18 6L6 18M6 6l12 12"/>
            </svg>
          </button>
        </div>
        <div class="terminal-body">
          <div v-for="(log, i) in terminalLogs" :key="i" class="terminal-line">
            {{ log }}
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.platform-hub {
  height: 100%;
  display: flex;
  flex-direction: column;
  background: var(--color-bg);
}

.hub-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 32px 40px;
  border-bottom: 1px solid var(--color-border);
  background: var(--color-bg-secondary);
}

.header-left {
  flex: 1;
}

.hub-title {
  font-size: 28px;
  font-weight: 600;
  color: var(--color-text);
  margin: 0 0 8px 0;
}

.hub-subtitle {
  font-size: 14px;
  color: var(--color-text-secondary);
  margin: 0;
}

.header-stats {
  display: flex;
  gap: 24px;
  align-items: center;
}

.stat-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
}

.stat-value {
  font-size: 24px;
  font-weight: 600;
  color: var(--color-primary);
}

.stat-label {
  font-size: 12px;
  color: var(--color-text-tertiary);
}

.stat-divider {
  width: 1px;
  height: 32px;
  background: var(--color-border);
}

.hub-loading {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 16px;
  color: var(--color-text-secondary);
}

.loading-spinner {
  width: 32px;
  height: 32px;
  border: 3px solid var(--color-border);
  border-top-color: var(--color-primary);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.hub-grid {
  flex: 1;
  overflow-y: auto;
  padding: 40px;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(340px, 1fr));
  gap: 24px;
  align-content: start;
}

.platform-card {
  position: relative;
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border);
  border-radius: 12px;
  padding: 28px;
  display: flex;
  flex-direction: column;
  gap: 16px;
  transition: all 0.2s ease;
}

.platform-card:hover {
  border-color: var(--color-primary);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.08);
  transform: translateY(-2px);
}

.platform-card.status-installed {
  border-color: var(--color-success);
}

.card-badge {
  position: absolute;
  top: 16px;
  right: 16px;
  width: 24px;
  height: 24px;
  background: var(--color-success);
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: white;
}

.card-badge svg {
  width: 14px;
  height: 14px;
}

.card-icon {
  font-size: 48px;
  line-height: 1;
}

.card-title {
  font-size: 20px;
  font-weight: 600;
  color: var(--color-text);
  margin: 0;
}

.card-desc {
  font-size: 13px;
  color: var(--color-text-secondary);
  line-height: 1.6;
  margin: 0;
  flex: 1;
}

.card-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.tag {
  padding: 4px 10px;
  background: var(--color-bg-tertiary);
  border: 1px solid var(--color-border);
  border-radius: 6px;
  font-size: 11px;
  color: var(--color-text-secondary);
}

.card-footer {
  display: flex;
  gap: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--color-border);
}

.btn {
  flex: 1;
  padding: 10px 16px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s ease;
  border: none;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
}

.btn svg {
  width: 14px;
  height: 14px;
}

.btn-primary {
  background: var(--color-primary);
  color: white;
}

.btn-primary:hover {
  opacity: 0.9;
}

.btn-secondary {
  background: var(--color-bg-tertiary);
  color: var(--color-text);
  border: 1px solid var(--color-border);
}

.btn-secondary:hover {
  background: var(--color-bg);
}

.btn-success {
  background: var(--color-success);
  color: white;
}

.btn-success:hover {
  opacity: 0.9;
}

.btn-warning {
  background: var(--color-warning);
  color: white;
}

.btn-warning:hover {
  opacity: 0.9;
}

.btn-danger {
  background: var(--color-danger);
  color: white;
}

.btn-danger:hover {
  opacity: 0.9;
}

.btn-loading {
  background: var(--color-bg-tertiary);
  color: var(--color-text-secondary);
  cursor: not-allowed;
}

.btn-spinner {
  width: 14px;
  height: 14px;
  border: 2px solid var(--color-border);
  border-top-color: var(--color-text-secondary);
  border-radius: 50%;
  animation: spin 0.6s linear infinite;
}

.card-link {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 8px;
  font-size: 12px;
  color: var(--color-primary);
  text-decoration: none;
  transition: opacity 0.2s ease;
}

.card-link:hover {
  opacity: 0.8;
}

.card-link svg {
  width: 12px;
  height: 12px;
}

/* Modal */
.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
}

.modal-content {
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border);
  border-radius: 12px;
  width: 90%;
  max-width: 500px;
  max-height: 80vh;
  display: flex;
  flex-direction: column;
}

.modal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 20px 24px;
  border-bottom: 1px solid var(--color-border);
}

.modal-header h2 {
  font-size: 18px;
  font-weight: 600;
  color: var(--color-text);
  margin: 0;
}

.modal-close {
  width: 32px;
  height: 32px;
  border: none;
  background: transparent;
  color: var(--color-text-secondary);
  cursor: pointer;
  border-radius: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s ease;
}

.modal-close:hover {
  background: var(--color-bg-tertiary);
}

.modal-close svg {
  width: 18px;
  height: 18px;
}

.modal-body {
  flex: 1;
  overflow-y: auto;
  padding: 24px;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.form-group label {
  font-size: 13px;
  font-weight: 500;
  color: var(--color-text);
}

.form-group input {
  padding: 10px 12px;
  background: var(--color-bg);
  border: 1px solid var(--color-border);
  border-radius: 8px;
  font-size: 14px;
  color: var(--color-text);
  transition: all 0.2s ease;
}

.form-group input:focus {
  outline: none;
  border-color: var(--color-primary);
}

.modal-footer {
  display: flex;
  gap: 12px;
  padding: 20px 24px;
  border-top: 1px solid var(--color-border);
}

.modal-footer .btn {
  flex: 1;
}

/* Terminal */
.terminal-overlay {
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  z-index: 999;
}

.terminal-window {
  background: #1e1e1e;
  border-top: 1px solid #333;
  max-height: 300px;
  display: flex;
  flex-direction: column;
}

.terminal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 16px;
  background: #252526;
  border-bottom: 1px solid #333;
  color: #ccc;
  font-size: 13px;
}

.terminal-header button {
  width: 24px;
  height: 24px;
  border: none;
  background: transparent;
  color: #ccc;
  cursor: pointer;
  border-radius: 4px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.terminal-header button:hover {
  background: #333;
}

.terminal-header button svg {
  width: 14px;
  height: 14px;
}

.terminal-body {
  flex: 1;
  overflow-y: auto;
  padding: 12px 16px;
  font-family: 'Consolas', 'Monaco', monospace;
  font-size: 12px;
  line-height: 1.6;
}

.terminal-line {
  color: #d4d4d4;
  white-space: pre-wrap;
  word-break: break-all;
}

@media (max-width: 900px) {
  .hub-header {
    flex-direction: column;
    align-items: flex-start;
    gap: 20px;
  }

  .hub-grid {
    grid-template-columns: 1fr;
    padding: 24px;
  }
}
</style>
