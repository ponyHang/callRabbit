import { BrowserWindow, ipcMain } from 'electron'
import { IPC_CHANNELS } from '../../shared/constants/ipc-channels'
import { KnowledgeRepo } from '../database/repositories/knowledge.repository'
import type { KnowledgeItem } from '../../shared/types'
import { selectKnowledgeTrainingFiles, trainKnowledgeFiles } from '../services/knowledge/knowledge-training.service'

export function registerKnowledgeIpc(): void {
  ipcMain.handle(IPC_CHANNELS.KNOWLEDGE_LIST, () => {
    return KnowledgeRepo.list()
  })

  ipcMain.handle(IPC_CHANNELS.KNOWLEDGE_GET, (_event, id: string) => {
    return KnowledgeRepo.getById(id)
  })

  ipcMain.handle(
    IPC_CHANNELS.KNOWLEDGE_ADD,
    (_event, data: Pick<KnowledgeItem, 'title' | 'content' | 'tags' | 'source'>) => {
      return KnowledgeRepo.create(data)
    }
  )

  ipcMain.handle(IPC_CHANNELS.KNOWLEDGE_UPDATE, (_event, item: KnowledgeItem) => {
    KnowledgeRepo.update(item)
  })

  ipcMain.handle(IPC_CHANNELS.KNOWLEDGE_DELETE, (_event, id: string) => {
    KnowledgeRepo.delete(id)
  })

  ipcMain.handle(IPC_CHANNELS.KNOWLEDGE_SEARCH, (_event, query: string) => {
    return KnowledgeRepo.search(query)
  })

  ipcMain.handle(IPC_CHANNELS.KNOWLEDGE_SELECT_FILES, async (event) => {
    const sender = BrowserWindow.fromWebContents(event.sender)
    if (!sender) return []
    return await selectKnowledgeTrainingFiles(sender)
  })

  ipcMain.handle(IPC_CHANNELS.KNOWLEDGE_TRAIN, async (_event, filePaths: string[]) => {
    const safePaths = Array.isArray(filePaths) ? filePaths.filter(p => typeof p === 'string' && p.trim().length > 0) : []
    return await trainKnowledgeFiles(safePaths)
  })
}
