import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { Role } from '../../shared/types'

const api = (window as any).api

export const useRoleStore = defineStore('role', () => {
  // State
  const roles = ref<Role[]>([])
  const builtinRoles = ref<Role[]>([])
  const selectedRole = ref<Role | null>(null)

  // Actions
  async function loadRoles() {
    try {
      roles.value = await api.roleList()
    } catch (error) {
      console.error('Failed to load roles:', error)
    }
  }

  async function loadBuiltins() {
    try {
      builtinRoles.value = await api.roleGetBuiltins()
    } catch (error) {
      console.error('Failed to load builtin roles:', error)
    }
  }

  async function createRole(role: Omit<Role, 'id' | 'isBuiltin' | 'createdAt' | 'updatedAt'>) {
    try {
      const newRole: Role = await api.roleCreate(role)
      roles.value.push(newRole)
      return newRole
    } catch (error) {
      console.error('Failed to create role:', error)
      return null
    }
  }

  async function updateRole(id: string, updates: Partial<Role>) {
    try {
      const existing = roles.value.find(r => r.id === id)
      if (!existing) {
        console.error('Role not found:', id)
        return null
      }
      const merged = { ...existing, ...updates, updatedAt: Date.now() }
      await api.roleUpdate(merged)
      const index = roles.value.findIndex(r => r.id === id)
      if (index !== -1) {
        roles.value[index] = merged
      }
      if (selectedRole.value?.id === id) {
        selectedRole.value = merged
      }
      return merged
    } catch (error) {
      console.error('Failed to update role:', error)
      return null
    }
  }

  async function deleteRole(id: string) {
    try {
      await api.roleDelete(id)
      roles.value = roles.value.filter(r => r.id !== id)
      if (selectedRole.value?.id === id) {
        selectedRole.value = null
      }
    } catch (error) {
      console.error('Failed to delete role:', error)
    }
  }

  function selectRole(role: Role | null) {
    selectedRole.value = role
  }

  async function importRole(filePath: string) {
    try {
      const imported: Role = await api.roleImport(filePath)
      roles.value.push(imported)
      return imported
    } catch (error) {
      console.error('Failed to import role:', error)
      return null
    }
  }

  async function exportRole(id: string, filePath: string) {
    try {
      await api.roleExport(id, filePath)
      return true
    } catch (error) {
      console.error('Failed to export role:', error)
      return false
    }
  }

  return {
    // State
    roles,
    builtinRoles,
    selectedRole,
    // Actions
    loadRoles,
    loadBuiltins,
    createRole,
    updateRole,
    deleteRole,
    selectRole,
    importRole,
    exportRole,
  }
})
