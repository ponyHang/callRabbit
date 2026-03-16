import { BrowserWindow } from 'electron'
import fs from 'fs'
import path from 'path'
import { pathToFileURL } from 'url'
import PptxGenJS from 'pptxgenjs'
import { logger } from '../../../shared/utils/logger'

const TAG = 'PptxExportService'

export interface HtmlDeckPptxExportOptions {
  htmlPath: string
  pptxPath: string
  slideCount: number
  ratio: '16:9' | '4:3'
  title?: string
  author?: string
}

interface RatioMeta {
  viewportWidth: number
  viewportHeight: number
  pptWidthInches: number
  pptHeightInches: number
}

const RATIO_META: Record<'16:9' | '4:3', RatioMeta> = {
  '16:9': {
    viewportWidth: 1600,
    viewportHeight: 900,
    pptWidthInches: 13.333,
    pptHeightInches: 7.5
  },
  '4:3': {
    viewportWidth: 1600,
    viewportHeight: 1200,
    pptWidthInches: 10,
    pptHeightInches: 7.5
  }
}

function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}

function ensurePptxExtension(filePath: string): string {
  return filePath.toLowerCase().endsWith('.pptx') ? filePath : `${filePath}.pptx`
}

async function waitForDeckReady(win: BrowserWindow): Promise<void> {
  await win.webContents.executeJavaScript(`
    (async () => {
      if (document.fonts?.ready) {
        try { await document.fonts.ready } catch {}
      }

      const pendingImages = Array.from(document.images || []).filter(img => !img.complete)
      await Promise.all(pendingImages.map(img => new Promise(resolve => {
        const done = () => resolve(true)
        img.addEventListener('load', done, { once: true })
        img.addEventListener('error', done, { once: true })
      })))

      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      return true
    })()
  `)
  await delay(120)
}

async function renderDeckSlide(win: BrowserWindow, index: number): Promise<void> {
  await win.webContents.executeJavaScript(`
    (async () => {
      if (typeof render === 'function') {
        render(${index})
      }
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      return true
    })()
  `)
  await delay(120)
}

export async function exportHtmlDeckToPptx(options: HtmlDeckPptxExportOptions): Promise<{
  pptxPath: string
  slideCount: number
}> {
  if (options.slideCount <= 0) {
    throw new Error('slideCount must be greater than 0')
  }

  const htmlPath = path.resolve(options.htmlPath)
  const pptxPath = path.resolve(ensurePptxExtension(options.pptxPath))
  const ratio = options.ratio === '4:3' ? '4:3' : '16:9'
  const meta = RATIO_META[ratio]

  if (!fs.existsSync(htmlPath)) {
    throw new Error(`HTML file not found: ${htmlPath}`)
  }

  fs.mkdirSync(path.dirname(pptxPath), { recursive: true })

  const win = new BrowserWindow({
    width: meta.viewportWidth,
    height: meta.viewportHeight,
    show: false,
    useContentSize: true,
    webPreferences: {
      offscreen: true,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  })

  try {
    const deckUrl = `${pathToFileURL(htmlPath).toString()}?export=pptx`
    logger.info(TAG, `Loading deck for PPTX export: ${deckUrl}`)
    await win.loadURL(deckUrl)
    await waitForDeckReady(win)

    const pptx = new PptxGenJS()
    const layoutName = ratio === '4:3' ? 'GORABBIT_4_3' : 'GORABBIT_WIDE'
    pptx.defineLayout({
      name: layoutName,
      width: meta.pptWidthInches,
      height: meta.pptHeightInches
    })
    pptx.layout = layoutName
    pptx.author = options.author || 'GoRabbit'
    pptx.company = 'GoRabbit'
    pptx.subject = options.title || 'GoRabbit Presentation'
    pptx.title = options.title || 'GoRabbit Presentation'

    for (let index = 0; index < options.slideCount; index += 1) {
      await renderDeckSlide(win, index)
      const image = await win.webContents.capturePage()
      const data = `data:image/png;base64,${image.toPNG().toString('base64')}`
      const slide = pptx.addSlide()
      slide.addImage({
        data,
        x: 0,
        y: 0,
        w: meta.pptWidthInches,
        h: meta.pptHeightInches
      })
    }

    await pptx.writeFile({ fileName: pptxPath })
    logger.info(TAG, `PPTX exported successfully: ${pptxPath}`)

    return {
      pptxPath,
      slideCount: options.slideCount
    }
  } finally {
    if (!win.isDestroyed()) {
      win.destroy()
    }
  }
}
