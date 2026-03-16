import { ipcMain, dialog, app } from 'electron'
import { IPC_CHANNELS } from '../../shared/constants/ipc-channels'
import { getDb, closeDatabase, initDatabase } from '../database'
import { getAllConfig, setConfig } from '../services/config/store'
import { resolveManagedOutputPath } from '../services/storage/resource-storage.service'
import { logger } from '../../shared/utils/logger'
import fs from 'fs'
import path from 'path'

const TAG = 'IPC:Data'
const EXPORT_VERSION = '1.3.0'

interface GoRabbitBackup {
  version: string
  exportedAt: number
  db: string
  config: Record<string, unknown>
  agents: Record<string, string>
  skills: Record<string, string>
}

function readDirFilesAsBase64(dir: string): Record<string, string> {
  const result: Record<string, string> = {}
  if (!fs.existsSync(dir)) return result
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const files = fs.readdirSync(path.join(dir, entry.name))
    for (const file of files) {
      if (file.endsWith('.md')) {
        try {
          const content = fs.readFileSync(path.join(dir, entry.name, file))
          result[`${entry.name}/${file}`] = content.toString('base64')
        } catch { /* skip */ }
      }
    }
  }
  return result
}

export function registerDataIpc(): void {
  ipcMain.handle(IPC_CHANNELS.DATA_EXPORT, async () => {
    logger.info(TAG, 'export started')
    try {
      const suggestedFilePath = resolveManagedOutputPath({
        type: 'exports',
        source: 'data-backup',
        defaultFileName: `gorabbit-backup-${new Date().toISOString().slice(0, 10)}.gorabbit`
      })
      const { filePath, canceled } = await dialog.showSaveDialog({
        title: '导出 GoRabbit 数据',
        defaultPath: suggestedFilePath,
        filters: [{ name: 'GoRabbit 备份', extensions: ['gorabbit'] }]
      })
      if (canceled || !filePath) return { success: false, path: '' }

      const userData = app.getPath('userData')
      const dbPath = path.join(userData, 'gorabbit.db')

      // Create a DB backup via WAL checkpoint then read the file
      const db = getDb()
      db.pragma('wal_checkpoint(FULL)')

      const dbBuffer = fs.readFileSync(dbPath)
      const config = getAllConfig() as unknown as Record<string, unknown>
      const agents = readDirFilesAsBase64(path.join(userData, 'agents'))
      const skills = readDirFilesAsBase64(path.join(userData, 'skills'))

      const backup: GoRabbitBackup = {
        version: EXPORT_VERSION,
        exportedAt: Date.now(),
        db: dbBuffer.toString('base64'),
        config,
        agents,
        skills
      }

      fs.writeFileSync(filePath, JSON.stringify(backup), 'utf-8')
      logger.info(TAG, 'exported to', filePath)
      return { success: true, path: filePath }
    } catch (e) {
      logger.error(TAG, 'export failed:', e)
      return { success: false, path: '', error: String(e) }
    }
  })

  ipcMain.handle(IPC_CHANNELS.DATA_IMPORT, async () => {
    logger.info(TAG, 'import started')
    try {
      const { filePaths, canceled } = await dialog.showOpenDialog({
        title: '导入 GoRabbit 数据',
        filters: [{ name: 'GoRabbit 备份', extensions: ['gorabbit'] }],
        properties: ['openFile']
      })
      if (canceled || !filePaths[0]) return { success: false }

      const raw = fs.readFileSync(filePaths[0], 'utf-8')
      let backup: GoRabbitBackup
      try {
        backup = JSON.parse(raw)
      } catch {
        return { success: false, error: '无效的备份文件格式' }
      }

      if (!backup.version || !backup.db) {
        return { success: false, error: '备份文件内容不完整' }
      }

      const userData = app.getPath('userData')
      const dbPath = path.join(userData, 'gorabbit.db')

      // Close DB, restore, reopen
      closeDatabase()

      // Restore DB
      const dbBuffer = Buffer.from(backup.db, 'base64')
      fs.writeFileSync(dbPath, dbBuffer)

      // Restore config
      if (backup.config && typeof backup.config === 'object') {
        for (const [key, value] of Object.entries(backup.config)) {
          try {
            setConfig(key as any, value as any)
          } catch { /* ignore unknown keys */ }
        }
      }

      // Restore agents
      if (backup.agents) {
        for (const [relPath, b64] of Object.entries(backup.agents)) {
          const fullPath = path.join(userData, 'agents', relPath)
          fs.mkdirSync(path.dirname(fullPath), { recursive: true })
          fs.writeFileSync(fullPath, Buffer.from(b64, 'base64'))
        }
      }

      // Restore skills
      if (backup.skills) {
        for (const [relPath, b64] of Object.entries(backup.skills)) {
          const fullPath = path.join(userData, 'skills', relPath)
          fs.mkdirSync(path.dirname(fullPath), { recursive: true })
          fs.writeFileSync(fullPath, Buffer.from(b64, 'base64'))
        }
      }

      // Reinitialize DB
      initDatabase()

      logger.info(TAG, 'import completed')
      return { success: true }
    } catch (e) {
      logger.error(TAG, 'import failed:', e)
      // Try to reinitialize DB if it was closed
      try { initDatabase() } catch { /* ignore */ }
      return { success: false, error: String(e) }
    }
  })
}
