import fs from 'fs'
import path from 'path'
import { ConversationRepo, ModelProviderRepo } from '../../database/repositories'
import type { AIProvider, UploadedFile } from '../../../shared/types'
import { logger } from '../../../shared/utils/logger'
import { looksLikeImageModel } from '../../../shared/utils/model-capability'
import { getConfig } from '../config/store'
import { buildStoredUploadedFileMeta } from '../chat/chat-upload.service'
import { resolveManagedOutputPath } from '../storage/resource-storage.service'

const TAG = 'ImageGenerationService'
const IMAGE_TIMEOUT_MS = 180_000
const SAFE_IMAGE_MODEL_CANDIDATES = [
  'gpt-image-1',
  'gpt-image-1-mini',
  'gpt-image-1.5',
  'chatgpt-image',
  'dall-e-3',
  'dall-e-2'
] as const

const BROWSER_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
  Connection: 'keep-alive'
}

export interface GenerateImageInput {
  conversationId?: string
  providerId?: string
  chatModel?: string
  model?: string
  prompt: string
  outputPath?: string
  size?: string
  quality?: string
  background?: string
  moderation?: string
  outputFormat?: string
  count?: number
  signal?: AbortSignal
}

export type ImageModelSource =
  | 'explicit'
  | 'settings-default-image-model'
  | 'safe-default'
  | 'provider-fallback'

export type ImageProviderSource =
  | 'requested-provider'
  | 'conversation-provider'
  | 'settings-default-image-model'
  | 'default-provider'
  | 'safe-default'

export interface GenerateImageResult {
  provider: Pick<AIProvider, 'id' | 'name' | 'type' | 'baseUrl'>
  model: string
  modelSource: ImageModelSource
  providerSource: ImageProviderSource
  prompt: string
  revisedPrompt?: string
  files: UploadedFile[]
}

interface ImageApiItem {
  b64_json?: string
  url?: string
  revised_prompt?: string
}

type ImageRequestMode = 'openai-images' | 'openai-chat-compat'

interface ResolvedImageTarget {
  provider: AIProvider
  model: string
  modelSource: ImageModelSource
  providerSource: ImageProviderSource
}

class ImageRequestError extends Error {
  status: number
  endpoint: string
  mode: ImageRequestMode
  rawText: string

  constructor(options: {
    message: string
    status: number
    endpoint: string
    mode: ImageRequestMode
    rawText: string
  }) {
    super(options.message)
    this.name = 'ImageRequestError'
    this.status = options.status
    this.endpoint = options.endpoint
    this.mode = options.mode
    this.rawText = options.rawText
  }
}

function normalizeText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function clampCount(value: unknown): number {
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return 1
  return Math.min(4, Math.max(1, Math.floor(parsed)))
}

function getProviderModels(provider: AIProvider): string[] {
  if (!Array.isArray(provider.models)) return []
  return (provider.models as unknown[])
    .map(item => {
      if (typeof item === 'string') return normalizeText(item)
      if (item && typeof item === 'object' && 'id' in item) {
        return normalizeText((item as { id?: unknown }).id)
      }
      return ''
    })
    .filter(Boolean)
}

function hasProviderModel(provider: AIProvider, modelName?: string | null): boolean {
  const normalized = normalizeText(modelName)
  if (!normalized) return false
  return getProviderModels(provider).includes(normalized)
}

function parseScopedModelValue(value?: string | null): { providerId?: string; modelName?: string } {
  const normalized = normalizeText(value)
  if (!normalized) return {}

  const separatorIndex = normalized.indexOf(':')
  if (separatorIndex <= 0 || separatorIndex >= normalized.length - 1) {
    return { modelName: normalized }
  }

  return {
    providerId: normalizeText(normalized.slice(0, separatorIndex)),
    modelName: normalizeText(normalized.slice(separatorIndex + 1))
  }
}

function listImageCapableProviders(): AIProvider[] {
  return ModelProviderRepo.list().filter(provider => provider.isActive && provider.type !== 'claude')
}

function getConversationProviderId(conversationId?: string): string {
  if (!conversationId) return ''
  return normalizeText(ConversationRepo.getById(conversationId)?.modelProvider)
}

