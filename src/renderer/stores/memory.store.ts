import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { Memory, MemoryLayer } from '../../shared/types'

const api = (window as any).api

export const useMemoryStore = defineStore('memory', () => {
  // State
  const memories = ref<Memory[]>([])
  const currentLayer = ref<MemoryLayer | 'all'>('all')
  const searchQuery = ref('')

  // Computed
  const filteredMemories = computed(() => {
    let result = memories.value
    if (currentLayer.value !== 'all') {
      result = result.filter(m => m.layer === currentLayer.value)
    }
    if (searchQuery.value.trim()) {
      const query = searchQuery.value.toLowerCase()
      result = result.filter(
        m =>
          m.key.toLowerCase().includes(query) ||
          m.content.toLowerCase().includes(query)
      )
    }
    return result
  })

  // Actions
  async function loadMemories() {
    try {
      memories.value = await api.memoryGetAll()
    } catch (error) {
      console.error('Failed to load memories:', error)
    }
  }

  async function loadByLayer(layer: MemoryLayer) {
    currentLayer.value = layer
    try {
      memories.value = await api.memoryGetByLayer(layer)
    } catch (error) {
      console.error('Failed to load memories by layer:', error)
    }
  }

  async function search(query: string) {
    searchQuery.value = query
    if (!query.trim()) {
      await loadMemories()
      return
    }
    try {
      memories.value = await api.memorySearch(query)
    } catch (error) {
      console.error('Failed to search memories:', error)
    }
  }

  async function addMemory(memory: {
    layer: MemoryLayer
    key: string
    content: string
    source?: string
    conversationId?: string
  }) {
    try {
      const newMemory: Memory = await api.memoryAdd(memory)
      memories.value.push(newMemory)
      return newMemory
    } catch (error) {
      console.error('Failed to add memory:', error)
      return null
    }
  }

  async function deleteMemory(id: string) {
    try {
      await api.memoryDelete(id)
      memories.value = memories.value.filter(m => m.id !== id)
    } catch (error) {
      console.error('Failed to delete memory:', error)
    }
  }

  async function clearLayer(layer: MemoryLayer) {
    try {
      await api.memoryClearLayer(layer)
      memories.value = memories.value.filter(m => m.layer !== layer)
    } catch (error) {
      console.error('Failed to clear layer:', error)
    }
  }

  return {
    // State
    memories,
    currentLayer,
    searchQuery,
    // Computed
    filteredMemories,
    // Actions
    loadMemories,
    loadByLayer,
    search,
    addMemory,
    deleteMemory,
    clearLayer,
  }
})
