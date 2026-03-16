import { app, BrowserWindow, Tray, Menu, nativeImage } from 'electron'
import { join } from 'path'
import { is } from '@electron-toolkit/utils'
import { electronApp, optimizer } from '@electron-toolkit/utils'
import { createMainWindow, getMainWindow } from './window'
import { registerAllIpc } from './ipc'
import { initDatabase } from './database'
import { seedDatabase } from './database/seed'
import { registerAllBuiltinTools } from './services/tools/builtin/register-all'
import { initSkillManager } from './services/skills/skill-manager'
import { startRegistrySync, stopRegistrySync } from './services/skills/skills-hub'
import { initAgentManager } from './services/agents/agent-manager'
import { initMcpManager } from './services/mcp/mcp-manager'
import { startSelfLearning } from './services/learning/self-learning'
import { getConfig } from './services/config/store'
import { startRuntimeHealthMonitor, stopRuntimeHealthMonitor } from './services/runtime/runtime-health.service'
import { startAPIServer, stopAPIServer } from './services/api/api-server'
import { logger } from '../shared/utils/logger'

const TAG = 'Main'

let tray: Tray | null = null
let isQuitting = false

function bindMainWindowLifecycle(win: BrowserWindow): void {
  win.on('close', (event) => {
    if (isQuitting) return
    const minimizeToTray = (getConfig('minimizeToTray') as boolean | undefined) ?? true
    if (minimizeToTray && tray) {
      event.preventDefault()
      win.hide()
      logger.info(TAG, 'Main window hidden to tray')
    }
  })

  win.on('focus', () => win.flashFrame(false))
}

function showOrCreateMainWindow(): BrowserWindow {
  const existing = getMainWindow()
  if (existing && !existing.isDestroyed()) {
    existing.show()
    existing.focus()
    return existing
  }

  const win = createMainWindow()
  bindMainWindowLifecycle(win)
  return win
}

function createTray(): void {
  if (tray) return

  try {
    const iconPath = is.dev
      ? join(__dirname, '../../resources/assets/GoRabbit.png')
      : join(process.resourcesPath, 'assets/GoRabbit.png')
    const icon = nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 })

    const restoreWindow = (): void => {
      const win = showOrCreateMainWindow()
      win.show()
      win.focus()
    }

    tray = new Tray(icon)
    tray.setToolTip('GoRabbit')
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: '显示 GoRabbit', click: restoreWindow },
      { type: 'separator' },
      {
        label: '退出',
        click: () => {
          isQuitting = true
          app.quit()
        }
      }
    ]))
    tray.on('click', restoreWindow)
    logger.info(TAG, 'System tray created')
  } catch (error) {
    logger.warn(TAG, 'Failed to create tray:', error)
  }
}

app.whenReady().then(() => {
  logger.info(TAG, 'GoRabbit starting...')
  Menu.setApplicationMenu(null)

  electronApp.setAppUserModelId('com.gorabbit.app')

  initDatabase()
  logger.info(TAG, 'Database initialized')

  try {
    seedDatabase()
  } catch (error) {
    logger.warn(TAG, 'Seed failed:', error)
  }

  registerAllBuiltinTools()
  logger.info(TAG, 'Built-in tools registered')

  initMcpManager()
    .then(() => logger.info(TAG, 'MCP manager initialized'))
    .catch(error => logger.warn(TAG, 'Failed to initialize MCP manager:', error))

  try {
    initSkillManager()
    logger.info(TAG, 'Skill manager initialized')
  } catch (error) {
    logger.warn(TAG, 'Failed to initialize skill manager:', error)
  }

  try {
    startRegistrySync()
    logger.info(TAG, 'Skills Hub registry sync started')
  } catch (error) {
    logger.warn(TAG, 'Failed to start registry sync:', error)
  }

  try {
    initAgentManager()
    logger.info(TAG, 'Agent manager initialized')
  } catch (error) {
    logger.warn(TAG, 'Failed to initialize agent manager:', error)
  }

  registerAllIpc()
  logger.info(TAG, 'IPC handlers registered')

  try {
    startRuntimeHealthMonitor()
  } catch (error) {
    logger.warn(TAG, 'Failed to initialize runtime health monitor:', error)
  }

  try {
    startSelfLearning()
    logger.info(TAG, 'Self-learning service initialized')
  } catch (error) {
    logger.warn(TAG, 'Failed to start self-learning:', error)
  }

  try {
    const apiEnabled = getConfig('apiServerEnabled') as boolean
    const apiPort = (getConfig('apiServerPort') as number) || 3000
    const apiKey = (getConfig('apiServerKey') as string) || ''

    if (apiEnabled && apiKey) {
      startAPIServer({ enabled: true, port: apiPort, apiKey })
      logger.info(TAG, `API server started on port ${apiPort}`)
    }
  } catch (error) {
    logger.warn(TAG, 'Failed to start API server:', error)
  }

  app.on('browser-window-created', (_event, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  showOrCreateMainWindow()
  createTray()

  app.on('activate', () => {
    const win = showOrCreateMainWindow()
    win.show()
    win.focus()
  })
})

app.on('before-quit', () => {
  isQuitting = true
  void stopRuntimeHealthMonitor('应用退出')
  stopAPIServer()
})

app.on('window-all-closed', () => {
  const minimizeToTray = (getConfig('minimizeToTray') as boolean | undefined) ?? true
  if (!isQuitting && minimizeToTray && tray) {
    logger.info(TAG, 'All windows closed; keep running in tray mode')
    return
  }

  void stopRuntimeHealthMonitor('窗口全部关闭')
  stopRegistrySync()
  stopAPIServer()
  if (tray) {
    tray.destroy()
    tray = null
  }
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
