import fs from 'fs'
import path from 'path'
import type { ToolDefinition } from '../../../../shared/types'
import { logger } from '../../../../shared/utils/logger'
import { registerTool } from '../tool-registry'
import { exportHtmlDeckToPptx } from '../../presentation/pptx-export.service'
import { resolveManagedOutputPath } from '../../storage/resource-storage.service'

const TAG = 'PptGenerateHtmlTool'

type HtmlSlideLayout = 'auto' | 'cover' | 'section' | 'content' | 'image-right' | 'image-left' | 'metrics' | 'timeline' | 'quote' | 'comparison' | 'columns'
type ImageFitMode = 'cover' | 'contain'

interface HtmlMetric {
  label: string
  value: string
  detail?: string
  delta?: string
}

interface HtmlTimelineItem {
  title: string
  detail?: string
  time?: string
}

interface HtmlColumn {
  title?: string
  body?: string
  bullets: string[]
}

interface HtmlQuote {
  text: string
  author?: string
}

interface HtmlSlide {
  title: string
  kicker?: string
  body?: string
  bullets: string[]
  footer?: string
  notes?: string
  imageUrl?: string
  imageFit: ImageFitMode
  layout: HtmlSlideLayout
  callout?: string
  tags: string[]
  stats: HtmlMetric[]
  timeline: HtmlTimelineItem[]
  columns: HtmlColumn[]
  quote?: HtmlQuote
}

interface NotesDocumentItem {
  index: number
  title: string
  notes?: string
}

const def: ToolDefinition = {
  name: 'ppt_generate_html',
  description: 'Generate a self-contained HTML slide deck for PPT-like presentations. Supports richer layouts such as cover slides, section pages, image layouts, metrics cards, timeline pages, quotes, and comparison/column blocks.',
  category: 'file',
  parameters: {
    type: 'object',
    properties: {
      outputPath: {
        type: 'string',
        description: 'Output HTML file path, e.g. ./artifacts/quarterly-review.html'
      },
      title: {
        type: 'string',
        description: 'Presentation title shown in the browser title and top bar'
      },
      subtitle: {
        type: 'string',
        description: 'Optional presentation subtitle'
      },
      author: {
        type: 'string',
        description: 'Optional author, team, or department name'
      },
      theme: {
        type: 'string',
        description: 'Visual theme: business, executive, aurora, dark, gradient, or minimal'
      },
      ratio: {
        type: 'string',
        description: 'Slide ratio: 16:9 or 4:3. Defaults to 16:9'
      },
      slides: {
        type: 'array',
        description: 'Structured slides. Each slide can include layout, kicker, body, bullets, callout, tags, stats, timeline, columns, quote, footer, notes, imageUrl, and imageFit.',
        items: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            kicker: { type: 'string' },
            body: { type: 'string' },
            bullets: {
              type: 'array',
              items: { type: 'string' }
            },
            layout: {
              type: 'string',
              enum: ['auto', 'cover', 'section', 'content', 'image-right', 'image-left', 'metrics', 'timeline', 'quote', 'comparison', 'columns']
            },
            callout: { type: 'string' },
            tags: {
              type: 'array',
              items: { type: 'string' }
            },
            stats: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  label: { type: 'string' },
                  value: { type: 'string' },
                  detail: { type: 'string' },
                  delta: { type: 'string' }
                }
              }
            },
            timeline: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  time: { type: 'string' },
                  title: { type: 'string' },
                  detail: { type: 'string' }
                }
              }
            },
            columns: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  body: { type: 'string' },
                  bullets: {
                    type: 'array',
                    items: { type: 'string' }
                  }
                }
              }
            },
            quote: {
              type: 'object',
              properties: {
                text: { type: 'string' },
                author: { type: 'string' }
              }
            },
            footer: { type: 'string' },
            notes: { type: 'string' },
            imageUrl: { type: 'string' },
            imageFit: { type: 'string', enum: ['cover', 'contain'] }
          },
          required: ['title']
        }
      },
      notesOutputPath: {
        type: 'string',
        description: 'Optional Markdown file path for presenter notes / speaker script export.'
      },
      pptxOutputPath: {
        type: 'string',
        description: 'Optional PPTX file path. When provided, the generated HTML deck will also be exported into a .pptx presentation via rendered slide images.'
      },
      outline: {
        type: 'string',
        description: 'Optional fallback outline. Use # / ## to create slides, - for bullets, and directives like 布局:, 引导语:, 标签:, 强调:, 图片:, 图片适配:, 数据:, 时间线:, 栏目:, 引用:, 引用作者:, 页脚:, 备注:.'
      }
    },
    required: ['outputPath', 'title']
  }
}

function ensureHtmlExtension(filePath: string): string {
  return filePath.toLowerCase().endsWith('.html') ? filePath : `${filePath}.html`
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function normalizeText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value
    .map(item => (typeof item === 'string' ? item.trim() : ''))
    .filter(Boolean)
}

function splitInlineList(value: string): string[] {
  return value
    .split(/[、,，;；]/)
    .map(item => item.trim())
    .filter(Boolean)
}

function splitPipeSegments(value: string): string[] {
  return value
    .split(/[|｜]/)
    .map(item => item.trim())
    .filter(Boolean)
}

function normalizeLayout(value: unknown): HtmlSlideLayout {
  const normalized = normalizeText(value).toLowerCase()
  switch (normalized) {
    case 'cover':
    case 'section':
    case 'content':
    case 'image-right':
    case 'image-left':
    case 'metrics':
    case 'timeline':
    case 'quote':
    case 'comparison':
    case 'columns':
      return normalized
    default:
      return 'auto'
  }
}

