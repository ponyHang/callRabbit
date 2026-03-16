import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Marked, Renderer } from 'marked'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const rootDir = path.resolve(__dirname, '..')

const markdownPath = path.join(rootDir, 'GoRabbit使用文档.md')
const htmlPath = path.join(rootDir, 'GoRabbit使用文档.html')

const markdown = fs.readFileSync(markdownPath, 'utf8')
const lines = markdown.split(/\r?\n/)
const title = lines.find(line => line.startsWith('# '))?.replace(/^#\s+/, '').trim() || 'GoRabbit 使用文档'
const metaLines = extractLeadMeta(lines)
const articleMarkdown = stripLeadingTocSection(stripLeadDocument(lines)).join('\n')

const headingIds = new Map()
const headings = []

const renderer = new Renderer()
renderer.heading = function heading(token) {
  const text = extractTokenText(token.tokens)
  const id = slugify(text, headingIds)

  headings.push({
    id,
    text,
    depth: token.depth
  })

  return `<h${token.depth} id="${escapeHtml(id)}" data-heading-depth="${token.depth}">${this.parser.parseInline(token.tokens)}</h${token.depth}>\n`
}

renderer.link = function link(token) {
  const href = token.href || ''
  const text = this.parser.parseInline(token.tokens)
  const titleAttr = token.title ? ` title="${escapeHtml(token.title)}"` : ''
  const external = /^(https?:)?\/\//i.test(href)
  const targetAttrs = external ? ' target="_blank" rel="noreferrer"' : ''
  return `<a href="${escapeHtml(href)}"${titleAttr}${targetAttrs}>${text}</a>`
}

const marked = new Marked({
  gfm: true,
  breaks: false,
  renderer
})

const articleHtml = marked.parse(articleMarkdown)
const tocHtml = buildToc(headings)
const html = buildDocument({ title, metaLines, tocHtml, articleHtml })

fs.writeFileSync(htmlPath, html, 'utf8')
console.log(`[sync-usage-doc] generated ${path.relative(rootDir, htmlPath)}`)

function extractLeadMeta(sourceLines) {
  const result = []
  let titleSeen = false

  for (const line of sourceLines) {
    if (!titleSeen) {
      if (line.startsWith('# ')) titleSeen = true
      continue
    }

    if (!line.trim()) {
      if (result.length > 0) break
      continue
    }

    if (line.startsWith('> ')) {
      result.push(line.slice(2).trim())
      continue
    }

    break
  }

  return result
}

function stripLeadDocument(sourceLines) {
  const result = [...sourceLines]

  while (result.length && !result[0].startsWith('# ')) {
    result.shift()
  }

  if (result[0]?.startsWith('# ')) {
    result.shift()
  }

  while (result.length && (!result[0].trim() || result[0].startsWith('> '))) {
    result.shift()
  }

  if (result[0]?.trim() === '---') {
    result.shift()
  }

  while (result.length && !result[0].trim()) {
    result.shift()
  }

  return result
}

function stripLeadingTocSection(sourceLines) {
  const result = [...sourceLines]
  let index = 0

  while (index < result.length && !result[index].trim()) {
    index += 1
  }

  if (!/^##\s+目录\s*$/.test(result[index] || '')) {
    return result
  }

  index += 1
  while (index < result.length) {
    if (/^##\s+/.test(result[index] || '')) {
      return result.slice(index)
    }
    index += 1
  }

  return []
}

function extractTokenText(tokens = []) {
  return tokens
    .map(token => {
      if (!token || typeof token !== 'object') return ''
      if (typeof token.text === 'string') return token.text
      if (Array.isArray(token.tokens)) return extractTokenText(token.tokens)
      return ''
    })
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
}

function slugify(text, registry) {
  const base = (text || 'section')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[!"#$%&'()*+,./:;<=>?@[\\\]^_`{|}~，。！？：；、“”‘’（）【】《》·]/g, '')
    .trim()
    .replace(/\s+/g, '-') || 'section'

  const count = (registry.get(base) || 0) + 1
  registry.set(base, count)
  return count === 1 ? base : `${base}-${count}`
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function buildToc(items) {
  const visibleItems = items.filter(item => item.depth >= 2 && item.depth <= 3)
  if (visibleItems.length === 0) {
    return '<div class="toc-empty">未生成目录。</div>'
  }

  return visibleItems
    .map(item => `<a class="toc-link depth-${item.depth}" href="#${escapeHtml(item.id)}" data-target="${escapeHtml(item.id)}">${escapeHtml(item.text)}</a>`)
    .join('\n')
}

function buildMeta(metaLines) {
  if (!metaLines.length) return ''
  return `<div class="hero-meta">${metaLines.map(line => `<span class="meta-pill">${escapeHtml(line)}</span>`).join('')}</div>`
}

function buildDocument({ title, metaLines, tocHtml, articleHtml }) {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  <style>
    :root {
      --bg: #fcfcfd;
      --bg-elevated: rgba(255, 255, 255, 0.82);
      --surface: #ffffff;
      --surface-soft: #f7f7f8;
      --surface-muted: #f3f4f6;
      --text: #0f172a;
      --text-soft: #475569;
      --text-faint: #94a3b8;
      --primary: #5e6ad2;
      --primary-soft: rgba(94, 106, 210, 0.10);
      --primary-border: rgba(94, 106, 210, 0.24);
      --border: rgba(15, 23, 42, 0.08);
      --border-strong: rgba(15, 23, 42, 0.12);
      --code-bg: #0f172a;
      --code-text: #e2e8f0;
      --quote-bg: rgba(94, 106, 210, 0.06);
      --quote-border: rgba(94, 106, 210, 0.28);
      --sidebar-w: 250px;
      --header-h: 64px;
      --radius: 20px;
      --shadow-soft: 0 20px 48px rgba(15, 23, 42, 0.06);
      --content-w: 1180px;
    }

    html[data-theme="dark"] {
      --bg: #08090b;
      --bg-elevated: rgba(8, 9, 11, 0.78);
      --surface: #111318;
      --surface-soft: #151821;
      --surface-muted: #1a1f29;
      --text: #f8fafc;
      --text-soft: #cbd5e1;
      --text-faint: #7c8799;
      --primary: #8b96ff;
      --primary-soft: rgba(139, 150, 255, 0.14);
      --primary-border: rgba(139, 150, 255, 0.28);
      --border: rgba(255, 255, 255, 0.08);
      --border-strong: rgba(255, 255, 255, 0.12);
      --shadow-soft: 0 24px 54px rgba(0, 0, 0, 0.34);
      --code-bg: #06080d;
      --code-text: #e2e8f0;
      --quote-bg: rgba(139, 150, 255, 0.08);
      --quote-border: rgba(139, 150, 255, 0.34);
    }

    * { box-sizing: border-box; }
    html { scroll-behavior: smooth; scroll-padding-top: 86px; }
    body {
      margin: 0;
      color: var(--text);
      background: radial-gradient(circle at top left, rgba(94, 106, 210, 0.08), transparent 28%), var(--bg);
      font: 15px/1.82 -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
      transition: background-color .22s ease, color .22s ease;
    }

    ::selection {
      background: rgba(94, 106, 210, 0.18);
    }

    a { color: var(--primary); text-decoration: none; }
    a:hover { text-decoration: underline; }
    code, pre, kbd { font-family: "JetBrains Mono", "Cascadia Code", Consolas, monospace; }

    .progress-bar {
      position: fixed;
      top: 0;
      left: 0;
      width: 100%;
      height: 2px;
      z-index: 120;
      background: transparent;
      pointer-events: none;
    }

    .progress-bar > span {
      display: block;
      width: 0;
      height: 100%;
      background: linear-gradient(90deg, var(--primary) 0%, #9ea7ff 100%);
      transition: width .12s linear;
    }

    .header {
      position: sticky;
      top: 0;
      z-index: 100;
      height: var(--header-h);
      background: var(--bg-elevated);
      border-bottom: 1px solid var(--border);
      backdrop-filter: blur(14px);
    }

    .header-inner {
      height: 100%;
      max-width: calc(var(--content-w) + 64px);
      margin: 0 auto;
      padding: 0 20px;
      display: flex;
      align-items: center;
      gap: 16px;
    }

    .brand {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }

    .brand-badge {
      width: 28px;
      height: 28px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border-radius: 8px;
      background: var(--text);
      color: var(--surface);
      font-size: 0.72rem;
      font-weight: 800;
      letter-spacing: .02em;
    }

    .brand-copy { min-width: 0; }
    .brand-title {
      margin: 0;
      font-size: 0.98rem;
      line-height: 1.15;
      font-weight: 800;
      color: var(--text);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .brand-subtitle {
      margin-top: 2px;
      color: var(--text-faint);
      font-size: 0.78rem;
    }

    .header-spacer { flex: 1; }

    .doc-actions {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .search-wrap {
      position: relative;
      display: flex;
      align-items: center;
      width: min(330px, 42vw);
      height: 40px;
      border: 1px solid var(--border);
      border-radius: 12px;
      background: var(--surface);
      transition: border-color .18s ease, box-shadow .18s ease, background-color .18s ease;
    }

    .search-wrap:focus-within {
      border-color: var(--primary-border);
      box-shadow: 0 0 0 4px var(--primary-soft);
    }

    .search-icon {
      padding-left: 12px;
      color: var(--text-faint);
      font-size: .94rem;
      user-select: none;
    }

    .search-input {
      flex: 1;
      min-width: 0;
      height: 100%;
      border: 0;
      outline: 0;
      background: transparent;
      color: var(--text);
      padding: 0 10px;
      font-size: .94rem;
    }

    .search-input::placeholder {
      color: var(--text-faint);
    }

    .search-shortcut {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding-right: 8px;
      color: var(--text-faint);
      white-space: nowrap;
    }

    .search-shortcut kbd,
    .icon-btn {
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--text-soft);
      border-radius: 10px;
      box-shadow: inset 0 -1px 0 rgba(255,255,255,0.04);
    }

    .search-shortcut kbd {
      padding: 2px 6px;
      font-size: .74rem;
      line-height: 1.2;
    }

    .icon-btn {
      width: 40px;
      height: 40px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: border-color .18s ease, background-color .18s ease, color .18s ease, transform .18s ease;
    }

    .icon-btn:hover,
    .back-to-top:hover {
      border-color: var(--primary-border);
      color: var(--primary);
      background: var(--surface-soft);
      transform: translateY(-1px);
    }

    .layout {
      max-width: calc(var(--content-w) + 64px);
      margin: 0 auto;
      display: grid;
      grid-template-columns: var(--sidebar-w) minmax(0, 1fr);
      gap: 42px;
      padding: 28px 20px 72px;
    }

    .sidebar {
      position: sticky;
      top: calc(var(--header-h) + 22px);
      align-self: start;
      max-height: calc(100vh - var(--header-h) - 44px);
      overflow: auto;
      padding: 6px 0;
      scrollbar-width: thin;
      scrollbar-color: var(--border-strong) transparent;
    }

    .sidebar-title {
      margin: 0 0 14px;
      font-size: .78rem;
      font-weight: 800;
      letter-spacing: .08em;
      text-transform: uppercase;
      color: var(--text-faint);
    }

    .toc-links {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .toc-link {
      display: block;
      padding: 7px 10px;
      color: var(--text-soft);
      border-radius: 10px;
      transition: background-color .18s ease, color .18s ease;
      text-decoration: none;
    }

    .toc-link.depth-3 {
      padding-left: 20px;
      font-size: 0.92em;
    }

    .toc-link:hover,
    .toc-link.active {
      color: var(--primary);
      background: var(--primary-soft);
      text-decoration: none;
    }

    .content {
      min-width: 0;
    }

    .hero {
      padding: 6px 0 24px;
    }

    .hero-kicker {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 6px 10px;
      border-radius: 999px;
      background: var(--surface-soft);
      border: 1px solid var(--border);
      color: var(--text-soft);
      font-size: 0.8rem;
      font-weight: 700;
      margin-bottom: 14px;
    }

    .hero-title {
      margin: 0;
      font-size: clamp(2.2rem, 4vw, 3.25rem);
      line-height: 1.05;
      font-weight: 900;
      letter-spacing: -0.04em;
      color: var(--text);
    }

    .hero-desc {
      margin: 14px 0 0;
      font-size: 1.03rem;
      color: var(--text-soft);
      max-width: 780px;
    }

    .hero-meta {
      margin-top: 18px;
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }

    .meta-pill {
      display: inline-flex;
      align-items: center;
      padding: 6px 10px;
      border-radius: 999px;
      background: var(--surface-soft);
      border: 1px solid var(--border);
      color: var(--text-soft);
      font-size: 0.86rem;
    }

    .article-shell {
      padding: 30px 34px 46px;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--surface);
      box-shadow: var(--shadow-soft);
      transition: background-color .22s ease, border-color .22s ease;
    }

    .article {
      color: var(--text);
    }

    .article > :first-child { margin-top: 0 !important; }
    .article > :last-child { margin-bottom: 0 !important; }
    .article h1,
    .article h2,
    .article h3,
    .article h4 {
      scroll-margin-top: 84px;
      line-height: 1.28;
      color: var(--text);
    }

    .article h1 {
      font-size: 2.05rem;
      margin: 0 0 20px;
    }

    .article h2 {
      margin: 40px 0 16px;
      padding-top: 8px;
      font-size: 1.44rem;
      font-weight: 850;
      border-top: 1px solid var(--border);
    }

    .article h2:first-of-type {
      margin-top: 0;
      padding-top: 0;
      border-top: 0;
    }

    .article h3 {
      margin: 28px 0 10px;
      font-size: 1.11rem;
      font-weight: 800;
    }

    .article h4 {
      margin: 18px 0 8px;
      font-size: 1rem;
      font-weight: 800;
    }

    .article p,
    .article ul,
    .article ol,
    .article table,
    .article blockquote,
    .article pre {
      margin: 14px 0;
    }

    .article p {
      color: var(--text-soft);
    }

    .article ul,
    .article ol {
      padding-left: 1.5em;
    }

    .article li + li {
      margin-top: 7px;
    }

    .article hr {
      border: 0;
      border-top: 1px dashed var(--border-strong);
      margin: 28px 0;
    }

    .article blockquote {
      padding: 14px 18px;
      background: var(--quote-bg);
      border-left: 4px solid var(--quote-border);
      border-radius: 0 12px 12px 0;
      color: var(--text-soft);
    }

    .article blockquote p {
      color: var(--text-soft);
    }

    .article code {
      padding: 0.14em 0.42em;
      border-radius: 8px;
      background: var(--surface-muted);
      color: var(--text);
      font-size: 0.92em;
    }

    .article pre {
      padding: 16px 18px;
      overflow: auto;
      border-radius: 14px;
      background: var(--code-bg);
      color: var(--code-text);
      box-shadow: inset 0 0 0 1px rgba(255,255,255,0.04);
    }

    .article pre code {
      padding: 0;
      background: transparent;
      color: inherit;
    }

    .article table {
      width: 100%;
      border-collapse: collapse;
      overflow: hidden;
      border-radius: 14px;
      border: 1px solid var(--border);
      background: var(--surface);
    }

    .article th,
    .article td {
      padding: 11px 14px;
      text-align: left;
      vertical-align: top;
      border-bottom: 1px solid var(--border);
    }

    .article tr:last-child td { border-bottom: 0; }
    .article th {
      background: var(--surface-soft);
      color: var(--text);
      font-weight: 800;
    }

    .article tbody tr:nth-child(even) td {
      background: rgba(127, 127, 127, 0.02);
    }

    .article strong { color: var(--text); }

    .back-to-top {
      position: fixed;
      right: 24px;
      bottom: 24px;
      z-index: 90;
      width: 48px;
      height: 48px;
      border-radius: 999px;
      border: 1px solid var(--border-strong);
      background: var(--bg-elevated);
      color: var(--text-soft);
      font-weight: 700;
      cursor: pointer;
      opacity: 0;
      pointer-events: none;
      transform: translateY(10px);
      backdrop-filter: blur(14px);
      transition: opacity .18s ease, transform .18s ease, border-color .18s ease, color .18s ease, background-color .18s ease;
    }

    .back-to-top.visible {
      opacity: 1;
      pointer-events: auto;
      transform: translateY(0);
    }

    @media (max-width: 1080px) {
      .layout {
        grid-template-columns: 1fr;
        gap: 20px;
      }

      .sidebar {
        position: static;
        max-height: none;
        order: 2;
        border-top: 1px solid var(--border);
        padding-top: 18px;
      }
    }

    @media (max-width: 720px) {
      .header {
        height: auto;
      }

      .header-inner {
        padding: 14px 16px;
        flex-wrap: wrap;
      }

      .doc-actions,
      .search-wrap {
        width: 100%;
      }

      .search-shortcut {
        display: none;
      }

      .layout {
        padding: 20px 16px 40px;
      }

      .hero-title {
        letter-spacing: -0.02em;
      }

      .article-shell {
        padding-left: 18px;
        padding-right: 18px;
      }

      .article table {
        display: block;
        overflow-x: auto;
      }

      .back-to-top {
        right: 16px;
        bottom: 16px;
      }
    }
  </style>
</head>
<body>
  <div class="progress-bar" aria-hidden="true"><span id="docProgress"></span></div>
  <header class="header">
    <div class="header-inner">
      <div class="brand">
        <div class="brand-badge">GR</div>
        <div class="brand-copy">
          <div class="brand-title">${escapeHtml(title)}</div>
          <div class="brand-subtitle">Linear 风格使用说明页</div>
        </div>
      </div>
      <div class="header-spacer"></div>
      <div class="doc-actions">
        <label class="search-wrap">
          <span class="search-icon">⌕</span>
          <input id="tocSearch" class="search-input" type="search" placeholder="搜索章节" aria-label="搜索章节" />
          <span id="searchShortcut" class="search-shortcut"><kbd>⌘</kbd><kbd>K</kbd></span>
        </label>
        <button id="themeToggle" class="icon-btn" type="button" aria-label="切换深色模式" title="切换深色模式">◐</button>
      </div>
    </div>
  </header>

  <main class="layout">
    <aside class="sidebar">
      <h2 class="sidebar-title">章节导航</h2>
      <nav id="tocLinks" class="toc-links">${tocHtml}</nav>
    </aside>

    <section class="content">
      <div class="hero">
        <div class="hero-kicker">Product Docs</div>
        <h1 class="hero-title">${escapeHtml(title)}</h1>
        <p class="hero-desc">覆盖当前仓库已落地的 Chat、多模型接入、角色、技能、Agent、工作流、知识库、集成、MCP、安全与设置能力。</p>
        ${buildMeta(metaLines)}
      </div>

      <div class="article-shell">
        <article class="article">${articleHtml}</article>
      </div>
    </section>
  </main>

  <button id="backToTop" class="back-to-top" type="button" aria-label="回到顶部" title="回到顶部">Top</button>

  <script>
    const root = document.documentElement;
    const tocLinks = Array.from(document.querySelectorAll('.toc-link'));
    const searchInput = document.getElementById('tocSearch');
    const searchShortcut = document.getElementById('searchShortcut');
    const headings = Array.from(document.querySelectorAll('[data-heading-depth]'));
    const progressBar = document.getElementById('docProgress');
    const themeToggle = document.getElementById('themeToggle');
    const backToTop = document.getElementById('backToTop');
    const themeStorageKey = 'gorabbit-doc-theme';

    function applyTheme(theme) {
      root.setAttribute('data-theme', theme);
      if (themeToggle) {
        themeToggle.textContent = theme === 'dark' ? '☀' : '◐';
        themeToggle.setAttribute('aria-label', theme === 'dark' ? '切换浅色模式' : '切换深色模式');
        themeToggle.setAttribute('title', theme === 'dark' ? '切换浅色模式' : '切换深色模式');
      }
    }

    function resolveInitialTheme() {
      const stored = localStorage.getItem(themeStorageKey);
      if (stored === 'light' || stored === 'dark') return stored;
      return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }

    function focusSearch() {
      if (!searchInput) return;
      searchInput.focus();
      searchInput.select();
    }

    function updateShortcutHint() {
      const isMac = /Mac|iPhone|iPad|iPod/i.test(navigator.platform);
      if (searchShortcut) {
        searchShortcut.innerHTML = isMac ? '<kbd>⌘</kbd><kbd>K</kbd>' : '<kbd>Ctrl</kbd><kbd>K</kbd>';
      }
      if (searchInput) {
        searchInput.placeholder = isMac ? '搜索章节 · ⌘K' : '搜索章节 · Ctrl+K';
      }
    }

    function updateActiveLink() {
      let currentId = '';
      const offset = 118;
      for (const heading of headings) {
        if (heading.getBoundingClientRect().top <= offset) {
          currentId = heading.id;
        }
      }

      tocLinks.forEach(link => {
        const active = link.dataset.target === currentId;
        link.classList.toggle('active', active);
      });
    }

    function updateProgress() {
      if (!progressBar) return;
      const scrollTop = window.scrollY || document.documentElement.scrollTop;
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      const percent = maxScroll <= 0 ? 0 : Math.min(100, Math.max(0, (scrollTop / maxScroll) * 100));
      progressBar.style.width = percent.toFixed(2) + '%';
      backToTop?.classList.toggle('visible', scrollTop > 360);
    }

    function filterToc() {
      const query = (searchInput?.value || '').trim().toLowerCase();
      let firstVisible = null;

      tocLinks.forEach(link => {
        const matched = !query || link.textContent.toLowerCase().includes(query);
        link.style.display = matched ? '' : 'none';
        if (!firstVisible && matched) {
          firstVisible = link;
        }
      });

      return firstVisible;
    }

    searchInput?.addEventListener('input', filterToc);
    searchInput?.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        searchInput.value = '';
        filterToc();
        searchInput.blur();
        return;
      }

      if (event.key !== 'Enter') return;
      const firstVisible = filterToc();
      if (!firstVisible) return;
      event.preventDefault();
      const target = document.getElementById(firstVisible.dataset.target || '');
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });

    document.addEventListener('keydown', (event) => {
      const target = event.target;
      const tagName = target && target.tagName ? target.tagName.toUpperCase() : '';
      const isTyping = Boolean(target && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(tagName)));

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        focusSearch();
        return;
      }

      if (!isTyping && !event.metaKey && !event.ctrlKey && !event.altKey && event.key === '/') {
        event.preventDefault();
        focusSearch();
      }
    });

    themeToggle?.addEventListener('click', () => {
      const nextTheme = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      localStorage.setItem(themeStorageKey, nextTheme);
      applyTheme(nextTheme);
    });

    backToTop?.addEventListener('click', () => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    applyTheme(resolveInitialTheme());
    updateShortcutHint();

    window.addEventListener('scroll', () => {
      updateActiveLink();
      updateProgress();
    }, { passive: true });
    window.addEventListener('load', () => {
      filterToc();
      updateActiveLink();
      updateProgress();
    });
  </script>
</body>
</html>`
}
