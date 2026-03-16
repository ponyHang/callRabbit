import * as fs from 'fs'
import * as path from 'path'
import type { ToolDefinition } from '../../../../shared/types'
import { registerTool } from '../tool-registry'
import { logger } from '../../../../shared/utils/logger'
import { decodeTextBuffer } from '../../utils/text-decoder'

const TAG = 'FileTools'

// ---- file_read ----

const fileReadDef: ToolDefinition = {
  name: 'file_read',
  description: 'Read the content of a file. Returns the file text content.',
  category: 'file',
  parameters: {
    type: 'object',
    properties: {
      path: {
        type: 'string',
        description: 'The file path to read'
      },
      encoding: {
        type: 'string',
        description: '文本编码，默认 auto 自动识别；可选 utf-8、utf-16le、gb18030 等'
      }
    },
    required: ['path']
  }
}

async function fileReadHandler(args: Record<string, unknown>): Promise<string> {
  const filePath = args.path as string
  const encoding = String(args.encoding || 'auto').trim() || 'auto'

  if (!filePath) throw new Error('path is required')

  const resolved = path.resolve(filePath)
  logger.info(TAG, `Reading file: ${resolved}`)

  if (!fs.existsSync(resolved)) {
    throw new Error(`File not found: ${resolved}`)
  }

  const stat = fs.statSync(resolved)
  if (stat.isDirectory()) {
    throw new Error(`Path is a directory, not a file: ${resolved}`)
  }

  // Limit file size to 1MB
  if (stat.size > 1024 * 1024) {
    throw new Error(`File too large (${(stat.size / 1024 / 1024).toFixed(1)}MB). Maximum is 1MB.`)
  }

  const buffer = fs.readFileSync(resolved)
  return decodeTextBuffer(buffer, {
    preferredEncoding: encoding,
    forceEncoding: encoding.toLowerCase() !== 'auto'
  }).text
}

// ---- file_write ----

const fileWriteDef: ToolDefinition = {
  name: 'file_write',
  description: 'Write content to a file. Creates the file if it does not exist.',
  category: 'file',
  parameters: {
    type: 'object',
    properties: {
      path: {
        type: 'string',
        description: 'The file path to write to'
      },
      content: {
        type: 'string',
        description: 'The content to write'
      },
      append: {
        type: 'boolean',
        description: 'If true, append to file instead of overwriting. Defaults to false.'
      }
    },
    required: ['path', 'content']
  }
}

async function fileWriteHandler(args: Record<string, unknown>): Promise<string> {
  const filePath = args.path as string
  const content = args.content as string
  const append = args.append as boolean ?? false

  if (!filePath) throw new Error('path is required')
  if (content === undefined || content === null) throw new Error('content is required')

  const resolved = path.resolve(filePath)
  logger.info(TAG, `Writing file: ${resolved} (append: ${append})`)

  // Ensure parent directory exists
  const dir = path.dirname(resolved)
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true })
  }

  if (append) {
    fs.appendFileSync(resolved, content, 'utf-8')
  } else {
    fs.writeFileSync(resolved, content, 'utf-8')
  }

  const stat = fs.statSync(resolved)
  return `File written successfully: ${resolved} (${stat.size} bytes)`
}

// ---- file_list ----

const fileListDef: ToolDefinition = {
  name: 'file_list',
  description: 'List files and directories in a given directory.',
  category: 'file',
  parameters: {
    type: 'object',
    properties: {
      directory: {
        type: 'string',
        description: 'The directory path to list'
      },
      pattern: {
        type: 'string',
        description: 'Optional glob-like pattern to filter (e.g. "*.ts"). Simple extension matching only.'
      }
    },
    required: ['directory']
  }
}

