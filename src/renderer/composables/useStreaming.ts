import { ref, onUnmounted } from 'vue'
import { useIpc } from './useIpc'

/**
 * Composable for handling streaming chat responses.
 *
 * Manages the lifecycle of stream event listeners and accumulates
 * chunks into a single reactive string.
 */
export function useStreaming() {
  const api = useIpc()

  const isStreaming = ref(false)
  const streamContent = ref('')

  /** Disposers returned by `api.onStream*` listeners */
  let disposeChunk: (() => void) | null = null
  let disposeEnd: (() => void) | null = null
  let disposeError: (() => void) | null = null

  /**
   * Begin listening for stream events.
   *
   * Call this right before (or right after) sending the chat message
   * so that incoming chunks are captured.
   */
  function startStreaming(): void {
    // Clean up any existing listeners first
    cleanup()

    isStreaming.value = true
    streamContent.value = ''

    disposeChunk = api.onStreamChunk((chunk) => {
      if (chunk.type === 'text') {
        streamContent.value += chunk.content
      }
    })

    disposeEnd = api.onStreamEnd(() => {
      isStreaming.value = false
      cleanup()
    })

    disposeError = api.onStreamError((_error: string) => {
      isStreaming.value = false
      cleanup()
    })
  }

  /**
   * Stop the current generation and tear down listeners.
   */
  async function stopStreaming(): Promise<void> {
    if (isStreaming.value) {
      await api.chatStopGeneration()
    }
    isStreaming.value = false
    cleanup()
  }

  /** Remove all IPC event listeners */
  function cleanup(): void {
    disposeChunk?.()
    disposeEnd?.()
    disposeError?.()
    disposeChunk = null
    disposeEnd = null
    disposeError = null
  }

  // Ensure listeners are removed when the component unmounts
  onUnmounted(cleanup)

  return {
    isStreaming,
    streamContent,
    startStreaming,
    stopStreaming
  }
}