function normalizeImageFit(value: unknown): ImageFitMode {
  return normalizeText(value).toLowerCase() === 'contain' ? 'contain' : 'cover'
}

function createEmptySlide(index: number, title?: string): HtmlSlide {
  return {
    title: title || `第 ${index + 1} 页`,
    bullets: [],
    imageFit: 'cover',
    layout: 'auto',
    tags: [],
    stats: [],
    timeline: [],
    columns: []
  }
}

function normalizeMetric(value: unknown): HtmlMetric | null {
  if (!value || typeof value !== 'object') return null
  const data = value as Record<string, unknown>
  const label = normalizeText(data.label)
  const metricValue = normalizeText(data.value)
  if (!label || !metricValue) return null
  const detail = normalizeText(data.detail)
  const delta = normalizeText(data.delta)
  return {
    label,
    value: metricValue,
    detail: detail || undefined,
    delta: delta || undefined
  }
}

function normalizeTimelineItem(value: unknown): HtmlTimelineItem | null {
  if (!value || typeof value !== 'object') return null
  const data = value as Record<string, unknown>
  const title = normalizeText(data.title)
  if (!title) return null
  const detail = normalizeText(data.detail)
  const time = normalizeText(data.time)
  return {
    title,
    detail: detail || undefined,
    time: time || undefined
  }
}

function normalizeColumn(value: unknown): HtmlColumn | null {
  if (!value || typeof value !== 'object') return null
  const data = value as Record<string, unknown>
  const title = normalizeText(data.title)
  const body = normalizeText(data.body)
  const bullets = normalizeStringArray(data.bullets)
  if (!title && !body && bullets.length === 0) return null
  return {
    title: title || undefined,
    body: body || undefined,
    bullets
  }
}

function normalizeQuote(value: unknown): HtmlQuote | null {
  if (typeof value === 'string') {
    const text = value.trim()
    return text ? { text } : null
  }
  if (!value || typeof value !== 'object') return null
  const data = value as Record<string, unknown>
  const text = normalizeText(data.text)
  if (!text) return null
  const author = normalizeText(data.author)
  return {
    text,
    author: author || undefined
  }
}

function normalizeSlidesInput(value: unknown): HtmlSlide[] {
  if (!Array.isArray(value)) return []

  return value
    .map((item, index) => normalizeSlide(item, index))
    .filter((item): item is HtmlSlide => !!item)
}

function normalizeSlide(value: unknown, index: number): HtmlSlide | null {
  if (typeof value === 'string') {
    const text = value.trim()
    if (!text) return null
    return { ...createEmptySlide(index), body: text }
  }

  if (!value || typeof value !== 'object') return null

  const data = value as Record<string, unknown>
  const slide = createEmptySlide(index, normalizeText(data.title) || `第 ${index + 1} 页`)
  slide.kicker = normalizeText(data.kicker) || undefined
  slide.body = normalizeText(data.body) || undefined
  slide.bullets = normalizeStringArray(data.bullets)
  slide.footer = normalizeText(data.footer) || undefined
  slide.notes = normalizeText(data.notes) || undefined
  slide.imageUrl = normalizeText(data.imageUrl) || undefined
  slide.imageFit = normalizeImageFit(data.imageFit)
  slide.layout = normalizeLayout(data.layout)
  slide.callout = normalizeText(data.callout) || undefined
  slide.tags = normalizeStringArray(data.tags)
  slide.stats = Array.isArray(data.stats)
    ? data.stats.map(normalizeMetric).filter((item): item is HtmlMetric => !!item)
    : []
  slide.timeline = Array.isArray(data.timeline)
    ? data.timeline.map(normalizeTimelineItem).filter((item): item is HtmlTimelineItem => !!item)
    : []
  slide.columns = Array.isArray(data.columns)
    ? data.columns.map(normalizeColumn).filter((item): item is HtmlColumn => !!item)
    : []
  slide.quote = normalizeQuote(data.quote) || undefined

  if (!slide.title && !slide.body && slide.bullets.length === 0) return null
  return slide
}

function parseMetricLine(value: string): HtmlMetric | null {
  const [label, metricValue, detail, delta] = splitPipeSegments(value)
  if (!label || !metricValue) return null
  return {
    label,
    value: metricValue,
    detail: detail || undefined,
    delta: delta || undefined
  }
}

function parseTimelineLine(value: string): HtmlTimelineItem | null {
  const segments = splitPipeSegments(value)
  if (segments.length === 0) return null
  if (segments.length === 1) return { title: segments[0] }
  if (segments.length === 2) return { title: segments[0], detail: segments[1] }
  return {
    time: segments[0],
    title: segments[1],
    detail: segments.slice(2).join(' | ')
  }
}

function parseColumnLine(value: string): HtmlColumn | null {
  const segments = splitPipeSegments(value)
  if (segments.length === 0) return null
  if (segments.length === 1) return { title: segments[0], bullets: [] }
  if (segments.length === 2) return { title: segments[0], body: segments[1], bullets: [] }
  return {
    title: segments[0],
    body: segments[1] || undefined,
    bullets: splitInlineList(segments.slice(2).join('；'))
  }
}

