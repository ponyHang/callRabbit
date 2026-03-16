import { BrowserWindow } from 'electron'
import fs from 'fs'
import path from 'path'
import type { ToolDefinition } from '../../../../shared/types'
import { registerTool } from '../tool-registry'
import { logger } from '../../../../shared/utils/logger'
import { resolveManagedOutputPath } from '../../storage/resource-storage.service'

const TAG = 'ScreenshotTool'

const screenshotDef: ToolDefinition = {
  name: 'screenshot',
  description: 'Take a screenshot of a web page by loading it in a background browser window.',
  category: 'browser',
  parameters: {
    type: 'object',
    properties: {
      url: {
        type: 'string',
        description: 'The URL to take a screenshot of'
      },
      width: {
        type: 'number',
        description: 'Viewport width in pixels (default: 1280)'
      },
      height: {
        type: 'number',
        description: 'Viewport height in pixels (default: 800)'
      }
    },
    required: ['url']
  }
}

async function screenshotHandler(args: Record<string, unknown>): Promise<string> {
  const url = args.url as string
  const width = (args.width as number) || 1280
  const height = (args.height as number) || 800

  if (!url) throw new Error('URL is required')

  // Block local URLs
  try {
    const parsed = new URL(url)
    if (parsed.protocol === 'file:') throw new Error('file:// protocol is not allowed')
  } catch (e: any) {
    if (e.message.includes('not allowed')) throw e
    throw new Error(`Invalid URL: ${url}`)
  }

  logger.info(TAG, `Taking screenshot of: ${url}`)

  const win = new BrowserWindow({
    width,
    height,
    show: false,
    webPreferences: {
      offscreen: true,
      nodeIntegration: false,
      contextIsolation: true
    }
  })

  try {
    await win.loadURL(url)
    // Wait for page to settle
    await new Promise(resolve => setTimeout(resolve, 2000))

    const image = await win.webContents.capturePage()
    const pngBuffer = image.toPNG()
    const parsedUrl = new URL(url)
    const screenshotPath = resolveManagedOutputPath({
      type: 'screenshots',
      source: 'web-capture',
      taskSource: parsedUrl.hostname || 'page',
      defaultFileName: `${Date.now()}-${(parsedUrl.hostname || 'page').replace(/[^a-z0-9.-]+/gi, '_')}.png`
    })
    fs.mkdirSync(path.dirname(screenshotPath), { recursive: true })
    fs.writeFileSync(screenshotPath, pngBuffer)
    logger.info(TAG, `Screenshot saved: ${screenshotPath}`)

    const base64 = pngBuffer.toString('base64')
    return `data:image/png;base64,${base64}`
  } finally {
    win.destroy()
  }
}

export function registerScreenshotTool(): void {
  registerTool(screenshotDef, screenshotHandler)
}
