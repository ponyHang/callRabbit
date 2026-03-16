import type { ChatMessage } from '../../../shared/types'

/** Rough estimate: ~4 characters per token (English text average) */
const CHARS_PER_TOKEN = 4

interface MemoryMessage {
  role: ChatMessage['role']
  content: string
  timestamp: number
}

/**
 * In-memory conversation context manager.
 *
 * Stores the running conversation in a lightweight array and provides
 * utilities for retrieving context within a token budget. Messages are
 * trimmed from the oldest end when the budget is exceeded.
 */
export class ConversationMemory {
  private messages: MemoryMessage[] = []

  /**
   * Add a message to the conversation history.
   */
  addMessage(role: ChatMessage['role'], content: string): void {
    this.messages.push({
      role,
      content,
      timestamp: Date.now()
    })
  }

  /**
   * Retrieve conversation messages that fit within the given token budget.
   *
   * Returns the most recent messages, trimming older ones first.
   *
   * @param maxTokens Maximum token budget (default 4096).
   * @returns A formatted context string ready for inclusion in a prompt.
   */
  getContext(maxTokens: number = 4096): string {
    const maxChars = maxTokens * CHARS_PER_TOKEN
    const result: MemoryMessage[] = []
    let charCount = 0

    // Walk backwards from the newest message
    for (let i = this.messages.length - 1; i >= 0; i--) {
      const msg = this.messages[i]
      const msgChars = msg.role.length + msg.content.length + 4 // role + ": " + content + "\n"

      if (charCount + msgChars > maxChars) break

      result.unshift(msg)
      charCount += msgChars
    }

    return result
      .map((m) => `${m.role}: ${m.content}`)
      .join('\n')
  }

  /**
   * Return a copy of all stored messages.
   */
  getMessages(): ReadonlyArray<MemoryMessage> {
    return [...this.messages]
  }

  /**
   * Clear all stored messages.
   */
  clear(): void {
    this.messages = []
  }
}

/** Singleton instance for the active conversation context */
const conversationMemory = new ConversationMemory()
export default conversationMemory