function parseOutline(outline: string): HtmlSlide[] {
  const lines = outline.split(/\r?\n/)
  const slides: HtmlSlide[] = []
  let current: HtmlSlide | null = null
  let bodyLines: string[] = []

  const flushCurrent = (): void => {
    if (!current) return
    const body = bodyLines.join('\n').trim()
    if (body) current.body = body
    slides.push(current)
    current = null
    bodyLines = []
  }

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line) {
      if (bodyLines.length > 0) bodyLines.push('')
      continue
    }

    if (line.startsWith('# ')) {
      flushCurrent()
      current = createEmptySlide(slides.length, line.slice(2).trim() || `第 ${slides.length + 1} 页`)
      continue
    }

    if (line.startsWith('## ')) {
      flushCurrent()
      current = createEmptySlide(slides.length, line.slice(3).trim() || `第 ${slides.length + 1} 页`)
      continue
    }

    if (!current) {
      current = createEmptySlide(slides.length)
    }

    if (line.startsWith('- ') || line.startsWith('* ')) {
      current.bullets.push(line.slice(2).trim())
      continue
    }

    if (/^布局[:：]/.test(line)) {
      current.layout = normalizeLayout(line.replace(/^布局[:：]/, ''))
      continue
    }

    if (/^(引导语|眉标题|Kicker)[:：]/i.test(line)) {
      current.kicker = line.replace(/^(引导语|眉标题|Kicker)[:：]/i, '').trim() || undefined
      continue
    }

    if (/^(标签|标签组|Tags)[:：]/i.test(line)) {
      current.tags.push(...splitInlineList(line.replace(/^(标签|标签组|Tags)[:：]/i, '')))
      continue
    }

    if (/^(强调|摘要|Callout)[:：]/i.test(line)) {
      current.callout = line.replace(/^(强调|摘要|Callout)[:：]/i, '').trim() || undefined
      continue
    }

    if (/^备注[:：]/.test(line)) {
      current.notes = line.replace(/^备注[:：]/, '').trim()
      continue
    }

    if (/^页脚[:：]/.test(line)) {
      current.footer = line.replace(/^页脚[:：]/, '').trim()
      continue
    }

    if (/^图片[:：]/.test(line)) {
      current.imageUrl = line.replace(/^图片[:：]/, '').trim()
      continue
    }

    if (/^(图片适配|ImageFit)[:：]/i.test(line)) {
      current.imageFit = normalizeImageFit(line.replace(/^(图片适配|ImageFit)[:：]/i, ''))
      continue
    }

    if (/^(数据|指标|Stats)[:：]/i.test(line)) {
      const metric = parseMetricLine(line.replace(/^(数据|指标|Stats)[:：]/i, '').trim())
      if (metric) current.stats.push(metric)
      continue
    }

    if (/^(时间线|Timeline)[:：]/i.test(line)) {
      const timeline = parseTimelineLine(line.replace(/^(时间线|Timeline)[:：]/i, '').trim())
      if (timeline) current.timeline.push(timeline)
      continue
    }

    if (/^(栏目|对比|Columns?)[:：]/i.test(line)) {
      const column = parseColumnLine(line.replace(/^(栏目|对比|Columns?)[:：]/i, '').trim())
      if (column) current.columns.push(column)
      continue
    }

    if (/^(引用|Quote)[:：]/i.test(line)) {
      const text = line.replace(/^(引用|Quote)[:：]/i, '').trim()
      if (text) current.quote = { text, author: current.quote?.author }
      continue
    }

    if (/^(引用作者|QuoteAuthor)[:：]/i.test(line)) {
      const author = line.replace(/^(引用作者|QuoteAuthor)[:：]/i, '').trim()
      if (author) current.quote = { text: current.quote?.text || current.title, author }
      continue
    }

    bodyLines.push(line)
  }

  flushCurrent()
  return slides.filter(item => item.title || item.body || item.bullets.length > 0)
}

function resolveSlides(args: Record<string, unknown>): HtmlSlide[] {
  const rawSlides = args.slides
  if (Array.isArray(rawSlides)) {
    return normalizeSlidesInput(rawSlides)
  }

  if (typeof rawSlides === 'string' && rawSlides.trim()) {
    try {
      const parsed = JSON.parse(rawSlides)
      return normalizeSlidesInput(parsed)
    } catch {
      return parseOutline(rawSlides)
    }
  }

  const outline = normalizeText(args.outline)
  if (outline) {
    return parseOutline(outline)
  }

  return []
}

function getThemeTokens(theme: string): {
  bodyBg: string
  topbarBg: string
  slideBg: string
  accent: string
  text: string
  textMuted: string
  border: string
} {
  switch (theme) {
    case 'executive':
      return {
        bodyBg: '#eef4ff',
        topbarBg: 'rgba(255, 255, 255, 0.88)',
        slideBg: 'linear-gradient(135deg, #ffffff 0%, #f3f7ff 55%, #e4edff 100%)',
        accent: '#1d4ed8',
        text: '#0f172a',
        textMuted: '#475569',
        border: 'rgba(29, 78, 216, 0.14)'
      }
    case 'aurora':
      return {
        bodyBg: '#08111f',
        topbarBg: 'rgba(10, 18, 34, 0.84)',
        slideBg: 'linear-gradient(135deg, #0f172a 0%, #132d46 50%, #1d4b5f 100%)',
        accent: '#22d3ee',
        text: '#f8fafc',
        textMuted: '#cbd5e1',
        border: 'rgba(34, 211, 238, 0.18)'
      }
    case 'dark':
      return {
        bodyBg: '#0b1220',
        topbarBg: 'rgba(15, 23, 42, 0.9)',
        slideBg: 'linear-gradient(135deg, #111827 0%, #0f172a 100%)',
        accent: '#60a5fa',
        text: '#f8fafc',
        textMuted: '#cbd5e1',
        border: 'rgba(148, 163, 184, 0.25)'
      }
    case 'gradient':
      return {
        bodyBg: '#f3f4f6',
        topbarBg: 'rgba(255, 255, 255, 0.84)',
        slideBg: 'linear-gradient(135deg, #312e81 0%, #7c3aed 50%, #ec4899 100%)',
        accent: '#fbbf24',
        text: '#ffffff',
        textMuted: 'rgba(255,255,255,0.86)',
        border: 'rgba(255,255,255,0.18)'
      }
    case 'minimal':
      return {
        bodyBg: '#f8fafc',
        topbarBg: 'rgba(255, 255, 255, 0.94)',
        slideBg: '#ffffff',
        accent: '#0f172a',
        text: '#0f172a',
        textMuted: '#475569',
        border: 'rgba(15, 23, 42, 0.08)'
      }
    case 'business':
    default:
      return {
        bodyBg: '#eef2ff',
        topbarBg: 'rgba(255, 255, 255, 0.9)',
        slideBg: 'linear-gradient(135deg, #ffffff 0%, #eff6ff 100%)',
        accent: '#2563eb',
        text: '#0f172a',
        textMuted: '#475569',
        border: 'rgba(37, 99, 235, 0.12)'
      }
  }
}

