import { dialog, ipcMain } from 'electron'
import { IPC_CHANNELS } from '../../shared/constants/ipc-channels'
import { getSkillManager } from '../services/skills/skill-manager'
import {
  fetchCombinedList,
  fetchRegistry,
  installSkillPackage,
  installSkillPackageFromSource,
  uninstallSkillPackage
} from '../services/skills/skills-hub'
import type { SkillPackage } from '../services/skills/skills-hub'

export function registerSkillIpc(): void {
  ipcMain.handle(IPC_CHANNELS.SKILL_LIST, () => {
    return getSkillManager().listSkills()
  })

  ipcMain.handle(IPC_CHANNELS.SKILL_GET_DETAILS, (_event, skillId: string) => {
    return getSkillManager().getSkill(skillId)
  })

  ipcMain.handle(IPC_CHANNELS.SKILL_ENABLE, (_event, skillId: string) => {
    getSkillManager().enableSkill(skillId)
  })

  ipcMain.handle(IPC_CHANNELS.SKILL_DISABLE, (_event, skillId: string) => {
    getSkillManager().disableSkill(skillId)
  })

  ipcMain.handle(IPC_CHANNELS.SKILL_RELOAD, () => {
    getSkillManager().reloadAll()
  })

  ipcMain.handle(IPC_CHANNELS.SKILL_IMPORT_FILE, async () => {
    const result = await dialog.showOpenDialog({
      title: '导入技能文件',
      filters: [{ name: 'Markdown', extensions: ['md'] }],
      properties: ['openFile']
    })

    if (result.canceled || result.filePaths.length === 0) {
      return null
    }

    return getSkillManager().importSkillFile(result.filePaths[0])
  })

  ipcMain.handle(IPC_CHANNELS.SKILL_IMPORT_FOLDER, async () => {
    const result = await dialog.showOpenDialog({
      title: '导入技能文件夹',
      properties: ['openDirectory']
    })

    if (result.canceled || result.filePaths.length === 0) {
      return null
    }

    return getSkillManager().importSkillFolder(result.filePaths[0])
  })

  ipcMain.handle(IPC_CHANNELS.SKILL_HUB_LIST, async () => {
    return fetchRegistry()
  })

  ipcMain.handle(IPC_CHANNELS.SKILL_HUB_INSTALL, async (_event, pkg: SkillPackage) => {
    return installSkillPackage(pkg)
  })

  ipcMain.handle(IPC_CHANNELS.SKILL_HUB_INSTALL_FROM_SOURCE, async (_event, source: string) => {
    return installSkillPackageFromSource(source)
  })

  ipcMain.handle(IPC_CHANNELS.SKILL_HUB_UNINSTALL, async (_event, pkgId: string) => {
    return uninstallSkillPackage(pkgId)
  })

  ipcMain.handle(IPC_CHANNELS.SKILL_HUB_LIST_ALL, async () => {
    return fetchCombinedList()
  })

  ipcMain.handle(
    IPC_CHANNELS.SKILL_CREATE,
    async (_event, name: string, description: string, systemPrompt: string, tools?: any[]) => {
      return getSkillManager().createSkill(name, description, systemPrompt, tools)
    }
  )
}
