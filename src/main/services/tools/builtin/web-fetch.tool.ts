import type { ToolDefinition } from '../../../../shared/types'
import { registerTool } from '../tool-registry'
import { logger } from '../../../../shared/utils/logger'

const TAG = 'WebFetchTool'

// Block file:// and internal IPs
function isBlockedUrl(url: string): boolean {
  try {
    const parsed = new URL(url)
    if (parsed.protocol === 'file:') return true
    const hostname = parsed.hostname
    // Block internal IPs
    if (
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname.startsWith('192.168.') ||
      hostname.startsWith('10.') ||
      hostname.startsWith('172.16.') ||
      hostname === '0.0.0.0' ||
      hostname === '::1'
    ) {
      return true
    }
    return false
  } catch {
    return true
  }
}

function stripHtmlTags(html: string): string {
  // Remove script and style tags and their contents
  let text = html.replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
  text = text.replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
  // Remove HTML tags
  text = text.replace(/<[^>]+>/g, ' ')
  // Normalize whitespace
  text = text.replace(/\s+/g, ' ').trim()
  return text
}

export const webFetchDefinition: ToolDefinition = {
  name: 'web_fetch',
  description: 'Fetch content from a URL. Returns the page text content. Use this to look up information on the web.',
  category: 'browser',
  parameters: {
    type: 'object',
    properties: {
      url: {
        type: 'string',
        description: 'The URL to fetch'
      },
      mode: {
        type: 'string',
        enum: ['text', 'html', 'selector'],
        description: 'Output mode: "text" for plain text (default), "html" for raw HTML, "selector" to extract via CSS selector'
      },
      selector: {
        type: 'string',
        description: 'CSS selector to extract specific elements (only used when mode is "selector")'
      }
    },
    required: ['url']
  }
}

async function webFetchHandler(args: Record<string, unknown>): Promise<string> {
  const url = args.url as string
  const mode = (args.mode as string) || 'text'

  if (!url) {
    throw new Error('URL is required')
  }

  if (isBlockedUrl(url)) {
    throw new Error('URL is blocked: local/internal addresses and file:// protocol are not allowed')
  }

  logger.info(TAG, `Fetching: ${url} (mode: ${mode})`)

  const response = await fetch(url, {
    headers: {
      'User-Agent': 'GoRabbit/1.0 (AI Agent)',
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
    },
    signal: AbortSignal.timeout(15_000)
  })

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${response.statusText}`)
  }

  const html = await response.text()

  if (mode === 'html') {
    return html.slice(0, 50_000)
  }

  // Plain text mode
  const text = stripHtmlTags(html)
  return text.slice(0, 30_000)
}

export function registerWebFetchTool(): void {
  registerTool(webFetchDefinition, webFetchHandler)
}
