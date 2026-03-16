export type ChatUiRecordKind = 'task' | 'workflow' | 'scheduled-task'

export const CHAT_UI_RECORD_MARKER_PREFIX = '<!-- gorabbit:ui-record:'

export function buildChatUiRecordMarker(kind: ChatUiRecordKind): string {
  return `${CHAT_UI_RECORD_MARKER_PREFIX}${kind} -->`
}

export function hasChatUiRecordMarker(content: string | null | undefined): boolean {
  return typeof content === 'string' && content.includes(CHAT_UI_RECORD_MARKER_PREFIX)
}
