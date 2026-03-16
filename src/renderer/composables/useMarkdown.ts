/**
 * Markdown rendering composable using marked + highlight.js
 */
import { Marked } from 'marked'
import hljs from 'highlight.js'

// Global copy handler for code blocks
;(window as any).__copyCode = function (btn: HTMLButtonElement) {
  const codeBlock = btn.closest('.code-block')
  if (!codeBlock) return
  const code = codeBlock.querySelector('code')
  if (!code) return
  navigator.clipboard.writeText(code.textContent || '').then(() => {
    const original = btn.textContent
    btn.textContent = '已复制'
    btn.classList.add('copied')
    setTimeout(() => {
      btn.textContent = original
      btn.classList.remove('copied')
    }, 2000)
  })
}

const marked = new Marked({
  gfm: true,
  breaks: true
})

const renderer = {
  code({ text, lang }: { text: string; lang?: string | undefined }) {
    const language = lang && hljs.getLanguage(lang) ? lang : 'plaintext'
    const displayLang = lang || 'code'
    let highlighted: string
    try {
      highlighted = hljs.highlight(text, { language }).value
    } catch {
      highlighted = hljs.highlightAuto(text).value
    }
    return `<div class="code-block">
      <div class="code-header">
        <span class="code-lang">${displayLang}</span>
        <button class="btn-copy-code" onclick="window.__copyCode(this)">复制</button>
      </div>
      <pre><code class="hljs language-${language}">${highlighted}</code></pre>
    </div>`
  }
}

marked.use({ renderer })

export function renderMarkdown(content: string): string {
  if (!content) return ''
  try {
    return marked.parse(content) as string
  } catch {
    // Fallback: basic HTML escape
    return content
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\n/g, '<br>')
  }
}
