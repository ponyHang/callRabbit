import { BrowserWindow, shell, session } from 'electron'
import { join } from 'path'
import { is } from '@electron-toolkit/utils'
import { logger } from '../shared/utils/logger'

const TAG = 'Window'

let mainWindow: BrowserWindow | null = null

export function createMainWindow(): BrowserWindow {
  // Set CSP headers for security (only in production)
  if (!is.dev) {
    session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
      callback({
        responseHeaders: {
          ...details.responseHeaders,
          'Content-Security-Policy': [
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: file:; connect-src 'self' https:; font-src 'self' data:"
          ]
        }
      })
    })
  }

  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 720,
    minHeight: 600,
    show: false,
    frame: false,
    titleBarStyle: 'hidden',
    titleBarOverlay: false,
    autoHideMenuBar: true,
    title: 'GoRabbit',
    icon: is.dev
      ? join(__dirname, '../../resources/assets/GoRabbit.png')
      : join(process.resourcesPath, 'assets/GoRabbit.png'),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  // Keep native menu fully disabled on Windows/Linux so Alt does not surface it.
  mainWindow.removeMenu()
  mainWindow.setMenuBarVisibility(false)

  mainWindow.webContents.on('before-input-event', (event, input) => {
    const isPureAlt = input.key === 'Alt' && !input.control && !input.shift && !input.meta
    const isF10 = input.key === 'F10' && !input.control && !input.shift && !input.meta
    const isAltSpace = input.key === ' ' && input.alt && !input.control && !input.shift && !input.meta
    if (isPureAlt || isF10 || isAltSpace) {
      event.preventDefault()
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow?.show()
    logger.info(TAG, 'Main window shown')
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  // HMR for renderer
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }

  return mainWindow
}

export function getMainWindow(): BrowserWindow | null {
  return mainWindow
}