function findProviderById(providers: AIProvider[], providerId?: string | null): AIProvider | undefined {
  const normalizedProviderId = normalizeText(providerId)
  if (!normalizedProviderId) return undefined
  return providers.find(provider => provider.id === normalizedProviderId)
}

function sortProvidersByType(providers: AIProvider[]): AIProvider[] {
  const priorityByType: Record<AIProvider['type'], number> = {
    openai: 0,
    custom: 1,
    deepseek: 2,
    ollama: 3,
    claude: 4
  }

  return [...providers].sort((left, right) => {
    const leftPriority = priorityByType[left.type] ?? 99
    const rightPriority = priorityByType[right.type] ?? 99
    if (leftPriority !== rightPriority) return leftPriority - rightPriority
    return left.name.localeCompare(right.name)
  })
}

function orderProviders(providers: AIProvider[], hints: Array<{ id?: string | null; source: ImageProviderSource }>): Array<{ provider: AIProvider; source: ImageProviderSource }> {
  const ordered: Array<{ provider: AIProvider; source: ImageProviderSource }> = []
  const added = new Set<string>()

  for (const hint of hints) {
    const provider = findProviderById(providers, hint.id)
    if (!provider || added.has(provider.id)) continue
    ordered.push({ provider, source: hint.source })
    added.add(provider.id)
  }

  for (const provider of sortProvidersByType(providers)) {
    if (added.has(provider.id)) continue
    ordered.push({ provider, source: 'safe-default' })
    added.add(provider.id)
  }

  return ordered
}

function resolveExplicitImageTarget(
  providers: AIProvider[],
  input: GenerateImageInput
): ResolvedImageTarget | null {
  const explicitModel = normalizeText(input.model)
  if (!explicitModel) return null

  const defaultImageConfig = parseScopedModelValue(getConfig('defaultImageModel'))
  const orderedProviders = orderProviders(providers, [
    { id: input.providerId, source: 'requested-provider' },
    { id: getConversationProviderId(input.conversationId), source: 'conversation-provider' },
    { id: defaultImageConfig.providerId, source: 'settings-default-image-model' },
    { id: getConfig('defaultProvider'), source: 'default-provider' }
  ])

  const matchedProvider = orderedProviders.find(item => hasProviderModel(item.provider, explicitModel))
  if (matchedProvider) {
    return {
      provider: matchedProvider.provider,
      model: explicitModel,
      modelSource: 'explicit',
      providerSource: matchedProvider.source
    }
  }

  const fallbackProvider = orderedProviders[0]?.provider
  const fallbackProviderSource = orderedProviders[0]?.source
  if (!fallbackProvider || !fallbackProviderSource) return null

  logger.warn(
    TAG,
    `Explicit image model "${explicitModel}" was not found in provider manifests. Falling back to provider ${fallbackProvider.id}.`
  )

  return {
    provider: fallbackProvider,
    model: explicitModel,
    modelSource: 'explicit',
    providerSource: fallbackProviderSource
  }
}

function resolveConfiguredImageTarget(providers: AIProvider[]): ResolvedImageTarget | null {
  const configuredValue = normalizeText(getConfig('defaultImageModel'))
  const parsed = parseScopedModelValue(configuredValue)
  if (!configuredValue || !parsed.modelName) return null

  const orderedProviders = orderProviders(providers, [
    { id: parsed.providerId, source: 'settings-default-image-model' },
    { id: getConfig('defaultProvider'), source: 'default-provider' }
  ])

  const matchedProvider = orderedProviders.find(item => hasProviderModel(item.provider, parsed.modelName))
  if (!matchedProvider) {
    logger.warn(
      TAG,
      `Configured default image model is unavailable: ${configuredValue}`
    )
    return null
  }

  return {
    provider: matchedProvider.provider,
    model: parsed.modelName,
    modelSource: 'settings-default-image-model',
    providerSource: matchedProvider.source
  }
}

