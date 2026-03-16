import type { UploadedFile } from '../types'

export interface ParsedChatAttachmentContent {
  text: string
  attachments: UploadedFile[]
}

export const ATTACHMENT_BLOCK_START = '<gorabbit:attachments>'
export const ATTACHMENT_BLOCK_END = '</gorabbit:attachments>'
export const ATTACHMENT_HINT_LINE = '[ATTACHMENT_HINT] To forward an uploaded attachment, pass its filePath into send_message.file_path. Use file_read with filePath only when you need to inspect the file content first.'

function normalizeAttachment(value: Record<string, unknown>): UploadedFile | null {
  const filePath = typeof value.filePath === 'string'
    ? value.filePath
    : typeof value.file_path === 'string'
      ? value.file_path
      : ''
  const name = typeof value.name === 'string' ? value.name : ''

  if (!filePath || !name) return null

  return {
    id: String(value.id ?? filePath),
    name,
    size: Number(value.size ?? 0),
    mimeType: String(value.mimeType ?? value.mime_type ?? 'application/octet-stream'),
    dataUrl: typeof value.dataUrl === 'string' ? value.dataUrl : undefined,
    isImage: Boolean(value.isImage),
    filePath,
    previewText: typeof value.previewText === 'string' ? value.previewText : undefined,
    previewTruncated: Boolean(value.previewTruncated)
  }
}

export function parseChatAttachmentContent(raw: string): ParsedChatAttachmentContent {
  const start = raw.indexOf(ATTACHMENT_BLOCK_START)
  const end = raw.indexOf(ATTACHMENT_BLOCK_END)
  if (start < 0 || end < 0 || end <= start) {
    return { text: raw, attachments: [] }
  }

  const jsonStart = start + ATTACHMENT_BLOCK_START.length
  const jsonText = raw.slice(jsonStart, end).trim()
  const stripped = `${raw.slice(0, start)}${raw.slice(end + ATTACHMENT_BLOCK_END.length)}`.trim()
  const text = stripped.startsWith(ATTACHMENT_HINT_LINE)
    ? stripped.slice(ATTACHMENT_HINT_LINE.length).trim()
    : stripped

  try {
    const parsed = JSON.parse(jsonText)
    if (!Array.isArray(parsed)) return { text, attachments: [] }
    const attachments = parsed
      .map((item) => {
        if (!item || typeof item !== 'object') return null
        return normalizeAttachment(item as Record<string, unknown>)
      })
      .filter((item): item is UploadedFile => !!item)

    return { text, attachments }
  } catch {
    return { text: raw, attachments: [] }
  }
}

export function buildChatAttachmentContent(text: string, files: UploadedFile[]): string {
  if (files.length === 0) return text.trim()

  const lightweightAttachments = files.map(file => ({
    id: file.id,
    name: file.name,
    size: file.size,
    mimeType: file.mimeType,
    mime_type: file.mimeType,
    dataUrl: file.dataUrl,
    isImage: file.isImage,
    filePath: file.filePath,
    file_path: file.filePath,
    previewText: file.previewText,
    previewTruncated: file.previewTruncated
  }))
  const attachmentJson = JSON.stringify(lightweightAttachments)
  const messageText = text.trim()
  if (!messageText) {
    return `${ATTACHMENT_BLOCK_START}${attachmentJson}${ATTACHMENT_BLOCK_END}\n${ATTACHMENT_HINT_LINE}`
  }

  return `${ATTACHMENT_BLOCK_START}${attachmentJson}${ATTACHMENT_BLOCK_END}\n${ATTACHMENT_HINT_LINE}\n\n${messageText}`
}
