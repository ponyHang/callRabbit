import { ipcMain } from 'electron'
import { IPC_CHANNELS } from '../../shared/constants/ipc-channels'
import { MemoryRepo } from '../database/repositories'
import { logger } from '../../shared/utils/logger'
import type { Memory, MemoryLayer } from '../../shared/types'

const TAG = 'IPC:Memory'

export function registerMemoryIpc(): void {
  ipcMain.handle(IPC_CHANNELS.MEMORY_GET_ALL, () => {
    return MemoryRepo.getAll()
  })

  ipcMain.handle(IPC_CHANNELS.MEMORY_GET_BY_LAYER, (_event, layer: MemoryLayer) => {
    return MemoryRepo.getByLayer(layer)
  })

  ipcMain.handle(IPC_CHANNELS.MEMORY_SEARCH, (_event, query: string) => {
    return MemoryRepo.search(query)
  })

  ipcMain.handle(IPC_CHANNELS.MEMORY_ADD, (_event, memory: Omit<Memory, 'id' | 'createdAt' | 'updatedAt'>) => {
    logger.info(TAG, 'add memory', memory.key)
    const now = Date.now()
    return MemoryRepo.create({
      ...memory,
      createdAt: now,
      updatedAt: now
    })
  })

  ipcMain.handle(IPC_CHANNELS.MEMORY_DELETE, (_event, id: string) => {
    logger.info(TAG, 'delete memory', id)
    MemoryRepo.delete(id)
  })

  ipcMain.handle(IPC_CHANNELS.MEMORY_CLEAR_LAYER, (_event, layer: MemoryLayer) => {
    logger.info(TAG, 'clear layer', layer)
    MemoryRepo.clearLayer(layer)
  })

  ipcMain.handle(IPC_CHANNELS.MEMORY_GET_CONTEXT, (_event, _conversationId: string) => {
    // Build context from relevant memories
    const memories = MemoryRepo.getAll()
    const relevantMemories = memories.filter(m =>
      m.layer === 'semantic' || m.layer === 'user_profile' || m.layer === 'global'
    ).slice(0, 20)

    if (relevantMemories.length === 0) return ''

    return relevantMemories.map(m => `[${m.layer}] ${m.key}: ${m.content}`).join('\n')
  })
}