function resolveSafeDefaultImageTarget(
  providers: AIProvider[],
  input: GenerateImageInput
): ResolvedImageTarget | null {
  const orderedProviders = orderProviders(providers, [
    { id: input.providerId, source: 'requested-provider' },
    { id: getConversationProviderId(input.conversationId), source: 'conversation-provider' },
    { id: getConfig('defaultProvider'), source: 'default-provider' }
  ])

  for (const candidateModel of SAFE_IMAGE_MODEL_CANDIDATES) {
    const matchedProvider = orderedProviders.find(item => hasProviderModel(item.provider, candidateModel))
    if (!matchedProvider) continue
    return {
      provider: matchedProvider.provider,
      model: candidateModel,
      modelSource: 'safe-default',
      providerSource: matchedProvider.source
    }
  }

  for (const item of orderedProviders) {
    const fuzzyModel = getProviderModels(item.provider).find(looksLikeImageModel)
    if (!fuzzyModel) continue
    return {
      provider: item.provider,
      model: fuzzyModel,
      modelSource: 'provider-fallback',
      providerSource: item.source
    }
  }

  return null
}

function resolveImageTarget(input: GenerateImageInput): ResolvedImageTarget {
  const providers = listImageCapableProviders()
  if (providers.length === 0) {
    throw new Error('未找到可用的生图供应商，请先在模型配置中启用支持图片生成的供应商。')
  }

  const explicit = resolveExplicitImageTarget(providers, input)
  if (explicit) return explicit

  const configured = resolveConfiguredImageTarget(providers)
  if (configured) return configured

  const safeDefault = resolveSafeDefaultImageTarget(providers, input)
  if (safeDefault) return safeDefault

  throw new Error('未找到可用的生图模型，请先在设置中配置默认生图模型，或启用支持图片生成的模型。')
}

function sanitizeFileName(value: string): string {
  return value
    .trim()
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
}

function normalizeOutputFormat(value: unknown): 'png' | 'jpeg' | 'webp' {
  const normalized = normalizeText(value).toLowerCase()
  if (normalized === 'jpg') return 'jpeg'
  if (normalized === 'jpeg' || normalized === 'webp') return normalized
  return 'png'
}

function outputFormatExtension(format: 'png' | 'jpeg' | 'webp'): string {
  return format === 'jpeg' ? 'jpg' : format
}

function resolveOutputPath(requestedPath: string | undefined, prompt: string, index: number, total: number, ext: string): string {
  const baseName = sanitizeFileName(prompt.slice(0, 48)) || `image-${Date.now()}`
  const suffix = total > 1 ? `-${String(index + 1).padStart(2, '0')}` : ''
  const fallbackName = `${baseName}${suffix}.${ext}`

  if (!requestedPath) {
    return resolveManagedOutputPath({
      type: 'attachments',
      source: 'image-generate',
      defaultFileName: fallbackName
    })
  }

  const requestedExt = path.extname(requestedPath)
  const requestedBase = requestedExt ? requestedPath.slice(0, -requestedExt.length) : requestedPath
  const normalizedRequested = total > 1
    ? `${requestedBase}${suffix}.${ext}`
    : `${requestedBase}.${ext}`

  return resolveManagedOutputPath({
    type: 'attachments',
    source: 'image-generate',
    requestedPath: normalizedRequested,
    defaultFileName: path.basename(normalizedRequested)
  })
}

function buildRequestSignal(signal?: AbortSignal): AbortSignal {
  return signal ? AbortSignal.any([signal, AbortSignal.timeout(IMAGE_TIMEOUT_MS)]) : AbortSignal.timeout(IMAGE_TIMEOUT_MS)
}

async function readImageBufferFromUrl(url: string, signal?: AbortSignal): Promise<{ buffer: Buffer; contentType: string }> {
  const response = await fetch(url, {
    headers: {
      Accept: 'image/*,*/*;q=0.8',
      ...BROWSER_HEADERS
    },
    signal: buildRequestSignal(signal)
  })

  if (!response.ok) {
    throw new Error(`图片下载失败，HTTP ${response.status}`)
  }

  const arrayBuffer = await response.arrayBuffer()
  return {
    buffer: Buffer.from(arrayBuffer),
    contentType: response.headers.get('content-type') || 'image/png'
  }
}

function inferExtFromContentType(contentType: string, fallback: 'png' | 'jpeg' | 'webp'): string {
  const normalized = contentType.toLowerCase()
  if (normalized.includes('jpeg') || normalized.includes('jpg')) return 'jpg'
  if (normalized.includes('webp')) return 'webp'
  return outputFormatExtension(fallback)
}

function pickString(...values: unknown[]): string {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) {
      return value.trim()
    }
  }
  return ''
}

