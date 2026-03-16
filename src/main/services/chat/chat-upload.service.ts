import { app, dialog, type BrowserWindow } from 'electron'
import { randomUUID } from 'crypto'
import * as fs from 'fs'
import * as path from 'path'
import type { UploadedFile, UploadedFilePreview } from '../../../shared/types'
import { getManagedStorageDir, getStorageRootPath } from '../storage/resource-storage.service'
import { decodeTextBuffer } from '../utils/text-decoder'

const UPLOAD_MAX_SIZE = 50 * 1024 * 1024
const PREVIEW_DEFAULT_LIMIT = 24 * 1024
const PREVIEW_MAX_LIMIT = 128 * 1024
const SMALL_TEXT_PREVIEW_LIMIT = 8 * 1024

const TEXT_EXTENSIONS = new Set([
  '.txt', '.md', '.markdown', '.json', '.yaml', '.yml', '.toml', '.ini', '.log', '.csv',
  '.xml', '.html', '.htm', '.css', '.js', '.ts', '.jsx', '.tsx', '.py', '.go', '.java',
  '.c', '.cpp', '.h', '.hpp', '.rs', '.sh', '.bat', '.ps1', '.sql'
])

const MIME_BY_EXTENSION: Record<string, string> = {
  '.apng': 'image/apng',
  '.avif': 'image/avif',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.jfif': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.bmp': 'image/bmp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.markdown': 'text/markdown',
  '.json': 'application/json',
  '.csv': 'text/csv',
  '.pdf': 'application/pdf',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.zip': 'application/zip',
  '.rar': 'application/vnd.rar',
  '.7z': 'application/x-7z-compressed'
}

function getUploadRootDir(source = 'chat'): string {
  return getManagedStorageDir({
    type: 'attachments',
    source
  })
}

function getUploadBaseRootDir(): string {
  return path.join(getStorageRootPath(), 'attachments')
}

function ensureUploadRoot(source = 'chat'): string {
  return getUploadRootDir(source)
}

function sanitizeFileName(name: string): string {
  return name.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
}

function extensionByMimeType(mimeType: string): string {
  const entries = Object.entries(MIME_BY_EXTENSION)
  const match = entries.find(([, mime]) => mime === mimeType)
  return match?.[0] ?? ''
}

function getMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase()
  return MIME_BY_EXTENSION[ext] ?? 'application/octet-stream'
}

function isImageFile(filePath: string, mimeType: string): boolean {
  return mimeType.startsWith('image/')
    || ['.apng', '.avif', '.png', '.jpg', '.jpeg', '.jfif', '.gif', '.webp', '.svg', '.bmp', '.ico']
      .includes(path.extname(filePath).toLowerCase())
}

function isTextFile(filePath: string, mimeType: string): boolean {
  if (mimeType.startsWith('text/')) return true
  const ext = path.extname(filePath).toLowerCase()
  return TEXT_EXTENSIONS.has(ext)
}

function assertPathInUploadRoot(filePath: string): string {
  const resolved = path.resolve(filePath)
  const candidateRoots = [
    path.resolve(getUploadBaseRootDir()),
    path.resolve(path.join(app.getPath('userData'), 'uploads'))
  ]

  const normalizedResolved = process.platform === 'win32' ? resolved.toLowerCase() : resolved
  const isInsideKnownRoot = candidateRoots.some((root) => {
    const normalizedRoot = process.platform === 'win32' ? root.toLowerCase() : root
    return normalizedResolved === normalizedRoot || normalizedResolved.startsWith(normalizedRoot + path.sep)
  })

  const attachmentMarker = `${path.sep}attachments${path.sep}`
  if (!isInsideKnownRoot && !normalizedResolved.includes(attachmentMarker)) {
    throw new Error('Only uploaded files can be previewed.')
  }
  return resolved
}

