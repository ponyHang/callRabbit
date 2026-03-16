import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { ModelProviderConfig } from '../../shared/types'

const api = (window as any).api

export const useModelStore = defineStore('model', () => {
  // State
  const providers = ref<ModelProviderConfig[]>([])
  const loading = ref(false)

  // Actions
  async function loadProviders() {
    loading.value = true
    try {
      providers.value = await api.modelListProviders()
    } catch (error) {
      console.error('Failed to load providers:', error)
    } finally {
      loading.value = false
    }
  }

  async function addProvider(provider: Omit<ModelProviderConfig, 'id'>) {
    loading.value = true
    try {
      const newProvider: ModelProviderConfig = await api.modelAddProvider(provider)
      providers.value.push(newProvider)
      return newProvider
    } catch (error) {
      console.error('Failed to add provider:', error)
      return null
    } finally {
      loading.value = false
    }
  }

  async function updateProvider(id: string, updates: Partial<ModelProviderConfig>) {
    loading.value = true
    try {
      const existing = providers.value.find(p => p.id === id)
      if (!existing) {
        console.error('Provider not found:', id)
        return null
      }
      const merged = { ...existing, ...updates }
      await api.modelUpdateProvider(merged)
      const index = providers.value.findIndex(p => p.id === id)
      if (index !== -1) {
        providers.value[index] = merged
      }
      return merged
    } catch (error) {
      console.error('Failed to update provider:', error)
      return null
    } finally {
      loading.value = false
    }
  }

  async function deleteProvider(id: string) {
    loading.value = true
    try {
      await api.modelDeleteProvider(id)
      providers.value = providers.value.filter(p => p.id !== id)
    } catch (error) {
      console.error('Failed to delete provider:', error)
    } finally {
      loading.value = false
    }
  }

  // Computed: flat list of all models from active providers
  const allModels = computed(() => {
    const models: { id: string; name: string; provider: string }[] = []
    for (const p of providers.value) {
      if (!p.isActive) continue
      const pModels = Array.isArray(p.models) ? p.models : []
      for (const m of pModels) {
        const modelId = typeof m === 'string' ? m : m.id
        const modelName = typeof m === 'string' ? m : (m.name || m.id)
        if (modelId) {
          models.push({ id: `${p.id}:${modelId}`, name: modelName, provider: p.name })
        }
      }
    }
    return models
  })

  async function testConnection(id: string): Promise<{ success: boolean; message: string }> {
    try {
      const result = await api.modelTestConnection(id)
      return result
    } catch (error) {
      console.error('Failed to test connection:', error)
      return { success: false, message: String(error) }
    }
  }

  return {
    // State
    providers,
    loading,
    // Computed
    allModels,
    // Actions
    loadProviders,
    addProvider,
    updateProvider,
    deleteProvider,
    testConnection,
  }
})
