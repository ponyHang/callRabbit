import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { EnvCheckResult } from '../../shared/types'

const api = (window as any).api

export const useEnvStore = defineStore('env', () => {
  // State
  const checkResults = ref<EnvCheckResult[]>([])
  const systemInfo = ref<Record<string, string>>({})
  const checking = ref(false)

  // Computed
  const hasErrors = computed(() =>
    checkResults.value.some(r => r.status === 'error')
  )

  const hasWarnings = computed(() =>
    checkResults.value.some(r => r.status === 'warning')
  )

  const allOk = computed(() =>
    checkResults.value.length > 0 &&
    checkResults.value.every(r => r.status === 'ok')
  )

  const fixableItems = computed(() =>
    checkResults.value.filter(r => r.fixable && r.status !== 'ok')
  )

  // Actions
  async function runChecks() {
    checking.value = true
    try {
      checkResults.value = await api.envCheckAll()
    } catch (error) {
      console.error('Failed to run environment checks:', error)
    } finally {
      checking.value = false
    }
  }

  async function fixItem(name: string): Promise<{ success: boolean; message: string }> {
    try {
      const result = await api.envFixItem(name)
      // Re-run checks after fix attempt to refresh status
      await runChecks()
      return result
    } catch (error) {
      console.error('Failed to fix item:', error)
      return { success: false, message: String(error) }
    }
  }

  async function loadSystemInfo() {
    try {
      systemInfo.value = await api.envGetSystemInfo()
    } catch (error) {
      console.error('Failed to load system info:', error)
    }
  }

  return {
    // State
    checkResults,
    systemInfo,
    checking,
    // Computed
    hasErrors,
    hasWarnings,
    allOk,
    fixableItems,
    // Actions
    runChecks,
    fixItem,
    loadSystemInfo,
  }
})