function renderParagraphs(text?: string): string {
  if (!text) return ''
  return text
    .split(/\n{2,}/)
    .map(block => block.trim())
    .filter(Boolean)
    .map(block => `<p>${escapeHtml(block).replace(/\n/g, '<br />')}</p>`)
    .join('')
}

function renderBullets(items: string[]): string {
  if (items.length === 0) return ''
  return `<ul class="slide-bullets">${items.map(item => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`
}

function renderTags(tags: string[]): string {
  if (tags.length === 0) return ''
  return `<div class="slide-tags">${tags.map(tag => `<span class="slide-tag">${escapeHtml(tag)}</span>`).join('')}</div>`
}

function renderCallout(callout?: string): string {
  return callout ? `<div class="slide-callout">${escapeHtml(callout)}</div>` : ''
}

function renderMetrics(stats: HtmlMetric[]): string {
  if (stats.length === 0) return ''
  return `<div class="slide-metrics">${stats.map(stat => `
    <article class="metric-card">
      <div class="metric-label">${escapeHtml(stat.label)}</div>
      <div class="metric-value">${escapeHtml(stat.value)}</div>
      ${stat.detail ? `<div class="metric-detail">${escapeHtml(stat.detail)}</div>` : ''}
      ${stat.delta ? `<div class="metric-delta">${escapeHtml(stat.delta)}</div>` : ''}
    </article>`).join('')}</div>`
}

function renderTimelineItems(items: HtmlTimelineItem[]): string {
  if (items.length === 0) return ''
  return `<div class="slide-timeline">${items.map((item, index) => `
    <article class="timeline-item">
      <div class="timeline-marker">
        <span class="timeline-dot"></span>
        ${index < items.length - 1 ? '<span class="timeline-line"></span>' : ''}
      </div>
      <div class="timeline-card">
        ${item.time ? `<div class="timeline-time">${escapeHtml(item.time)}</div>` : ''}
        <div class="timeline-title">${escapeHtml(item.title)}</div>
        ${item.detail ? `<div class="timeline-detail">${escapeHtml(item.detail)}</div>` : ''}
      </div>
    </article>`).join('')}</div>`
}

function renderColumns(columns: HtmlColumn[], comparison = false): string {
  if (columns.length === 0) return ''
  return `<div class="slide-columns${comparison ? ' is-comparison' : ''}">${columns.map((column, index) => `
    <article class="column-card${comparison && index === 0 ? ' is-primary' : ''}">
      ${column.title ? `<h3>${escapeHtml(column.title)}</h3>` : ''}
      ${column.body ? `<p>${escapeHtml(column.body)}</p>` : ''}
      ${renderBullets(column.bullets)}
    </article>`).join(comparison && columns.length === 2 ? '<div class="comparison-badge">VS</div>' : '')}</div>`
}

function renderQuoteBlock(quote?: HtmlQuote): string {
  if (!quote?.text) return ''
  return `<div class="slide-quote"><div class="quote-mark">?</div><blockquote>${escapeHtml(quote.text)}</blockquote>${quote.author ? `<div class="quote-author">? ${escapeHtml(quote.author)}</div>` : ''}</div>`
}

function renderMediaCard(slide: HtmlSlide, index: number): string {
  if (!slide.imageUrl) return ''
  return `<div class="slide-media"><img src="${escapeHtml(slide.imageUrl)}" alt="slide-${index + 1}" class="${slide.imageFit === 'contain' ? 'is-contain' : ''}" /></div>`
}

function resolveEffectiveLayout(slide: HtmlSlide, index: number): HtmlSlideLayout {
  if (slide.layout !== 'auto') return slide.layout
  if (slide.quote?.text) return 'quote'
  if (slide.timeline.length >= 2) return 'timeline'
  if (slide.stats.length >= 2) return 'metrics'
  if (slide.columns.length >= 2) return slide.columns.length === 2 ? 'comparison' : 'columns'
  if (slide.imageUrl) return index % 2 === 0 ? 'image-right' : 'image-left'
  if (index === 0 && !slide.body && slide.bullets.length === 0) return 'cover'
  if (!slide.body && slide.bullets.length === 0) return 'section'
  return 'content'
}

function renderLead(slide: HtmlSlide, index: number, hero = false): string {
  const kicker = escapeHtml(slide.kicker || `Slide ${index + 1}`)
  return `
    <div class="slide-meta-row">
      <span class="slide-kicker">${kicker}</span>
      ${renderTags(slide.tags)}
    </div>
    <h1 class="${hero ? 'slide-title slide-title--hero' : 'slide-title'}">${escapeHtml(slide.title)}</h1>`
}