function readTextPreviewFromFile(filePath: string, limit: number): { text: string; truncated: boolean } {
  const stat = fs.statSync(filePath)
  const fd = fs.openSync(filePath, 'r')
  const buffer = Buffer.alloc(limit + 1)
  const bytesRead = fs.readSync(fd, buffer, 0, buffer.length, 0)
  fs.closeSync(fd)

  const previewBuffer = buffer.subarray(0, Math.min(bytesRead, limit))
  const decoded = decodeTextBuffer(previewBuffer)
  return {
    text: decoded.text,
    truncated: bytesRead > limit || stat.size > limit
  }
}

function storeExternalFiles(filePaths: string[], source: string): UploadedFile[] {
  const normalizedPaths = Array.from(
    new Set(
      filePaths
        .map(filePath => String(filePath || '').trim())
        .filter(Boolean)
        .map(filePath => path.resolve(filePath))
    )
  )
  if (normalizedPaths.length === 0) return []

  const uploadRoot = ensureUploadRoot(source)
  const oversized: string[] = []
  const uploaded: UploadedFile[] = []

  for (const originalPath of normalizedPaths) {
    if (!fs.existsSync(originalPath)) continue

    const stat = fs.statSync(originalPath)
    if (!stat.isFile()) continue
    if (stat.size > UPLOAD_MAX_SIZE) {
      oversized.push(path.basename(originalPath))
      continue
    }

    const originalName = path.basename(originalPath)
    const safeName = sanitizeFileName(originalName)
    const ext = path.extname(safeName).toLowerCase()
    const targetName = `${Date.now()}-${randomUUID().slice(0, 8)}-${safeName || `upload${ext || ''}`}`
    const targetPath = path.join(uploadRoot, targetName)
    fs.copyFileSync(originalPath, targetPath)

    uploaded.push(buildStoredUploadedFileMeta(targetPath, originalName))
  }

  if (oversized.length > 0) {
    throw new Error(`以下文件超过 50MB，已跳过：${oversized.join(', ')}`)
  }

  return uploaded
}

export function buildStoredUploadedFileMeta(targetPath: string, originalName: string): UploadedFile {
  const stat = fs.statSync(targetPath)
  const mimeType = getMimeType(targetPath)
  const image = isImageFile(targetPath, mimeType)
  const text = isTextFile(targetPath, mimeType)

  let previewText: string | undefined
  let previewTruncated = false
  if (text) {
    const preview = readTextPreviewFromFile(targetPath, SMALL_TEXT_PREVIEW_LIMIT)
    previewText = preview.text
    previewTruncated = preview.truncated
  }

  return {
    id: randomUUID(),
    name: originalName,
    size: stat.size,
    mimeType,
    isImage: image,
    filePath: targetPath,
    previewText,
    previewTruncated
  }
}

export async function selectAndStoreUploadedFiles(win: BrowserWindow): Promise<UploadedFile[]> {
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: '选择图片或文件',
    properties: ['openFile', 'multiSelections']
  })
  if (canceled || filePaths.length === 0) return []
  return storeExternalFiles(filePaths, 'chat-select')
}

export interface ClipboardUploadInput {
  name: string
  mimeType: string
  dataBase64: string
}

export function storeClipboardUploadedFiles(files: ClipboardUploadInput[]): UploadedFile[] {
  const uploadRoot = ensureUploadRoot('chat-clipboard')
  const uploaded: UploadedFile[] = []

  for (const file of files) {
    const dataBase64 = typeof file?.dataBase64 === 'string' ? file.dataBase64 : ''
    if (!dataBase64) continue
    const contentBuffer = Buffer.from(dataBase64, 'base64')
    if (contentBuffer.length === 0) continue
    if (contentBuffer.length > UPLOAD_MAX_SIZE) {
      throw new Error(`文件超过 50MB 限制：${file.name || '未命名文件'}`)
    }

    const safeName = sanitizeFileName(file.name || `clipboard-${Date.now()}`)
    let ext = path.extname(safeName).toLowerCase()
    if (!ext) {
      ext = extensionByMimeType(file.mimeType || '') || ''
    }
    const finalName = ext ? `${path.basename(safeName, path.extname(safeName))}${ext}` : safeName
    const safeStoredName = sanitizeFileName(finalName || `clipboard-${Date.now()}${ext}`)
    const targetName = `${Date.now()}-${randomUUID().slice(0, 8)}-${safeStoredName}`
    const targetPath = path.join(uploadRoot, targetName)

    fs.writeFileSync(targetPath, contentBuffer)
    uploaded.push(buildStoredUploadedFileMeta(targetPath, finalName))
  }

  return uploaded
}

