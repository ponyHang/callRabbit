import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { Conversation, ChatMessage, ChatMessagePage, StreamChunkV2 } from '../../shared/types'

const api = (window as any).api
const DEFAULT_CHAT_PAGE_SIZE = 120

export const useChatStore = defineStore('chat', () => {
  // State
  const conversations = ref<Conversation[]>([])
  const currentConversationId = ref<string | null>(null)
  const messages = ref<ChatMessage[]>([])
  const isStreaming = ref(false)
  const streamingContent = ref('')

  // Computed
  const currentConversation = computed(() =>
    conversations.value.find(c => c.id === currentConversationId.value) ?? null
  )

  const sortedConversations = computed(() =>
    [...conversations.value].sort((a, b) => b.updatedAt - a.updatedAt)
  )

  // Actions
  async function loadConversations() {
    try {
      conversations.value = await api.chatListConversations()
    } catch (error) {
      console.error('Failed to load conversations:', error)
    }
  }

  async function selectConversation(id: string) {
    currentConversationId.value = id
    try {
      const page = await api.chatGetMessagesPage(id, { limit: DEFAULT_CHAT_PAGE_SIZE }) as ChatMessagePage
      messages.value = page.items
    } catch (error) {
      console.error('Failed to load messages:', error)
      messages.value = []
    }
  }

  async function createConversation(title?: string, roleId?: string) {
    try {
      const conversation: Conversation = await api.chatCreateConversation(
        title ?? '新对话',
        roleId
      )
      conversations.value.unshift(conversation)
      await selectConversation(conversation.id)
      return conversation
    } catch (error) {
      console.error('Failed to create conversation:', error)
      return null
    }
  }

  async function deleteConversation(id: string) {
    try {
      await api.chatDeleteConversation(id)
      conversations.value = conversations.value.filter(c => c.id !== id)
      if (currentConversationId.value === id) {
        currentConversationId.value = null
        messages.value = []
      }
    } catch (error) {
      console.error('Failed to delete conversation:', error)
    }
  }

  async function updateConversationTitle(id: string, title: string) {
    try {
      await api.chatUpdateConversationTitle(id, title)
      const conv = conversations.value.find(c => c.id === id)
      if (conv) {
        conv.title = title
      }
    } catch (error) {
      console.error('Failed to update conversation title:', error)
    }
  }

  async function sendMessage(content: string) {
    if (!currentConversationId.value || isStreaming.value) return

    const conversationId = currentConversationId.value

    // Add user message to local state immediately
    const userMessage: ChatMessage = {
      id: `temp-${Date.now()}`,
      conversationId,
      role: 'user',
      content,
      createdAt: Date.now(),
    }
    messages.value.push(userMessage)

    // Start streaming
    isStreaming.value = true
    streamingContent.value = ''

    try {
      await api.chatSendMessage(conversationId, content)
    } catch (error) {
      console.error('Failed to send message:', error)
      isStreaming.value = false
      streamingContent.value = ''
    }
  }

  async function stopGeneration() {
    try {
      await api.chatStopGeneration()
    } catch (error) {
      console.error('Failed to stop generation:', error)
    } finally {
      isStreaming.value = false
    }
  }

  // Stream listeners
  function setupStreamListeners() {
    api.onStreamChunk((chunk: StreamChunkV2) => {
      if (chunk.type === 'text') {
        streamingContent.value += chunk.content
      }
    })

    api.onStreamEnd(() => {
      // Stream ended — reload messages from DB to get the saved assistant message
      isStreaming.value = false
      streamingContent.value = ''
      if (currentConversationId.value) {
        api.chatGetMessagesPage(currentConversationId.value, { limit: DEFAULT_CHAT_PAGE_SIZE }).then((page: ChatMessagePage) => {
          messages.value = page.items ?? []
        })
      }
      loadConversations()
    })

    api.onStreamError((error: string) => {
      console.error('Stream error:', error)
      isStreaming.value = false
      streamingContent.value = ''
    })
  }

  // Initialize stream listeners on store creation
  setupStreamListeners()

  return {
    // State
    conversations,
    currentConversationId,
    messages,
    isStreaming,
    streamingContent,
    // Computed
    currentConversation,
    sortedConversations,
    // Actions
    loadConversations,
    selectConversation,
    createConversation,
    deleteConversation,
    updateConversationTitle,
    sendMessage,
    stopGeneration,
  }
})
