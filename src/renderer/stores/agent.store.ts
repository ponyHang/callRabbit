import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { Agent } from '../../shared/types'

const api = (window as any).api

export const useAgentStore = defineStore('agent', () => {
  const agents = ref<Agent[]>([])
  const loading = ref(false)

  async function loadAgents() {
    loading.value = true
    try {
      agents.value = await api.agentList()
    } catch (error) {
      console.error('Failed to load agents:', error)
    } finally {
      loading.value = false
    }
  }

  async function enableAgent(id: string) {
    try {
      await api.agentEnable(id)
      const agent = agents.value.find(a => a.id === id)
      if (agent) agent.isEnabled = true
    } catch (error) {
      console.error('Failed to enable agent:', error)
    }
  }

  async function disableAgent(id: string) {
    try {
      await api.agentDisable(id)
      const agent = agents.value.find(a => a.id === id)
      if (agent) agent.isEnabled = false
    } catch (error) {
      console.error('Failed to disable agent:', error)
    }
  }

  async function createAgent(data: Omit<Agent, 'id' | 'createdAt' | 'updatedAt'>) {
    loading.value = true
    try {
      const newAgent = await api.agentCreate(data)
      agents.value.push(newAgent)
      return newAgent
    } catch (error) {
      console.error('Failed to create agent:', error)
      return null
    } finally {
      loading.value = false
    }
  }

  async function updateAgent(agent: Agent) {
    try {
      await api.agentUpdate(agent)
      const idx = agents.value.findIndex(a => a.id === agent.id)
      if (idx !== -1) agents.value[idx] = agent
    } catch (error) {
      console.error('Failed to update agent:', error)
    }
  }

  async function deleteAgent(id: string) {
    try {
      await api.agentDelete(id)
      agents.value = agents.value.filter(a => a.id !== id)
    } catch (error) {
      console.error('Failed to delete agent:', error)
    }
  }

  async function reloadAgents() {
    try {
      await api.agentReload()
      await loadAgents()
    } catch (error) {
      console.error('Failed to reload agents:', error)
    }
  }

  return {
    agents,
    loading,
    loadAgents,
    enableAgent,
    disableAgent,
    createAgent,
    updateAgent,
    deleteAgent,
    reloadAgents
  }
})
