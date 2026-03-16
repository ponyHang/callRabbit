import { isUtf8 } from 'node:buffer'

const UTF8_BOM = [0xef, 0xbb, 0xbf]
const UTF16LE_BOM = [0xff, 0xfe]
const UTF16BE_BOM = [0xfe, 0xff]
const CONTROL_CHAR_REGEX = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g
const REPLACEMENT_CHAR_REGEX = /\uFFFD/g
const SUSPECT_MOJIBAKE_REGEX = /(锟斤拷|Ã.|â€¦|â€”|â€œ|â€|鈥|鍥|鏂|锛)/g

export interface DecodedTextResult {
  text: string
  encoding: string
}

interface DecodeCandidate {
  encoding: string
  text: string
  score: number
}

function normalizeEncodingLabel(encoding?: string | null): string | null {
  const normalized = String(encoding || '').trim().toLowerCase()
  if (!normalized || normalized === 'auto') return null

  switch (normalized) {
    case 'utf8':
    case 'utf-8':
      return 'utf-8'
    case 'utf16':
    case 'utf-16':
    case 'utf16le':
    case 'utf-16le':
      return 'utf-16le'
    case 'utf16be':
    case 'utf-16be':
      return 'utf-16be'
    case 'gbk':
    case 'gb2312':
    case 'gb18030':
    case 'cp936':
      return 'gb18030'
    case 'latin1':
    case 'iso-8859-1':
    case 'windows-1252':
      return 'windows-1252'
    default:
      return normalized
  }
}

function hasBom(buffer: Buffer, bom: number[]): boolean {
  if (buffer.length < bom.length) return false
  return bom.every((value, index) => buffer[index] === value)
}

function countMatches(text: string, regex: RegExp): number {
  const matches = text.match(regex)
  return matches ? matches.length : 0
}

function countNullsAtParity(buffer: Buffer, parity: 0 | 1): number {
  let count = 0
  for (let i = parity; i < buffer.length; i += 2) {
    if (buffer[i] === 0) count += 1
  }
  return count
}

function guessUtf16Encoding(buffer: Buffer): string | null {
  if (buffer.length < 4 || buffer.length % 2 !== 0) return null

  const evenNulls = countNullsAtParity(buffer, 0)
  const oddNulls = countNullsAtParity(buffer, 1)
  const totalPairs = Math.max(1, Math.floor(buffer.length / 2))
  const evenRatio = evenNulls / totalPairs
  const oddRatio = oddNulls / totalPairs

  if (oddRatio >= 0.3 && oddRatio > evenRatio * 1.5) return 'utf-16le'
  if (evenRatio >= 0.3 && evenRatio > oddRatio * 1.5) return 'utf-16be'
  return null
}

function decodeWithEncoding(buffer: Buffer, encoding: string, fatal: boolean): string | null {
  try {
    return new TextDecoder(encoding, { fatal }).decode(buffer)
  } catch {
    return null
  }
}

function scoreDecodedText(text: string): number {
  if (!text) return -100

  const replacementChars = countMatches(text, REPLACEMENT_CHAR_REGEX)
  const controlChars = countMatches(text, CONTROL_CHAR_REGEX)
  const mojibakeHints = countMatches(text, SUSPECT_MOJIBAKE_REGEX)
  const nullChars = countMatches(text, /\u0000/g)
  const printableChars = countMatches(text, /[\p{L}\p{N}\p{P}\p{S}\s]/gu)
  const cjkChars = countMatches(text, /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu)
  const length = Math.max(text.length, 1)

  let score = (printableChars / length) * 100
  score += Math.min(cjkChars, 120) * 0.15
  score -= replacementChars * 24
  score -= controlChars * 18
  score -= nullChars * 36
  score -= mojibakeHints * 10

  if (/^\s*$/.test(text)) score -= 60
  if (/\?{6,}/.test(text)) score -= 4

  return score
}

function buildEncodingCandidates(buffer: Buffer, preferredEncoding?: string | null): string[] {
  const candidates: string[] = []
  const push = (encoding?: string | null) => {
    const normalized = normalizeEncodingLabel(encoding)
    if (!normalized || candidates.includes(normalized)) return
    candidates.push(normalized)
  }

  push(preferredEncoding)

  if (hasBom(buffer, UTF8_BOM)) push('utf-8')
  if (hasBom(buffer, UTF16LE_BOM)) push('utf-16le')
  if (hasBom(buffer, UTF16BE_BOM)) push('utf-16be')

  const guessedUtf16 = guessUtf16Encoding(buffer)
  push(guessedUtf16)

  if (isUtf8(buffer)) push('utf-8')

  push('gb18030')
  push('utf-8')
  push('utf-16le')
  push('utf-16be')
  push('windows-1252')

  return candidates
}

export function decodeTextBuffer(
  buffer: Buffer,
  options?: { preferredEncoding?: string | null; forceEncoding?: boolean }
): DecodedTextResult {
  const preferredEncoding = normalizeEncodingLabel(options?.preferredEncoding)

  if (preferredEncoding && options?.forceEncoding) {
    const forced = decodeWithEncoding(buffer, preferredEncoding, false)
    if (forced === null) {
      throw new Error(`Unsupported text encoding: ${preferredEncoding}`)
    }
    return {
      text: forced.replace(/^\uFEFF/, ''),
      encoding: preferredEncoding
    }
  }

  const candidates = buildEncodingCandidates(buffer, preferredEncoding)
  const scored: DecodeCandidate[] = []

  for (const encoding of candidates) {
    const text = decodeWithEncoding(buffer, encoding, encoding !== 'windows-1252')
    if (text === null) continue
    scored.push({
      encoding,
      text,
      score: scoreDecodedText(text)
    })
  }

  if (scored.length === 0) {
    const fallback = buffer.toString('utf-8')
    return { text: fallback.replace(/^\uFEFF/, ''), encoding: 'utf-8' }
  }

  scored.sort((a, b) => b.score - a.score)
  const best = scored[0]
  return {
    text: best.text.replace(/^\uFEFF/, ''),
    encoding: best.encoding
  }
}

