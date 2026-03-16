import { shell, Notification } from 'electron'
import type { ToolDefinition } from '../../../../shared/types'
import { registerTool } from '../tool-registry'
import { logger } from '../../../../shared/utils/logger'

const TAG = 'DesktopTool'

// ---- open_url ----

const openUrlDef: ToolDefinition = {
  name: 'open_url',
  description: 'Open a URL in the user\'s default web browser. Use this when the user wants to visit a website, open a link, or you need to show them a web page.',
  category: 'browser',
  parameters: {
    type: 'object',
    properties: {
      url: {
        type: 'string',
        description: 'The URL to open in the browser (must start with http:// or https://)'
      }
    },
    required: ['url']
  }
}

async function openUrlHandler(args: Record<string, unknown>): Promise<string> {
  const url = args.url as string
  if (!url) throw new Error('url is required')

  // Validate URL
  try {
    const parsed = new URL(url)
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      throw new Error(`Only http:// and https:// URLs are allowed, got: ${parsed.protocol}`)
    }
  } catch (e: any) {
    if (e.message.includes('Only http')) throw e
    throw new Error(`Invalid URL: ${url}`)
  }

  logger.info(TAG, `Opening URL in browser: ${url}`)
  await shell.openExternal(url)
  return `Opened in browser: ${url}`
}

// ---- open_path ----

const openPathDef: ToolDefinition = {
  name: 'open_path',
  description: 'Open a file or folder with the system\'s default application. For example: open a PDF with the PDF reader, open a folder in the file explorer, open an image with the image viewer.',
  category: 'file',
  parameters: {
    type: 'object',
    properties: {
      path: {
        type: 'string',
        description: 'The file or folder path to open'
      }
    },
    required: ['path']
  }
}

async function openPathHandler(args: Record<string, unknown>): Promise<string> {
  const filePath = args.path as string
  if (!filePath) throw new Error('path is required')

  logger.info(TAG, `Opening path: ${filePath}`)
  const errorMessage = await shell.openPath(filePath)

  if (errorMessage) {
    throw new Error(`Failed to open: ${errorMessage}`)
  }

  return `Opened: ${filePath}`
}

// ---- desktop_notify ----

const desktopNotifyDef: ToolDefinition = {
  name: 'desktop_notify',
  description: 'Show a system desktop notification to the user. Use this to alert the user about completed tasks, important events, or reminders.',
  category: 'system',
  parameters: {
    type: 'object',
    properties: {
      title: {
        type: 'string',
        description: 'Notification title'
      },
      body: {
        type: 'string',
        description: 'Notification body text'
      },
      urgent: {
        type: 'boolean',
        description: 'If true, the notification will be marked as urgent. Defaults to false.'
      }
    },
    required: ['title', 'body']
  }
}

async function desktopNotifyHandler(args: Record<string, unknown>): Promise<string> {
  const title = args.title as string
  const body = args.body as string
  const urgent = args.urgent as boolean ?? false

  if (!title) throw new Error('title is required')
  if (!body) throw new Error('body is required')

  logger.info(TAG, `Sending notification: ${title}`)

  if (!Notification.isSupported()) {
    return 'Desktop notifications are not supported on this system. Message: ' + title + ' - ' + body
  }

  const notification = new Notification({
    title,
    body,
    urgency: urgent ? 'critical' : 'normal'
  })

  notification.show()
  return `Notification sent: "${title}"`
}

// ---- Register ----

export function registerDesktopTools(): void {
  registerTool(openUrlDef, openUrlHandler)
  registerTool(openPathDef, openPathHandler)
  registerTool(desktopNotifyDef, desktopNotifyHandler)
  logger.info(TAG, 'Desktop tools registered (open_url, open_path, desktop_notify)')
}