function getObjectField(value: unknown, key: string): unknown {
  if (!value || typeof value !== 'object') return undefined
  return (value as Record<string, unknown>)[key]
}

function getUrlValue(value: unknown): string {
  if (typeof value === 'string') return value.trim()
  if (!value || typeof value !== 'object') return ''
  const record = value as Record<string, unknown>
  return pickString(record.url, record.uri, record.href)
}

function normalizeBase64Payload(value: string): string {
  const normalized = value.trim()
  if (!normalized.startsWith('data:')) return normalized
  const commaIndex = normalized.indexOf(',')
  return commaIndex >= 0 ? normalized.slice(commaIndex + 1) : ''
}

function collectImageApiItems(
  value: unknown,
  sink: ImageApiItem[],
  visited = new Set<object>()
): void {
  if (value == null) return

  if (Array.isArray(value)) {
    for (const item of value) collectImageApiItems(item, sink, visited)
    return
  }

  if (typeof value !== 'object') return

  const record = value as Record<string, unknown>
  if (visited.has(record)) return
  visited.add(record)

  const inlineBase64 = pickString(
    record.b64_json,
    record.b64,
    record.base64,
    record.image_base64,
    record.image_b64,
    getObjectField(record.source, 'data'),
    getObjectField(record.image, 'data')
  )
  const imageUrl = pickString(
    record.url,
    record.imageUrl,
    record.output_url,
    record.file_url,
    getUrlValue(record.image_url),
    getUrlValue(record.file),
    getUrlValue(record.result)
  )
  const revisedPrompt = pickString(record.revised_prompt, record.revisedPrompt)

  if (inlineBase64 || imageUrl) {
    sink.push({
      b64_json: inlineBase64 ? normalizeBase64Payload(inlineBase64) : undefined,
      url: imageUrl || undefined,
      revised_prompt: revisedPrompt || undefined
    })
  }

  for (const key of ['data', 'images', 'content', 'message', 'result', 'response', 'output', 'choices']) {
    collectImageApiItems(record[key], sink, visited)
  }
}

function collectTextFragments(
  value: unknown,
  sink: string[],
  visited = new Set<object>()
): void {
  if (value == null) return

  if (typeof value === 'string') {
    const normalized = value.trim()
    if (normalized) sink.push(normalized)
    return
  }

  if (Array.isArray(value)) {
    for (const item of value) collectTextFragments(item, sink, visited)
    return
  }

  if (typeof value !== 'object') return

  const record = value as Record<string, unknown>
  if (visited.has(record)) return
  visited.add(record)

  for (const key of ['text', 'content', 'message', 'output_text', 'reasoning']) {
    collectTextFragments(record[key], sink, visited)
  }
}

function parseJsonPayload(rawText: string): unknown | null {
  try {
    return rawText ? JSON.parse(rawText) as unknown : null
  } catch {
    return null
  }
}

function extractResponsePreview(parsed: unknown): string {
  const fragments: string[] = []
  collectTextFragments(parsed, fragments)
  const combined = fragments.join('\n').replace(/\n{3,}/g, '\n\n').trim()
  if (!combined) return ''
  return combined.length > 240 ? `${combined.slice(0, 240)}...` : combined
}

function extractImageResponse(parsed: unknown): { items: ImageApiItem[]; preview: string } {
  const items: ImageApiItem[] = []
  collectImageApiItems(parsed, items)

  const deduped = new Map<string, ImageApiItem>()
  for (const item of items) {
    const key = `${item.url || ''}|${item.b64_json || ''}`
    if (!key.trim()) continue
    if (!deduped.has(key)) deduped.set(key, item)
  }

  return {
    items: Array.from(deduped.values()),
    preview: extractResponsePreview(parsed)
  }
}

function createRequestHeaders(provider: AIProvider): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    Authorization: `Bearer ${provider.apiKey}`,
    ...BROWSER_HEADERS
  }
}

function buildImageRequestError(
  mode: ImageRequestMode,
  endpoint: string,
  status: number,
  rawText: string,
  parsed: unknown
): ImageRequestError {
  const record = parsed && typeof parsed === 'object' ? parsed as Record<string, unknown> : null
  const errorMessage = pickString(
    getObjectField(record?.error, 'message'),
    getObjectField(record?.error, 'detail'),
    record?.message,
    rawText.slice(0, 300)
  ) || `HTTP ${status}`

  return new ImageRequestError({
    message: `图片生成失败：${errorMessage}`,
    status,
    endpoint,
    mode,
    rawText
  })
}

