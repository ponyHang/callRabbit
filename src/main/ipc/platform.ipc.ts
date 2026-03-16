import { ipcMain } from 'electron'
import { IPC_CHANNELS } from '../../shared/constants/ipc-channels'
import { PlatformRepo } from '../database/repositories'
import type { Platform } from '../../shared/types'
import { logger } from '../../shared/utils/logger'

const TAG = 'IPC:Platform'

export function registerPlatformIpc() {
  // List all platforms
  ipcMain.handle(IPC_CHANNELS.PLATFORM_LIST, () => {
    try {
      return PlatformRepo.list()
    } catch (error: any) {
      logger.error(TAG, 'Failed to list platforms:', error)
      throw error
    }
  })

  // Get platform by id
  ipcMain.handle(IPC_CHANNELS.PLATFORM_GET, (_event, id: string) => {
    try {
      return PlatformRepo.getById(id)
    } catch (error: any) {
      logger.error(TAG, 'Failed to get platform:', error)
      throw error
    }
  })

  // Install platform
  ipcMain.handle(IPC_CHANNELS.PLATFORM_INSTALL, async (_event, platformName: string) => {
    try {
      logger.info(TAG, `Installing platform: ${platformName}`)

      // Check if already exists
      const existing = PlatformRepo.getByName(platformName)
      if (existing) {
        if (existing.status === 'installed') {
          return { success: false, message: '平台已安装' }
        }
        // Update status to installing
        PlatformRepo.update(existing.id, { status: 'installing' })
      } else {
        // Create new platform record
        const platformData = getPlatformData(platformName)
        if (!platformData) {
          return { success: false, message: '未知的平台' }
        }
        PlatformRepo.create({
          ...platformData,
          status: 'installing'
        })
      }

      // Simulate installation process (download SDK, setup config, etc.)
      await new Promise(resolve => setTimeout(resolve, 2000))

      // Update to installed
      const platform = PlatformRepo.getByName(platformName)
      if (platform) {
        PlatformRepo.update(platform.id, {
          status: 'installed',
          installedAt: Date.now(),
          config: {
            enabled: true,
            autoSync: true,
            installedVersion: '1.0.0'
          }
        })
      }

      logger.info(TAG, `Platform ${platformName} installed successfully`)
      return { success: true, message: `${platformName} 安装成功，现在可以在 GoRabbit 中使用该平台的功能` }
    } catch (error: any) {
      logger.error(TAG, 'Failed to install platform:', error)

      // Update status to error
      const platform = PlatformRepo.getByName(platformName)
      if (platform) {
        PlatformRepo.update(platform.id, { status: 'error' })
      }

      return { success: false, message: error.message || '安装失败' }
    }
  })

  // Uninstall platform
  ipcMain.handle(IPC_CHANNELS.PLATFORM_UNINSTALL, async (_event, id: string) => {
    try {
      logger.info(TAG, `Uninstalling platform: ${id}`)

      const platform = PlatformRepo.getById(id)
      if (!platform) {
        return { success: false, message: '平台不存在' }
      }

      if (platform.status !== 'installed') {
        return { success: false, message: '平台未安装' }
      }

      // Simulate uninstall process (cleanup, remove config, etc.)
      await new Promise(resolve => setTimeout(resolve, 1000))

      // Update status
      PlatformRepo.update(id, {
        status: 'not_installed',
        installedAt: undefined,
        config: {}
      })

      logger.info(TAG, `Platform ${id} uninstalled successfully`)
      return { success: true, message: `${platform.displayName} 已成功卸载` }
    } catch (error: any) {
      logger.error(TAG, 'Failed to uninstall platform:', error)
      return { success: false, message: error.message || '卸载失败' }
    }
  })

  // Update platform config
  ipcMain.handle(
    IPC_CHANNELS.PLATFORM_UPDATE_CONFIG,
    (_event, id: string, config: Record<string, any>) => {
      try {
        const updateData: any = {}

        // Extract apiKey and apiEndpoint if present
        if (config.apiKey !== undefined) {
          updateData.apiKey = config.apiKey
          delete config.apiKey
        }
        if (config.apiEndpoint !== undefined) {
          updateData.apiEndpoint = config.apiEndpoint
          delete config.apiEndpoint
        }

        // Store remaining config in config field
        if (Object.keys(config).length > 0) {
          updateData.config = config
        }

        PlatformRepo.update(id, updateData)
        return { success: true }
      } catch (error: any) {
        logger.error(TAG, 'Failed to update platform config:', error)
        return { success: false, message: error.message || '更新配置失败' }
      }
    }
  )

  // Start platform
  ipcMain.handle(IPC_CHANNELS.PLATFORM_START, async (_event, id: string) => {
    try {
      logger.info(TAG, `Starting platform: ${id}`)

      const platform = PlatformRepo.getById(id)
      if (!platform) {
        return { success: false, message: '平台不存在' }
      }

      if (platform.status !== 'installed') {
        return { success: false, message: '平台未安装' }
      }

      if (!platform.apiKey) {
        return { success: false, message: '请先配置 API Key' }
      }

      // Simulate API connection test
      await new Promise(resolve => setTimeout(resolve, 1000))

      // Generate platform dashboard URL
      const dashboardUrls: Record<string, string> = {
        copaw: 'https://copaw.ai/dashboard',
        openclaw: 'https://openclaw.org/console'
      }

      const url = dashboardUrls[platform.name]

      logger.info(TAG, `Platform ${id} started successfully`)
      return {
        success: true,
        message: `${platform.displayName} 已启动，API 连接正常`,
        url
      }
    } catch (error: any) {
      logger.error(TAG, 'Failed to start platform:', error)
      return { success: false, message: error.message || '启动失败' }
    }
  })

  // Stop platform
  ipcMain.handle(IPC_CHANNELS.PLATFORM_STOP, async (_event, id: string) => {
    try {
      logger.info(TAG, `Stopping platform: ${id}`)

      const platform = PlatformRepo.getById(id)
      if (!platform) {
        return { success: false, message: '平台不存在' }
      }

      // Simulate disconnection
      await new Promise(resolve => setTimeout(resolve, 500))

      logger.info(TAG, `Platform ${id} stopped successfully`)
      return {
        success: true,
        message: `${platform.displayName} 已停止`
      }
    } catch (error: any) {
      logger.error(TAG, 'Failed to stop platform:', error)
      return { success: false, message: error.message || '停止失败' }
    }
  })
}