function renderSlides(slides: HtmlSlide[]): string {
  return slides.map((slide, index) => {
    const layout = resolveEffectiveLayout(slide, index)
    const intro = `${renderLead(slide, index, layout === 'cover' || layout === 'section')}${renderParagraphs(slide.body)}${renderCallout(slide.callout)}`
    const bullets = renderBullets(slide.bullets)
    const footer = slide.footer ? `<footer>${escapeHtml(slide.footer)}</footer>` : ''
    const media = renderMediaCard(slide, index)
    const metrics = renderMetrics(slide.stats)
    const timeline = renderTimelineItems(slide.timeline)
    const quote = renderQuoteBlock(slide.quote)
    const columns = renderColumns(slide.columns, layout === 'comparison')

    let contentHtml = ''
    switch (layout) {
      case 'cover':
        contentHtml = `<div class="slide-layout slide-layout--cover"><div class="hero-copy">${intro}${metrics || bullets}${metrics ? bullets : ''}${footer}</div>${media ? `<div class="hero-media">${media}</div>` : ''}</div>`
        break
      case 'section':
        contentHtml = `<div class="slide-layout slide-layout--section"><div class="section-card">${intro}${footer}</div></div>`
        break
      case 'image-left':
      case 'image-right': {
        const copy = `<div class="media-copy">${intro}${bullets}${footer}</div>`
        contentHtml = `<div class="slide-layout slide-layout--media ${layout}">${layout === 'image-left' ? `${media}${copy}` : `${copy}${media}`}</div>`
        break
      }
      case 'metrics':
        contentHtml = `<div class="slide-layout slide-layout--metrics"><div class="content-copy">${intro}${bullets}${footer}</div>${metrics}</div>`
        break
      case 'timeline':
        contentHtml = `<div class="slide-layout slide-layout--timeline"><div class="content-copy">${intro}${bullets}</div>${timeline}${footer}</div>`
        break
      case 'quote':
        contentHtml = `<div class="slide-layout slide-layout--quote">${intro}${quote}${bullets}${footer}</div>`
        break
      case 'comparison':
      case 'columns':
        contentHtml = `<div class="slide-layout slide-layout--columns"><div class="content-copy">${intro}</div>${columns}${footer}</div>`
        break
      case 'content':
      default:
        contentHtml = `<div class="slide-layout slide-layout--content"><div class="content-copy">${intro}${bullets}${footer}</div>${media}</div>`
        break
    }

    return `
      <section class="slide slide--${layout}${index === 0 ? ' active' : ''}" data-index="${index}" data-layout="${layout}">
        <div class="slide-accent-orb"></div>
        ${contentHtml}
        ${slide.notes ? `<aside class="slide-notes">备注：${escapeHtml(slide.notes)}</aside>` : ''}
      </section>`
  }).join('')
}

function buildNotesMarkdown(deckTitle: string, slides: NotesDocumentItem[]): string {
  const sections = [`# ${deckTitle} 讲稿备注`, '']

  for (const slide of slides) {
    sections.push(`## 第 ${slide.index} 页 - ${slide.title}`)
    sections.push(slide.notes?.trim() || '（本页未提供备注）')
    sections.push('')
  }

  return sections.join('\n')
}