function shouldFallbackToChatCompat(error: unknown): boolean {
  if (!(error instanceof ImageRequestError)) return false
  if ([404, 405, 415].includes(error.status)) return true

  const haystack = `${error.message}\n${error.rawText}`.toLowerCase()
  return [
    'format mismatch',
    'openai_chat',
    'images/generations',
    'unsupported',
    'not supported',
    'invalid endpoint',
    'unknown path',
    'route not found'
  ].some(token => haystack.includes(token))
}

function buildChatCompatibleImageBodies(body: Record<string, unknown>): Record<string, unknown>[] {
  const baseFields: Record<string, unknown> = {
    model: body.model,
    stream: false
  }

  for (const key of ['n', 'size', 'quality', 'background', 'moderation', 'output_format']) {
    const value = body[key]
    if (value !== undefined && value !== null && value !== '') {
      baseFields[key] = value
    }
  }

  return [
    {
      ...baseFields,
      messages: [
        {
          role: 'user',
          content: pickString(body.prompt)
        }
      ]
    },
    {
      ...baseFields,
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: pickString(body.prompt)
            }
          ]
        }
      ]
    },
    {
      ...baseFields,
      messages: [
        {
          role: 'user',
          content: pickString(body.prompt)
        }
      ],
      modalities: ['image']
    }
  ]
}