async function fileListHandler(args: Record<string, unknown>): Promise<string> {
  const directory = args.directory as string
  const pattern = args.pattern as string | undefined

  if (!directory) throw new Error('directory is required')

  const resolved = path.resolve(directory)
  logger.info(TAG, `Listing directory: ${resolved}`)

  if (!fs.existsSync(resolved)) {
    throw new Error(`Directory not found: ${resolved}`)
  }

  const stat = fs.statSync(resolved)
  if (!stat.isDirectory()) {
    throw new Error(`Path is not a directory: ${resolved}`)
  }

  let entries = fs.readdirSync(resolved, { withFileTypes: true })

  // Simple pattern matching (*.ext)
  if (pattern) {
    const ext = pattern.startsWith('*.') ? pattern.slice(1) : null
    if (ext) {
      entries = entries.filter(e => e.name.endsWith(ext))
    }
  }

  // Limit to 500 entries
  const limited = entries.slice(0, 500)
  const lines = limited.map(e => {
    const type = e.isDirectory() ? '[DIR]' : '[FILE]'
    return `${type} ${e.name}`
  })

  if (entries.length > 500) {
    lines.push(`... and ${entries.length - 500} more entries`)
  }

  return lines.join('\n')
}

// ---- file_search ----

const fileSearchDef: ToolDefinition = {
  name: 'file_search',
  description: 'Search for a keyword in files within a directory. Returns matching lines with file paths.',
  category: 'file',
  parameters: {
    type: 'object',
    properties: {
      directory: {
        type: 'string',
        description: 'The directory to search in'
      },
      keyword: {
        type: 'string',
        description: 'The keyword or text to search for'
      },
      filePattern: {
        type: 'string',
        description: 'Optional file extension filter (e.g. "*.ts")'
      }
    },
    required: ['directory', 'keyword']
  }
}

async function fileSearchHandler(args: Record<string, unknown>): Promise<string> {
  const directory = args.directory as string
  const keyword = args.keyword as string
  const filePattern = args.filePattern as string | undefined

  if (!directory) throw new Error('directory is required')
  if (!keyword) throw new Error('keyword is required')

  const resolved = path.resolve(directory)
  logger.info(TAG, `Searching in ${resolved} for "${keyword}"`)

  if (!fs.existsSync(resolved)) {
    throw new Error(`Directory not found: ${resolved}`)
  }

  const results: string[] = []
  const maxResults = 100
  const ext = filePattern?.startsWith('*.') ? filePattern.slice(1) : null

  function searchDir(dir: string, depth: number): void {
    if (depth > 5 || results.length >= maxResults) return

    let entries: fs.Dirent[]
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }

    for (const entry of entries) {
      if (results.length >= maxResults) break

      const fullPath = path.join(dir, entry.name)

      // Skip node_modules, .git, etc.
      if (entry.isDirectory()) {
        if (['node_modules', '.git', 'dist', 'out', '.next'].includes(entry.name)) continue
        searchDir(fullPath, depth + 1)
        continue
      }

      if (!entry.isFile()) continue
      if (ext && !entry.name.endsWith(ext)) continue

      // Skip binary/large files
      try {
        const stat = fs.statSync(fullPath)
        if (stat.size > 512 * 1024) continue // skip files > 512KB
      } catch {
        continue
      }

      try {
        const buffer = fs.readFileSync(fullPath)
        const content = decodeTextBuffer(buffer).text
        const lines = content.split('\n')
        for (let i = 0; i < lines.length; i++) {
          if (lines[i].includes(keyword)) {
            const relativePath = path.relative(resolved, fullPath)
            results.push(`${relativePath}:${i + 1}: ${lines[i].trim().slice(0, 200)}`)
            if (results.length >= maxResults) break
          }
        }
      } catch {
        // Skip unreadable files
      }
    }
  }

  searchDir(resolved, 0)

  if (results.length === 0) {
    return `No matches found for "${keyword}" in ${resolved}`
  }

  let output = results.join('\n')
  if (results.length >= maxResults) {
    output += `\n... (showing first ${maxResults} results)`
  }
  return output
}

// ---- file_tree ----

const fileTreeDef: ToolDefinition = {
  name: 'file_tree',
  description: '递归列出目录的完整文件树结构，适合快速理解项目布局。自动跳过 node_modules、.git、dist、out 等无关目录。',
  category: 'file',
  parameters: {
    type: 'object',
    properties: {
      directory: {
        type: 'string',
        description: '要扫描的根目录路径'
      },
      depth: {
        type: 'number',
        description: '最大递归深度，默认 4，最大 8'
      },
      showFiles: {
        type: 'boolean',
        description: '是否显示文件（true）还是只显示目录结构（false），默认 true'
      }
    },
    required: ['directory']
  }
}