function buildHtml(args: {
  title: string
  subtitle?: string
  author?: string
  theme: string
  ratio: string
  slides: HtmlSlide[]
}): string {
  const tokens = getThemeTokens(args.theme)
  const isFourByThree = args.ratio === '4:3'
  const slideWidth = isFourByThree ? 1200 : 1366
  const slideHeight = isFourByThree ? 900 : 768
  const subtitleHtml = args.subtitle ? `<div class="deck-subtitle">${escapeHtml(args.subtitle)}</div>` : ''
  const authorHtml = args.author ? `<div class="deck-author">${escapeHtml(args.author)}</div>` : ''

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(args.title)}</title>
  <style>
    :root {
      --body-bg: ${tokens.bodyBg};
      --topbar-bg: ${tokens.topbarBg};
      --slide-bg: ${tokens.slideBg};
      --accent: ${tokens.accent};
      --text: ${tokens.text};
      --text-muted: ${tokens.textMuted};
      --border: ${tokens.border};
      --slide-width: ${slideWidth}px;
      --slide-height: ${slideHeight}px;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
      background: var(--body-bg);
      color: var(--text);
    }
    .topbar {
      position: sticky;
      top: 0;
      z-index: 20;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      padding: 14px 22px;
      backdrop-filter: blur(16px);
      background: var(--topbar-bg);
      border-bottom: 1px solid var(--border);
    }
    .topbar-title {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .topbar-title strong { font-size: 15px; }
    .topbar-title span, .deck-author { color: var(--text-muted); font-size: 12px; }
    .toolbar {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }
    .toolbar button {
      border: 0;
      border-radius: 999px;
      padding: 10px 14px;
      background: var(--accent);
      color: #fff;
      cursor: pointer;
      font-weight: 600;
    }
    .toolbar button.secondary {
      background: transparent;
      color: var(--text);
      border: 1px solid var(--border);
    }
    .deck {
      padding: 28px 16px 64px;
    }
    .deck-header {
      max-width: var(--slide-width);
      margin: 0 auto 16px;
      padding: 0 4px;
      color: var(--text-muted);
    }
    .deck-subtitle { margin-top: 4px; }
    .slide {
      display: none;
      width: min(var(--slide-width), calc(100vw - 32px));
      min-height: calc(min(var(--slide-width), calc(100vw - 32px)) * (var(--slide-height) / var(--slide-width)));
      margin: 0 auto;
      padding: 52px 58px;
      border-radius: 28px;
      background: var(--slide-bg);
      box-shadow: 0 20px 60px rgba(15, 23, 42, 0.16);
      border: 1px solid var(--border);
      position: relative;
      overflow: hidden;
    }
    .slide.active { display: block; }
    .slide-meta {
      margin-bottom: 22px;
    }
    .slide-kicker {
      display: inline-flex;
      align-items: center;
      padding: 6px 10px;
      border-radius: 999px;
      background: color-mix(in srgb, var(--accent) 12%, transparent);
      color: var(--accent);
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0.04em;
      text-transform: uppercase;
    }
    .slide-accent-orb {
      position: absolute;
      right: -120px;
      top: -110px;
      width: 320px;
      height: 320px;
      border-radius: 999px;
      background: radial-gradient(circle, color-mix(in srgb, var(--accent) 18%, transparent) 0%, transparent 70%);
      pointer-events: none;
    }
    .slide-meta-row {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      margin-bottom: 18px;
      position: relative;
      z-index: 1;
    }
    .slide-tags {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 8px;
    }
    .slide-tag {
      padding: 6px 10px;
      border-radius: 999px;
      border: 1px solid color-mix(in srgb, var(--accent) 16%, var(--border));
      background: color-mix(in srgb, var(--accent) 8%, transparent);
      color: var(--text-muted);
      font-size: 11px;
      font-weight: 600;
    }
    .slide-title {
      margin: 0 0 18px;
      font-size: clamp(30px, 3vw, 44px);
      line-height: 1.1;
      position: relative;
      z-index: 1;
    }
    .slide-title--hero {
      font-size: clamp(40px, 4vw, 58px);
    }
    .slide-layout {
      display: grid;
      gap: 24px;
      align-items: start;
      min-height: calc(100% - 54px);
      position: relative;
      z-index: 1;
    }
    .slide-layout--cover,
    .slide-layout--media {
      grid-template-columns: minmax(0, 1.1fr) minmax(280px, 0.9fr);
    }
    .slide-layout--section {
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: calc(100% - 54px);
    }
    .hero-copy, .media-copy, .content-copy {
      display: flex;
      flex-direction: column;
      gap: 16px;
      min-width: 0;
    }
    .section-card, .timeline-card, .column-card, .slide-quote, .metric-card {
      border-radius: 22px;
      border: 1px solid var(--border);
      background: color-mix(in srgb, var(--slide-bg) 78%, white 22%);
      box-shadow: inset 0 1px 0 rgba(255,255,255,0.22);
    }
    .section-card {
      max-width: 840px;
      padding: 28px 32px;
    }
    .slide-layout p, .column-card p {
      margin: 0 0 14px;
      font-size: clamp(17px, 1.45vw, 23px);
      line-height: 1.68;
      color: var(--text-muted);
    }
    .slide-bullets {
      margin: 4px 0 0;
      padding-left: 24px;
      display: grid;
      gap: 12px;
      font-size: clamp(18px, 1.5vw, 24px);
      line-height: 1.6;
    }
    .slide-bullets li::marker { color: var(--accent); }
    .slide-callout {
      padding: 14px 16px;
      border-radius: 18px;
      border: 1px solid color-mix(in srgb, var(--accent) 22%, var(--border));
      background: color-mix(in srgb, var(--accent) 8%, transparent);
      font-size: 16px;
      line-height: 1.6;
    }
    .slide-metrics {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
      gap: 16px;
    }
    .metric-card {
      padding: 18px;
      min-height: 150px;
    }
    .metric-label {
      color: var(--text-muted);
      font-size: 12px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }
    .metric-value {
      margin-top: 10px;
      font-size: 34px;
      font-weight: 800;
      line-height: 1.1;
    }
    .metric-detail {
      margin-top: 10px;
      color: var(--text-muted);
      font-size: 14px;
      line-height: 1.6;
    }
    .metric-delta {
      margin-top: 12px;
      color: var(--accent);
      font-size: 13px;
      font-weight: 700;
    }
    .slide-timeline {
      display: grid;
      gap: 14px;
    }
    .timeline-item {
      display: grid;
      grid-template-columns: 24px 1fr;
      gap: 14px;
      align-items: stretch;
    }
    .timeline-marker {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
    }
    .timeline-dot {
      width: 12px;
      height: 12px;
      border-radius: 50%;
      background: var(--accent);
      box-shadow: 0 0 0 6px color-mix(in srgb, var(--accent) 12%, transparent);
      margin-top: 6px;
    }
    .timeline-line {
      flex: 1;
      width: 2px;
      min-height: 48px;
      background: linear-gradient(180deg, color-mix(in srgb, var(--accent) 48%, transparent) 0%, transparent 100%);
    }
    .timeline-card {
      padding: 16px 18px;
    }
    .timeline-time {
      color: var(--accent);
      font-size: 12px;
      font-weight: 800;
      letter-spacing: 0.05em;
      text-transform: uppercase;
    }
    .timeline-title {
      margin-top: 6px;
      font-size: 20px;
      font-weight: 800;
    }
    .timeline-detail {
      margin-top: 8px;
      color: var(--text-muted);
      font-size: 15px;
      line-height: 1.65;
    }
    .slide-columns {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 16px;
      align-items: stretch;
    }
    .slide-columns.is-comparison {
      grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
      align-items: center;
    }
    .comparison-badge {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 56px;
      height: 56px;
      border-radius: 999px;
      background: linear-gradient(135deg, var(--accent) 0%, color-mix(in srgb, var(--accent) 72%, black 28%) 100%);
      color: #fff;
      font-weight: 800;
      box-shadow: 0 16px 30px color-mix(in srgb, var(--accent) 22%, transparent);
    }
    .column-card {
      padding: 18px;
      min-height: 220px;
    }
    .column-card.is-primary {
      border-color: color-mix(in srgb, var(--accent) 26%, var(--border));
      transform: translateY(-4px);
    }
    .column-card h3 {
      margin: 0 0 10px;
      font-size: 22px;
    }
    .slide-quote {
      padding: 26px 28px 22px;
      position: relative;
    }
    .quote-mark {
      font-size: 74px;
      line-height: 0.9;
      color: color-mix(in srgb, var(--accent) 32%, var(--text));
    }
    .slide-quote blockquote {
      margin: 8px 0 0;
      font-size: clamp(24px, 2.2vw, 34px);
      line-height: 1.45;
      font-weight: 700;
    }
    .quote-author {
      margin-top: 18px;
      color: var(--text-muted);
      font-size: 15px;
      font-weight: 600;
    }
    .slide-content {
      display: grid;
      grid-template-columns: 1fr;
      gap: 24px;
      align-items: start;
      min-height: calc(100% - 54px);
    }
    .slide-content.with-media {
      grid-template-columns: minmax(0, 1.25fr) minmax(280px, 0.75fr);
    }
    .slide-copy h1 {
      margin: 0 0 18px;
      font-size: clamp(30px, 3vw, 44px);
      line-height: 1.1;
    }
    .slide-copy p {
      margin: 0 0 14px;
      font-size: clamp(17px, 1.5vw, 24px);
      line-height: 1.7;
      color: var(--text-muted);
    }
    .slide-copy ul {
      margin: 18px 0 0;
      padding-left: 24px;
      display: grid;
      gap: 12px;
      font-size: clamp(18px, 1.55vw, 25px);
      line-height: 1.65;
    }
    .slide-copy li::marker { color: var(--accent); }
    .slide-copy footer {
      margin-top: 22px;
      color: var(--text-muted);
      font-size: 14px;
    }
    .slide-layout footer {
      margin-top: auto;
      padding-top: 14px;
      color: var(--text-muted);
      font-size: 14px;
      border-top: 1px dashed var(--border);
    }
    .slide-media {
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 280px;
      border-radius: 22px;
      overflow: hidden;
      background: rgba(255,255,255,0.16);
      border: 1px solid var(--border);
    }
    .slide-media img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .slide-media img.is-contain {
      object-fit: contain;
      padding: 16px;
      background: color-mix(in srgb, var(--slide-bg) 72%, white 28%);
    }
    .slide-notes {
      position: absolute;
      left: 58px;
      right: 58px;
      bottom: 26px;
      color: var(--text-muted);
      font-size: 12px;
      border-top: 1px dashed var(--border);
      padding-top: 10px;
      opacity: 0.9;
    }
    .bottom-bar {
      max-width: var(--slide-width);
      margin: 16px auto 0;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      color: var(--text-muted);
      font-size: 13px;
      padding: 0 4px;
    }
    .progress {
      flex: 1;
      height: 6px;
      border-radius: 999px;
      background: rgba(148, 163, 184, 0.22);
      overflow: hidden;
    }
    .progress-bar {
      height: 100%;
      width: 0%;
      background: var(--accent);
      transition: width 160ms ease;
    }
    @media (max-width: 960px) {
      .slide {
        padding: 36px 28px;
        border-radius: 20px;
      }
      .slide-content.with-media,
      .slide-layout--cover,
      .slide-layout--media,
      .slide-columns.is-comparison {
        grid-template-columns: 1fr;
      }
      .comparison-badge { justify-self: start; }
      .slide-notes {
        position: static;
        margin-top: 18px;
      }
    }
    @media print {
      body { background: #fff; }
      .topbar, .bottom-bar { display: none !important; }
      .deck { padding: 0; }
      .deck-header { display: none; }
      .slide {
        display: block !important;
        width: 100%;
        min-height: auto;
        height: 100vh;
        margin: 0;
        border-radius: 0;
        box-shadow: none;
        break-after: page;
        page-break-after: always;
      }
    }
    body[data-export-mode="pptx"] {
      background: transparent;
      overflow: hidden;
    }
    body[data-export-mode="pptx"] .topbar,
    body[data-export-mode="pptx"] .deck-header,
    body[data-export-mode="pptx"] .bottom-bar,
    body[data-export-mode="pptx"] .slide-notes {
      display: none !important;
    }
    body[data-export-mode="pptx"] .deck {
      padding: 0;
    }
    body[data-export-mode="pptx"] .slide {
      display: none !important;
    }
    body[data-export-mode="pptx"] .slide.active {
      display: block !important;
      width: 100vw;
      height: 100vh;
      min-height: 100vh;
      margin: 0;
      border-radius: 0;
      box-shadow: none;
      border: 0;
    }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="topbar-title">
      <strong>${escapeHtml(args.title)}</strong>
      ${subtitleHtml}
      ${authorHtml}
    </div>
    <div class="toolbar">
      <button type="button" class="secondary" id="prevBtn">上一页</button>
      <button type="button" class="secondary" id="nextBtn">下一页</button>
      <button type="button" id="fullscreenBtn">全屏演示</button>
    </div>
  </header>
  <main class="deck">
    <div class="deck-header">键盘支持：← →、PageUp / PageDown、Home / End、F 全屏</div>
    ${renderSlides(args.slides)}
    <div class="bottom-bar">
      <div id="counter">1 / ${args.slides.length}</div>
      <div class="progress"><div class="progress-bar" id="progressBar"></div></div>
    </div>
  </main>
  <script>
    (() => {
      const params = new URLSearchParams(window.location.search);
      const exportMode = params.get('export');
      if (exportMode) {
        document.body.dataset.exportMode = exportMode;
      }
    })();

    const slides = Array.from(document.querySelectorAll('.slide'));
    const counter = document.getElementById('counter');
    const progressBar = document.getElementById('progressBar');
    const prevBtn = document.getElementById('prevBtn');
    const nextBtn = document.getElementById('nextBtn');
    const fullscreenBtn = document.getElementById('fullscreenBtn');
    let currentIndex = 0;

    function render(index) {
      currentIndex = Math.max(0, Math.min(index, slides.length - 1));
      slides.forEach((slide, i) => slide.classList.toggle('active', i === currentIndex));
      if (counter) counter.textContent = (currentIndex + 1) + ' / ' + slides.length;
      if (progressBar) progressBar.style.width = (((currentIndex + 1) / slides.length) * 100).toFixed(2) + '%';
    }

    function next() { render(currentIndex + 1); }
    function prev() { render(currentIndex - 1); }

    prevBtn?.addEventListener('click', prev);
    nextBtn?.addEventListener('click', next);
    fullscreenBtn?.addEventListener('click', async () => {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    });

    document.addEventListener('keydown', (event) => {
      if (['ArrowRight', 'PageDown', ' '].includes(event.key)) {
        event.preventDefault();
        next();
      } else if (['ArrowLeft', 'PageUp'].includes(event.key)) {
        event.preventDefault();
        prev();
      } else if (event.key === 'Home') {
        event.preventDefault();
        render(0);
      } else if (event.key === 'End') {
        event.preventDefault();
        render(slides.length - 1);
      } else if (event.key.toLowerCase() === 'f') {
        fullscreenBtn?.click();
      }
    });

    render(0);
  </script>
</body>
</html>`
}

async function handler(args: Record<string, unknown>): Promise<string> {
  const outputPath = normalizeText(args.outputPath)
  const notesOutputPath = normalizeText(args.notesOutputPath)
  const pptxOutputPath = normalizeText(args.pptxOutputPath)
  const title = normalizeText(args.title)
  const subtitle = normalizeText(args.subtitle)
  const author = normalizeText(args.author)
  const theme = normalizeText(args.theme) || 'business'
  const ratio = normalizeText(args.ratio) || '16:9'

  if (!outputPath) throw new Error('outputPath is required')
  if (!title) throw new Error('title is required')

  const slides = resolveSlides(args)
  if (slides.length === 0) {
    throw new Error('slides 或 outline 至少要提供一个，且内容不能为空')
  }

  if (slides.length > 50) {
    throw new Error('一次最多生成 50 页幻灯片，请拆分后重试')
  }

  const resolved = resolveManagedOutputPath({
    type: 'documents',
    source: 'ppt-generate-html',
    requestedPath: ensureHtmlExtension(outputPath),
    defaultFileName: path.basename(ensureHtmlExtension(outputPath))
  })
  fs.mkdirSync(path.dirname(resolved), { recursive: true })

  const html = buildHtml({
    title,
    subtitle: subtitle || undefined,
    author: author || undefined,
    theme,
    ratio,
    slides
  })

  fs.writeFileSync(resolved, html, 'utf-8')

  let notesMessage = ''
  if (notesOutputPath) {
    const normalizedNotesOutput = notesOutputPath.toLowerCase().endsWith('.md') ? notesOutputPath : `${notesOutputPath}.md`
    const notesResolved = resolveManagedOutputPath({
      type: 'documents',
      source: 'ppt-notes',
      requestedPath: normalizedNotesOutput,
      defaultFileName: path.basename(normalizedNotesOutput)
    })
    fs.mkdirSync(path.dirname(notesResolved), { recursive: true })
    const notesMarkdown = buildNotesMarkdown(
      title,
      slides.map((slide, index) => ({
        index: index + 1,
        title: slide.title,
        notes: slide.notes
      }))
    )
    fs.writeFileSync(notesResolved, notesMarkdown, 'utf-8')
    notesMessage = `\n讲稿备注: ${notesResolved}`
  }

  let pptxMessage = ''
  if (pptxOutputPath) {
    const normalizedPptxOutput = pptxOutputPath.toLowerCase().endsWith('.pptx') ? pptxOutputPath : `${pptxOutputPath}.pptx`
    const resolvedPptxOutput = resolveManagedOutputPath({
      type: 'exports',
      source: 'pptx-export',
      requestedPath: normalizedPptxOutput,
      defaultFileName: path.basename(normalizedPptxOutput)
    })
    const pptxResult = await exportHtmlDeckToPptx({
      htmlPath: resolved,
      pptxPath: resolvedPptxOutput,
      slideCount: slides.length,
      ratio: ratio === '4:3' ? '4:3' : '16:9',
      title,
      author: author || 'GoRabbit'
    })
    pptxMessage = `\nPPTX 文件: ${pptxResult.pptxPath}`
  }

  logger.info(TAG, `Generated HTML presentation: ${resolved} (${slides.length} slides)`)

  return [
    `HTML 演示稿已生成成功。`,
    `文件路径: ${resolved}`,
    `页数: ${slides.length}`,
    `主题: ${theme}`,
    `比例: ${ratio}`,
    `可直接用浏览器打开后全屏演示，或打印为 PDF。${notesMessage}${pptxMessage}`
  ].join('\n')
}

export function registerPptGenerateHtmlTool(): void {
  registerTool(def, handler)
  logger.info(TAG, 'ppt_generate_html tool registered')
}