async function performLegacyImageRequest(provider: AIProvider, body: Record<string, unknown>, signal?: AbortSignal): Promise<ImageApiItem[]> {
  const endpoint = `${provider.baseUrl.replace(/\/$/, '')}/images/generations`
  logger.info(TAG, `Requesting image generation via ${endpoint}`)

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${provider.apiKey}`,
      ...BROWSER_HEADERS
    },
    body: JSON.stringify(body),
    signal: buildRequestSignal(signal)
  })

  const contentType = response.headers.get('content-type') || ''
  const rawText = await response.text()
  if (contentType.includes('text/html')) {
    throw new Error('图片生成接口返回了网页内容，可能被网关拦截，请检查 baseUrl 是否正确。')
  }

  let parsed: { data?: ImageApiItem[]; error?: { message?: string } } | null = null
  try {
    parsed = rawText ? JSON.parse(rawText) as { data?: ImageApiItem[]; error?: { message?: string } } : null
  } catch {
    parsed = null
  }

  if (!response.ok) {
    const errorMessage = parsed?.error?.message || rawText.slice(0, 300) || `HTTP ${response.status}`
    throw new Error(`图片生成失败：${errorMessage}`)
  }

  const data = Array.isArray(parsed?.data) ? parsed.data : []
  if (data.length === 0) {
    throw new Error('图片生成接口未返回可用的图片数据。')
  }

  return data
}

export const __legacyImageRequestCompat = performLegacyImageRequest

async function performImageRequest(
  provider: AIProvider,
  endpoint: string,
  body: Record<string, unknown>,
  mode: ImageRequestMode,
  signal?: AbortSignal
): Promise<ImageApiItem[]> {
  logger.info(TAG, `Requesting image generation via ${endpoint} [mode=${mode}]`)

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: createRequestHeaders(provider),
    body: JSON.stringify(body),
    signal: buildRequestSignal(signal)
  })

  const contentType = response.headers.get('content-type') || ''
  const rawText = await response.text()
  if (contentType.includes('text/html')) {
    throw new Error('图片生成接口返回了网页内容，可能被网关拦截，请检查 baseUrl 是否正确。')
  }

  const parsed = parseJsonPayload(rawText)
  if (!response.ok) {
    throw buildImageRequestError(mode, endpoint, response.status, rawText, parsed)
  }

  const imageResponse = extractImageResponse(parsed)
  if (imageResponse.items.length === 0) {
    const preview = imageResponse.preview
    throw new ImageRequestError({
      message: preview
        ? `图片生成接口返回了文本，但没有可用图片数据：${preview}`
        : '图片生成接口未返回可用的图片数据。',
      status: response.status,
      endpoint,
      mode,
      rawText
    })
  }

  return imageResponse.items
}

async function requestImageGeneration(provider: AIProvider, body: Record<string, unknown>, signal?: AbortSignal): Promise<ImageApiItem[]> {
  const baseUrl = provider.baseUrl.replace(/\/$/, '')
  const primaryEndpoint = `${baseUrl}/images/generations`

  try {
    return await performImageRequest(provider, primaryEndpoint, body, 'openai-images', signal)
  } catch (primaryError) {
    if (!shouldFallbackToChatCompat(primaryError)) {
      throw primaryError
    }

    const fallbackEndpoint = `${baseUrl}/chat/completions`
    logger.warn(
      TAG,
      `Image endpoint rejected request for provider=${provider.id}. Retrying via chat compatibility mode.`,
      primaryError
    )

    const fallbackBodies = buildChatCompatibleImageBodies(body)
    let lastFallbackError: unknown = null

    for (let index = 0; index < fallbackBodies.length; index += 1) {
      const fallbackBody = fallbackBodies[index]
      try {
        return await performImageRequest(
          provider,
          fallbackEndpoint,
          fallbackBody,
          'openai-chat-compat',
          signal
        )
      } catch (fallbackError) {
        lastFallbackError = fallbackError
        logger.warn(
          TAG,
          `Chat compatibility image request variant ${index + 1}/${fallbackBodies.length} failed for provider=${provider.id}.`,
          fallbackError
        )
      }
    }

    const primaryMessage = primaryError instanceof Error ? primaryError.message : String(primaryError)
    const fallbackMessage = lastFallbackError instanceof Error ? lastFallbackError.message : String(lastFallbackError)
    throw new Error(`${fallbackMessage}（已自动尝试 chat/completions 兼容模式，初始错误：${primaryMessage}）`)
  }
}

export async function generateImages(input: GenerateImageInput): Promise<GenerateImageResult> {
  const prompt = normalizeText(input.prompt)
  if (!prompt) {
    throw new Error('图片提示词不能为空。')
  }

  const target = resolveImageTarget(input)
  const outputFormat = normalizeOutputFormat(input.outputFormat)
  const count = clampCount(input.count)
  const requestBody: Record<string, unknown> = {
    model: target.model,
    prompt,
    n: count,
    size: normalizeText(input.size) || '1024x1024',
    quality: normalizeText(input.quality) || 'medium',
    output_format: outputFormat
  }

  const background = normalizeText(input.background)
  if (background && background !== 'auto') requestBody.background = background
  const moderation = normalizeText(input.moderation)
  if (moderation && moderation !== 'auto') requestBody.moderation = moderation

  const items = await requestImageGeneration(target.provider, requestBody, input.signal)
  const files: UploadedFile[] = []
  let revisedPrompt = ''

  for (let index = 0; index < items.length; index += 1) {
    const item = items[index]
    if (!revisedPrompt && item.revised_prompt) {
      revisedPrompt = item.revised_prompt
    }

    let buffer: Buffer
    let ext = outputFormatExtension(outputFormat)
    if (item.b64_json) {
      buffer = Buffer.from(item.b64_json, 'base64')
    } else if (item.url) {
      const downloaded = await readImageBufferFromUrl(item.url, input.signal)
      buffer = downloaded.buffer
      ext = inferExtFromContentType(downloaded.contentType, outputFormat)
    } else {
      throw new Error('图片生成接口返回了无法识别的图片内容。')
    }

    const targetPath = resolveOutputPath(input.outputPath, prompt, index, items.length, ext)
    fs.mkdirSync(path.dirname(targetPath), { recursive: true })
    fs.writeFileSync(targetPath, buffer)
    files.push(buildStoredUploadedFileMeta(targetPath, path.basename(targetPath)))
  }

  logger.info(
    TAG,
    `Generated ${files.length} image(s) with provider=${target.provider.id}, model=${target.model}, modelSource=${target.modelSource}, providerSource=${target.providerSource}, conversationId=${input.conversationId || 'n/a'}`
  )

  return {
    provider: {
      id: target.provider.id,
      name: target.provider.name,
      type: target.provider.type,
      baseUrl: target.provider.baseUrl
    },
    model: target.model,
    modelSource: target.modelSource,
    providerSource: target.providerSource,
    prompt,
    revisedPrompt: revisedPrompt || undefined,
    files
  }
}
