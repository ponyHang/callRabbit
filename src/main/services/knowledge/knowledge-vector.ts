const DEFAULT_VECTOR_DIMENSIONS = 128

const CATEGORY_KEYWORDS: Record<string, string[]> = {
  code: ['code', 'function', 'class', 'bug', 'debug', 'api', 'typescript', 'javascript', 'python', 'sql', '算法', '代码', '函数', '接口', '编译', '调试'],
  product: ['product', 'feature', 'ux', 'ui', 'roadmap', '需求', '功能', '产品', '体验', '交互'],
  operations: ['deploy', 'server', 'docker', 'k8s', 'ci', 'cd', 'ops', '运维', '部署', '监控', '告警'],
  business: ['market', 'sales', 'customer', 'revenue', 'kpi', '商业', '客户', '销售', '增长', '指标'],
  documentation: ['readme', 'doc', 'guide', 'manual', '文档', '说明', '教程', '手册']
}

const WORD_TOKEN_REGEX = /[A-Za-z0-9_]{2,}|[\u4e00-\u9fa5]/g

function hashToken(token: string): number {
  let hash = 2166136261
  for (let i = 0; i < token.length; i++) {
    hash ^= token.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

function normalizeVector(vec: number[]): number[] {
  let sumSquares = 0
  for (const value of vec) {
    sumSquares += value * value
  }
  if (sumSquares <= 0) return vec
  const norm = Math.sqrt(sumSquares)
  return vec.map(v => v / norm)
}

export function vectorizeText(text: string, dimensions = DEFAULT_VECTOR_DIMENSIONS): number[] {
  const vec = Array.from({ length: dimensions }, () => 0)
  const tokens = text.toLowerCase().match(WORD_TOKEN_REGEX) ?? []

  for (const token of tokens) {
    const hash = hashToken(token)
    const index = hash % dimensions
    const sign = (hash & 1) === 0 ? 1 : -1
    vec[index] += sign
  }

  return normalizeVector(vec)
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const size = Math.min(a.length, b.length)
  if (size === 0) return 0
  let dot = 0
  for (let i = 0; i < size; i++) {
    dot += a[i] * b[i]
  }
  return dot
}

export function classifyKnowledgeText(text: string): string {
  const lower = text.toLowerCase()
  let bestCategory = 'general'
  let bestScore = 0

  for (const [category, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
    let score = 0
    for (const keyword of keywords) {
      if (lower.includes(keyword)) score += 1
    }
    if (score > bestScore) {
      bestScore = score
      bestCategory = category
    }
  }

  return bestCategory
}

export function splitKnowledgeText(
  text: string,
  options?: { chunkSize?: number; overlap?: number }
): string[] {
  const chunkSize = Math.max(200, options?.chunkSize ?? 900)
  const overlap = Math.max(0, Math.min(chunkSize / 2, options?.overlap ?? 140))
  const cleaned = text.replace(/\r\n/g, '\n').trim()
  if (!cleaned) return []
  if (cleaned.length <= chunkSize) return [cleaned]

  const chunks: string[] = []
  let start = 0
  while (start < cleaned.length) {
    let end = Math.min(cleaned.length, start + chunkSize)
    if (end < cleaned.length) {
      const breakAt = cleaned.lastIndexOf('\n', end)
      if (breakAt > start + chunkSize * 0.5) {
        end = breakAt
      }
    }

    const chunk = cleaned.slice(start, end).trim()
    if (chunk) chunks.push(chunk)
    if (end >= cleaned.length) break
    start = Math.max(end - overlap, start + 1)
  }
  return chunks
}