// Directories to always skip
const SKIP_DIRS = new Set([
  'node_modules', '.git', 'dist', 'out', '.next', '.nuxt', 'build',
  '__pycache__', '.venv', 'venv', '.cache', 'coverage', '.turbo',
  '.idea', '.vscode', 'vendor', 'target', 'bin', 'obj'
])

// File extensions considered binary/unreadable (skip in tree)
const SKIP_EXTS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.svg',
  '.mp4', '.mp3', '.wav', '.zip', '.tar', '.gz', '.7z',
  '.exe', '.dll', '.so', '.dylib', '.bin', '.woff', '.woff2', '.ttf', '.eot',
  '.pdf', '.psd', '.ai', '.sketch'
])

async function fileTreeHandler(args: Record<string, unknown>): Promise<string> {
  const directory = args.directory as string
  const maxDepth = Math.min(Number(args.depth ?? 4), 8)
  const showFiles = (args.showFiles as boolean) !== false

  if (!directory) throw new Error('directory is required')

  const resolved = path.resolve(directory)
  logger.info(TAG, `Building file tree: ${resolved} (depth=${maxDepth})`)

  if (!fs.existsSync(resolved)) throw new Error(`Directory not found: ${resolved}`)
  if (!fs.statSync(resolved).isDirectory()) throw new Error(`Not a directory: ${resolved}`)

  const lines: string[] = [`${path.basename(resolved)}/`]
  let fileCount = 0
  let dirCount = 0

  function walk(dir: string, prefix: string, depth: number): void {
    if (depth > maxDepth) return

    let entries: fs.Dirent[]
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }

    // Sort: directories first, then files, alphabetically
    entries.sort((a, b) => {
      if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1
      return a.name.localeCompare(b.name)
    })

    // Filter
    const visible = entries.filter(e => {
      if (e.name.startsWith('.') && e.name !== '.env' && e.name !== '.env.example') return false
      if (e.isDirectory() && SKIP_DIRS.has(e.name)) return false
      if (!showFiles && e.isFile()) return false
      if (e.isFile() && SKIP_EXTS.has(path.extname(e.name).toLowerCase())) return false
      return true
    })

    visible.forEach((entry, idx) => {
      const isLast = idx === visible.length - 1
      const connector = isLast ? '└── ' : '├── '
      const childPrefix = isLast ? '    ' : '│   '

      if (entry.isDirectory()) {
        lines.push(`${prefix}${connector}${entry.name}/`)
        dirCount++
        walk(path.join(dir, entry.name), prefix + childPrefix, depth + 1)
      } else {
        const size = (() => {
          try {
            const s = fs.statSync(path.join(dir, entry.name)).size
            return s < 1024 ? `${s}B` : s < 1024 * 1024 ? `${(s / 1024).toFixed(1)}KB` : `${(s / 1024 / 1024).toFixed(1)}MB`
          } catch { return '' }
        })()
        lines.push(`${prefix}${connector}${entry.name}${size ? ` (${size})` : ''}`)
        fileCount++
      }

      // Safety cap
      if (lines.length > 2000) return
    })
  }

  walk(resolved, '', 0)

  if (lines.length >= 2000) {
    lines.push('... (输出已截断，目录内容过多)')
  }

  lines.push(`\n共 ${dirCount} 个目录，${fileCount} 个文件`)
  return lines.join('\n')
}

// ---- Register all file tools ----

export function registerFileTools(): void {
  registerTool(fileReadDef, fileReadHandler)
  registerTool(fileWriteDef, fileWriteHandler)
  registerTool(fileListDef, fileListHandler)
  registerTool(fileSearchDef, fileSearchHandler)
  registerTool(fileTreeDef, fileTreeHandler)
  logger.info(TAG, 'File tools registered')
}
