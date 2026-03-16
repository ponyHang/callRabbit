import { ipcMain } from 'electron'
import { readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import { IPC_CHANNELS } from '../../shared/constants/ipc-channels'
import { RoleRepo } from '../database/repositories'
import { logger } from '../../shared/utils/logger'
import { resolveManagedOutputPath } from '../services/storage/resource-storage.service'
import { resolveBuiltinResourceDir } from '../services/hub/builtin-resource-dir'
import type { Role } from '../../shared/types'

const TAG = 'IPC:Role'

export function registerRoleIpc(): void {
  ipcMain.handle(IPC_CHANNELS.ROLE_LIST, () => {
    return RoleRepo.list()
  })

  ipcMain.handle(IPC_CHANNELS.ROLE_GET, (_event, id: string) => {
    return RoleRepo.getById(id)
  })

  ipcMain.handle(IPC_CHANNELS.ROLE_CREATE, (_event, role: Omit<Role, 'id' | 'createdAt' | 'updatedAt'>) => {
    logger.info(TAG, 'create role', role.name)
    return RoleRepo.create(role as any)
  })

  ipcMain.handle(IPC_CHANNELS.ROLE_UPDATE, (_event, role: Role) => {
    logger.info(TAG, 'update role', role.id)
    RoleRepo.update(role as any)
  })

  ipcMain.handle(IPC_CHANNELS.ROLE_DELETE, (_event, id: string) => {
    logger.info(TAG, 'delete role', id)
    RoleRepo.delete(id)
  })

  ipcMain.handle(IPC_CHANNELS.ROLE_IMPORT, (_event, filePath: string) => {
    const content = readFileSync(filePath, 'utf-8')
    const name = filePath.split(/[\\/]/).pop()?.replace(/\.md$/, '') || '导入角色'
    return RoleRepo.create({
      name,
      description: '从文件导入',
      systemPrompt: content,
      isBuiltin: false,
      createdAt: Date.now(),
      updatedAt: Date.now()
    } as any)
  })

  ipcMain.handle(IPC_CHANNELS.ROLE_EXPORT, (_event, id: string, filePath: string) => {
    const role = RoleRepo.getById(id)
    if (role) {
      const resolvedOutputPath = resolveManagedOutputPath({
        type: 'documents',
        source: 'role-export',
        requestedPath: filePath,
        defaultFileName: `${role.name}.md`
      })
      writeFileSync(resolvedOutputPath, role.systemPrompt, 'utf-8')
    }
  })

  ipcMain.handle(IPC_CHANNELS.ROLE_GET_BUILTINS, () => {
    const templatesDir = resolveBuiltinResourceDir('templates')
    const builtinTemplates = [
      { file: 'assistant.md', name: '通用助手', icon: '🤖', description: '通用AI助手，擅长多种任务' },
      { file: 'coder.md', name: '编程助手', icon: '💻', description: '专业编程助手，支持多语言开发' },
      { file: 'translator.md', name: '翻译专家', icon: '🌐', description: '多语言翻译，准确流畅' },
      { file: 'writer.md', name: '写作助手', icon: '✍️', description: '创意写作与文案编辑' },
      { file: 'data-analyst.md', name: '数据分析专家', icon: '📊', description: 'Excel/SQL/Python 数据处理与统计分析' },
      { file: 'product-manager.md', name: '产品经理', icon: '📋', description: '需求分析、用户故事与PRD编写' },
      { file: 'devops.md', name: '运维专家', icon: '🔧', description: '系统运维、CI/CD与容器编排' },
      { file: 'designer.md', name: '设计顾问', icon: '🎨', description: 'UI/UX设计、配色方案与交互评审' },
      { file: 'tutor.md', name: '教育导师', icon: '🎓', description: '知识讲解、学习规划与答疑辅导' },
      { file: 'researcher.md', name: '学术研究员', icon: '🔬', description: '文献综述、研究方法与学术写作' }
    ]

    return builtinTemplates.map(t => {
      try {
        const content = readFileSync(join(templatesDir, t.file), 'utf-8')
        return {
          id: `builtin-${t.file.replace('.md', '')}`,
          name: t.name,
          description: t.description,
          systemPrompt: content,
          icon: t.icon,
          isBuiltin: true,
          createdAt: 0,
          updatedAt: 0
        }
      } catch {
        return {
          id: `builtin-${t.file.replace('.md', '')}`,
          name: t.name,
          description: t.description,
          systemPrompt: `你是${t.name}。`,
          icon: t.icon,
          isBuiltin: true,
          createdAt: 0,
          updatedAt: 0
        }
      }
    })
  })
}
