import { dialog, ipcMain, shell } from 'electron'
import { IPC_CHANNELS } from '../../shared/constants/ipc-channels'
import { logger } from '../../shared/utils/logger'
import { ensureStorageRootPath, getDefaultStorageRootPath, getStorageRootPath } from '../services/storage/resource-storage.service'

const TAG = 'IPC:Config'

export function registerConfigIpc(): void {
  const Store = require('electron-store')
  const store = new Store({ name: 'gorabbit-config' })

  ipcMain.handle(IPC_CHANNELS.CONFIG_GET, (_event, key: string) => {
    logger.debug(TAG, 'get', key)
    return store.get(key)
  })

  ipcMain.handle(IPC_CHANNELS.CONFIG_SET, (_event, key: string, value: unknown) => {
    logger.debug(TAG, 'set', key, value)
    store.set(key, value)
  })

  ipcMain.handle(IPC_CHANNELS.CONFIG_GET_ALL, () => {
    logger.debug(TAG, 'getAll')
    return store.store
  })

  ipcMain.handle(IPC_CHANNELS.CONFIG_GET_DEFAULT_STORAGE_ROOT, () => {
    logger.debug(TAG, 'getDefaultStorageRoot')
    return getDefaultStorageRootPath()
  })

  ipcMain.handle(IPC_CHANNELS.CONFIG_PICK_DIRECTORY, async (_event, initialPath?: string) => {
    const resolvedInitialPath = typeof initialPath === 'string' && initialPath.trim() ? initialPath.trim() : getStorageRootPath()
    const result = await dialog.showOpenDialog({
      title: '选择资源存储目录',
      defaultPath: resolvedInitialPath,
      properties: ['openDirectory']
    })
    return result.canceled || result.filePaths.length === 0 ? null : result.filePaths[0]
  })

  ipcMain.handle(IPC_CHANNELS.CONFIG_OPEN_DIRECTORY, async (_event, dirPath?: string) => {
    try {
      const target = typeof dirPath === 'string' && dirPath.trim() ? dirPath.trim() : ensureStorageRootPath()
      const resolved = require('path').resolve(target)
      require('fs').mkdirSync(resolved, { recursive: true })
      const message = await shell.openPath(resolved)
      return { success: !message, path: resolved, message: message || undefined }
    } catch (error: any) {
      return { success: false, message: error?.message || '打开目录失败' }
    }
  })
}