export function storeDroppedUploadedFiles(filePaths: string[]): UploadedFile[] {
  return storeExternalFiles(filePaths, 'chat-drop')
}

export function readUploadedFilePreview(
  filePath: string,
  options?: { offset?: number; limit?: number }
): UploadedFilePreview {
  const resolved = assertPathInUploadRoot(filePath)
  if (!fs.existsSync(resolved)) {
    throw new Error('File not found.')
  }

  const stat = fs.statSync(resolved)
  if (!stat.isFile()) {
    throw new Error('File path is not a regular file.')
  }

  const mimeType = getMimeType(resolved)
  const fileName = path.basename(resolved)
  if (!isTextFile(resolved, mimeType)) {
    return {
      filePath: resolved,
      fileName,
      mimeType,
      size: stat.size,
      kind: 'binary',
      hasMore: false
    }
  }

  const offset = Math.max(0, Math.floor(options?.offset ?? 0))
  const limit = Math.max(1024, Math.min(PREVIEW_MAX_LIMIT, Math.floor(options?.limit ?? PREVIEW_DEFAULT_LIMIT)))
  const fd = fs.openSync(resolved, 'r')
  const buffer = Buffer.alloc(limit)
  const bytesRead = fs.readSync(fd, buffer, 0, limit, offset)
  fs.closeSync(fd)

  const content = decodeTextBuffer(buffer.subarray(0, bytesRead)).text
  const nextOffset = offset + bytesRead

  return {
    filePath: resolved,
    fileName,
    mimeType,
    size: stat.size,
    kind: 'text',
    content,
    nextOffset,
    hasMore: nextOffset < stat.size
  }
}

export function readUploadedImageDataUrl(filePath: string): string {
  const resolved = assertPathInUploadRoot(filePath)
  if (!fs.existsSync(resolved)) {
    throw new Error('File not found.')
  }

  const stat = fs.statSync(resolved)
  if (!stat.isFile()) {
    throw new Error('File path is not a regular file.')
  }

  const mimeType = getMimeType(resolved)
  if (!isImageFile(resolved, mimeType)) {
    throw new Error('Only image files can be rendered as image previews.')
  }

  const buffer = fs.readFileSync(resolved)
  return `data:${mimeType};base64,${buffer.toString('base64')}`
}

export async function saveUploadedFileAs(
  win: BrowserWindow,
  filePath: string,
  suggestedName?: string
): Promise<{ success: boolean; filePath?: string; canceled?: boolean }> {
  const resolved = assertPathInUploadRoot(filePath)
  if (!fs.existsSync(resolved)) {
    throw new Error('File not found.')
  }

  const defaultName = sanitizeFileName((suggestedName || path.basename(resolved)).trim() || path.basename(resolved))
  const defaultPath = path.join(app.getPath('downloads'), defaultName)
  const { filePath: targetPath, canceled } = await dialog.showSaveDialog(win, {
    title: '保存附件',
    defaultPath
  })

  if (canceled || !targetPath) {
    return { success: false, canceled: true }
  }

  fs.mkdirSync(path.dirname(targetPath), { recursive: true })
  fs.copyFileSync(resolved, targetPath)
  return { success: true, filePath: targetPath, canceled: false }
}