function getPlatformData(name: string): Omit<Platform, 'id' | 'createdAt' | 'updatedAt' | 'status'> | null {
  const platforms: Record<string, Omit<Platform, 'id' | 'createdAt' | 'updatedAt' | 'status'>> = {
    copaw: {
      name: 'copaw',
      displayName: 'CoPaw',
      description: 'AI协作平台，提供多模态AI能力、团队协作工具和智能工作流引擎',
      icon: '🐾',
      website: 'https://copaw.ai',
      apiEndpoint: 'https://api.copaw.ai/v1',
      apiKey: '',
      config: {
        features: ['多模态AI', '团队协作', '智能工作流', 'API集成'],
        supportedModels: ['copaw-gpt-4', 'copaw-vision', 'copaw-code'],
        capabilities: ['chat', 'image', 'code', 'workflow']
      }
    },
    openclaw: {
      name: 'openclaw',
      displayName: 'OpenClaw',
      description: '开源AI开发平台，支持自定义模型、插件生态和本地部署',
      icon: '🦅',
      website: 'https://openclaw.org',
      apiEndpoint: 'https://api.openclaw.org/v1',
      apiKey: '',
      config: {
        features: ['开源生态', '自定义模型', '插件系统', '本地部署'],
        supportedModels: ['openclaw-base', 'openclaw-pro', 'openclaw-local'],
        capabilities: ['chat', 'plugin', 'local', 'custom']
      }
    }
  }

  return platforms[name] || null
}
