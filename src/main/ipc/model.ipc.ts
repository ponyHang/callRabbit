import { ipcMain } from 'electron'
import { IPC_CHANNELS } from '../../shared/constants/ipc-channels'
import { ModelProviderRepo } from '../database/repositories'
import { logger } from '../../shared/utils/logger'
import type { ModelProviderConfig } from '../../shared/types'

const TAG = 'IPC:Model'

const BROWSER_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
  Connection: 'keep-alive'
}

export function registerModelIpc(): void {
  ipcMain.handle(IPC_CHANNELS.MODEL_LIST_PROVIDERS, () => {
    logger.debug(TAG, 'listProviders')
    return ModelProviderRepo.list()
  })

  ipcMain.handle(IPC_CHANNELS.MODEL_ADD_PROVIDER, (_event, provider: Omit<ModelProviderConfig, 'id'>) => {
    logger.info(TAG, 'addProvider', provider.name)
    return ModelProviderRepo.create(provider as any)
  })

  ipcMain.handle(IPC_CHANNELS.MODEL_UPDATE_PROVIDER, (_event, provider: ModelProviderConfig) => {
    logger.info(TAG, 'updateProvider', provider.id)
    ModelProviderRepo.update(provider as any)
  })

  ipcMain.handle(IPC_CHANNELS.MODEL_DELETE_PROVIDER, (_event, id: string) => {
    logger.info(TAG, 'deleteProvider', id)
    ModelProviderRepo.delete(id)
  })

  ipcMain.handle(IPC_CHANNELS.MODEL_TEST_CONNECTION, async (_event, id: string) => {
    logger.info(TAG, 'testConnection', id)
    const provider = ModelProviderRepo.getById(id)
    if (!provider) {
      return { success: false, message: 'Provider not found' }
    }

    try {
      const url = `${provider.baseUrl.replace(/\/$/, '')}/models`
      const response = await fetch(url, {
        headers: {
          'Authorization': `Bearer ${provider.apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...BROWSER_HEADERS
        },
        signal: AbortSignal.timeout(10000)
      })

      const ct = response.headers.get('content-type') || ''
      if (ct.includes('text/html')) {
        return { success: false, message: '被中转站防火墙拦截，请检查URL或更换中转站' }
      }

      if (response.ok) {
        return { success: true, message: '连接成功' }
      } else {
        const text = await response.text()
        return { success: false, message: `HTTP ${response.status}: ${text.slice(0, 200)}` }
      }
    } catch (error: any) {
      return { success: false, message: error.message || '连接失败' }
    }
  })

  ipcMain.handle(IPC_CHANNELS.MODEL_LIST_MODELS, async (_event, providerId: string) => {
    const provider = ModelProviderRepo.getById(providerId)
    if (!provider) return []

    try {
      const url = `${provider.baseUrl.replace(/\/$/, '')}/models`
      const response = await fetch(url, {
        headers: {
          'Authorization': `Bearer ${provider.apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...BROWSER_HEADERS
        },
        signal: AbortSignal.timeout(10000)
      })

      if (response.ok) {
        const data = await response.json() as { data?: { id: string }[] }
        return data.data?.map(m => m.id) || []
      }
      return []
    } catch {
      return []
    }
  })
}
