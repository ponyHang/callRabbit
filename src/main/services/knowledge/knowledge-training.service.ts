import { dialog, type BrowserWindow } from 'electron'
import * as fs from 'fs'
import * as path from 'path'
import type { KnowledgeImportFile, KnowledgeTrainingResult } from '../../../shared/types'
import { KnowledgeRepo } from '../../database/repositories/knowledge.repository'
import { classifyKnowledgeText, splitKnowledgeText, vectorizeText } from './knowledge-vector'
import { decodeTextBuffer } from '../utils/text-decoder'

const SUPPORTED_EXTENSIONS = new Set(['.txt', '.md', '.markdown', '.docx'])

function uniqueFilePaths(filePaths: string[]): string[] {
  return Array.from(new Set(filePaths.map(filePath => path.resolve(filePath))))
}

function toImportFile(filePath: string): KnowledgeImportFile {
  const stat = fs.statSync(filePath)
  return {
    filePath,
    name: path.basename(filePath),
    size: stat.size,
    extension: path.extname(filePath).toLowerCase()
  }
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9A-Fa-f]+);/g, (_m, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#([0-9]+);/g, (_m, dec: string) => String.fromCodePoint(parseInt(dec, 10)))
}

function extractDocxXmlText(xml: string): string {
  const withLineBreaks = xml
    .replace(/<w:tab[^>]*\/>/g, '\t')
    .replace(/<w:br[^>]*\/>/g, '\n')
    .replace(/<\/w:p>/g, '\n')
  const noTags = withLineBreaks.replace(/<[^>]+>/g, '')
  return decodeXmlEntities(noTags)
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

async function readDocxText(filePath: string): Promise<string> {
  // yauzl is a transitive dependency in Electron projects; keep it dynamic.
  const yauzl: any = require('yauzl')
  return await new Promise<string>((resolve, reject) => {
    yauzl.open(filePath, { lazyEntries: true }, (openError: Error | null, zipFile: any) => {
      if (openError || !zipFile) {
        reject(openError ?? new Error('Failed to open docx file.'))
        return
      }

      let settled = false
      let documentXml = ''

      const safeResolve = (value: string) => {
        if (settled) return
        settled = true
        try { zipFile.close() } catch { /* ignore */ }
        resolve(value)
      }

      const safeReject = (error: Error) => {
        if (settled) return
        settled = true
        try { zipFile.close() } catch { /* ignore */ }
        reject(error)
      }

      zipFile.on('entry', (entry: any) => {
        if (entry.fileName !== 'word/document.xml') {
          zipFile.readEntry()
          return
        }

        zipFile.openReadStream(entry, (streamError: Error | null, readStream: fs.ReadStream) => {
          if (streamError || !readStream) {
            safeReject(streamError ?? new Error('Failed to read docx document.xml'))
            return
          }

          const buffers: Buffer[] = []
          readStream.on('data', (chunk: Buffer) => buffers.push(chunk))
          readStream.on('error', safeReject)
          readStream.on('end', () => {
            documentXml = Buffer.concat(buffers).toString('utf-8')
            safeResolve(extractDocxXmlText(documentXml))
          })
        })
      })

      zipFile.on('error', safeReject)
      zipFile.on('end', () => {
        if (!documentXml) {
          safeResolve('')
        }
      })

      zipFile.readEntry()
    })
  })
}

async function readKnowledgeFileText(filePath: string): Promise<string> {
  const ext = path.extname(filePath).toLowerCase()
  if (ext === '.docx') {
    return readDocxText(filePath)
  }
  const buffer = await fs.promises.readFile(filePath)
  return decodeTextBuffer(buffer).text
}

function buildItemTags(ext: string, category: string): string {
  const normalizedExt = ext.replace(/^\./, '') || 'txt'
  return [`source:file`, `format:${normalizedExt}`, `category:${category}`].join(', ')
}

export async function selectKnowledgeTrainingFiles(win: BrowserWindow): Promise<KnowledgeImportFile[]> {
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: 'Select knowledge files',
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'Knowledge files', extensions: ['txt', 'md', 'markdown', 'docx'] }
    ]
  })

  if (canceled || filePaths.length === 0) return []

  const valid = uniqueFilePaths(filePaths).filter(filePath => {
    const ext = path.extname(filePath).toLowerCase()
    return SUPPORTED_EXTENSIONS.has(ext)
  })
  return valid.map(toImportFile)
}

export async function trainKnowledgeFiles(filePaths: string[]): Promise<KnowledgeTrainingResult> {
  const uniquePaths = uniqueFilePaths(filePaths)
  const result: KnowledgeTrainingResult = {
    totalFiles: uniquePaths.length,
    processedFiles: 0,
    skippedFiles: 0,
    totalChunks: 0,
    categories: {},
    items: [],
    skipped: []
  }

  for (const filePath of uniquePaths) {
    const ext = path.extname(filePath).toLowerCase()
    if (!SUPPORTED_EXTENSIONS.has(ext)) {
      result.skipped.push({ filePath, reason: `unsupported extension: ${ext || '(none)'}` })
      result.skippedFiles += 1
      continue
    }

    try {
      const text = (await readKnowledgeFileText(filePath))
        .replace(/\u0000/g, '')
        .replace(/\r\n/g, '\n')
        .trim()

      if (text.length < 20) {
        result.skipped.push({ filePath, reason: 'file content is too short for training' })
        result.skippedFiles += 1
        continue
      }

      const chunks = splitKnowledgeText(text)
      if (chunks.length === 0) {
        result.skipped.push({ filePath, reason: 'unable to split file into valid chunks' })
        result.skippedFiles += 1
        continue
      }

      const categoryCounter: Record<string, number> = {}
      const chunkPayload = chunks.map((chunk, index) => {
        const category = classifyKnowledgeText(chunk)
        categoryCounter[category] = (categoryCounter[category] ?? 0) + 1
        result.categories[category] = (result.categories[category] ?? 0) + 1
        return {
          chunkIndex: index,
          category,
          content: chunk,
          tokenCount: Math.max(1, Math.ceil(chunk.length / 4)),
          vector: vectorizeText(chunk)
        }
      })

      let dominantCategory = 'general'
      let dominantCount = 0
      for (const [category, count] of Object.entries(categoryCounter)) {
        if (count > dominantCount) {
          dominantCategory = category
          dominantCount = count
        }
      }

      const title = path.basename(filePath, ext) || path.basename(filePath)
      const item = KnowledgeRepo.upsertByTitleAndSource({
        title,
        content: text,
        tags: buildItemTags(ext, dominantCategory),
        source: 'file'
      })

      KnowledgeRepo.replaceChunks(item.id, chunkPayload, filePath)
      result.items.push(item)
      result.processedFiles += 1
      result.totalChunks += chunkPayload.length
    } catch (error: any) {
      result.skipped.push({ filePath, reason: error?.message || 'training failed' })
      result.skippedFiles += 1
    }
  }

  return result
}
