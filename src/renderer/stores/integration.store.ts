import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { Integration, IntegrationMessagePayload, IntegrationSendResult, IntegrationType } from '../../shared/types'

const api = (window as any).api

export const useIntegrationStore = defineStore('integration', () => {
  // State
  const integrations = ref<Integration[]>([])

  // Actions
  async function loadIntegrations() {
    try {
      integrations.value = await api.integrationList()
    } catch (error) {
      console.error('Failed to load integrations:', error)
    }
  }

  async function addIntegration(integration: {
    type: IntegrationType
    name: string
    webhookUrl: string
    secret?: string
  }) {
    try {
      const newIntegration: Integration = await api.integrationAdd(integration)
      integrations.value.push(newIntegration)
      return newIntegration
    } catch (error) {
      console.error('Failed to add integration:', error)
      return null
    }
  }

  async function updateIntegration(id: string, updates: Partial<Integration>) {
    try {
      const existing = integrations.value.find(i => i.id === id)
      if (!existing) {
        console.error('Integration not found:', id)
        return null
      }
      const merged = { ...existing, ...updates, updatedAt: Date.now() }
      await api.integrationUpdate(merged)
      const index = integrations.value.findIndex(i => i.id === id)
      if (index !== -1) {
        integrations.value[index] = merged
      }
      return merged
    } catch (error) {
      console.error('Failed to update integration:', error)
      return null
    }
  }

  async function deleteIntegration(id: string) {
    try {
      await api.integrationDelete(id)
      integrations.value = integrations.value.filter(i => i.id !== id)
    } catch (error) {
      console.error('Failed to delete integration:', error)
    }
  }

  async function testIntegration(id: string): Promise<{ success: boolean; message: string }> {
    try {
      const result = await api.integrationTest(id)
      return result
    } catch (error) {
      console.error('Failed to test integration:', error)
      return { success: false, message: String(error) }
    }
  }

  async function sendMessage(id: string, message: string | IntegrationMessagePayload): Promise<IntegrationSendResult> {
    try {
      return await api.integrationSend(id, message)
    } catch (error) {
      console.error('Failed to send integration message:', error)
      return {
        success: false,
        message: String(error),
        payloadType: typeof message === 'string' ? 'text' : (message.type || 'text')
      }
    }
  }

  return {
    // State
    integrations,
    // Actions
    loadIntegrations,
    addIntegration,
    updateIntegration,
    deleteIntegration,
    testIntegration,
    sendMessage,
  }
})
