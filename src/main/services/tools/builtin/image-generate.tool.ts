import path from 'path'
import type { ToolDefinition } from '../../../../shared/types'
import { buildChatAttachmentContent } from '../../../../shared/utils/chat-attachment-content'
import { logger } from '../../../../shared/utils/logger'
import { DispatchRuntimeContext } from '../../ai/dispatch-context'
import { generateImages } from '../../media/image-generation.service'
import { registerTool } from '../tool-registry'

const TAG = 'ImageGenerateTool'

const def: ToolDefinition = {
  name: 'image_generate',
  description: 'Generate one or more images from a text prompt. Use this when the user asks for 生图、海报、插画、封面图、配图、概念图、UI 视觉稿、商品图、宣传图 or image generation. The result can be previewed and downloaded directly in chat.',
  category: 'file',
  parameters: {
    type: 'object',
    properties: {
      prompt: {
        type: 'string',
        description: 'Detailed prompt describing the desired image.'
      },
      model: {
        type: 'string',
        description: 'Optional image model name. When omitted, GoRabbit will prefer the configured default image model in settings, then fall back to a safe built-in image model.'
      },
      outputPath: {
        type: 'string',
        description: 'Optional output file path. If multiple images are requested, numeric suffixes will be appended automatically.'
      },
      size: {
        type: 'string',
        description: 'Optional image size, for example 1024x1024, 1536x1024, or 1024x1536.'
      },
      quality: {
        type: 'string',
        description: 'Optional quality, e.g. low, medium, or high.'
      },
      background: {
        type: 'string',
        description: 'Optional background mode, such as transparent or opaque.'
      },
      outputFormat: {
        type: 'string',
        description: 'Optional output format: png, jpeg, or webp.'
      },
      count: {
        type: 'number',
        description: 'Number of images to generate, from 1 to 4.'
      }
    },
    required: ['prompt']
  }
}

function normalizeText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

async function handler(args: Record<string, unknown>): Promise<string> {
  const runtime = DispatchRuntimeContext.get()
  const prompt = normalizeText(args.prompt)
  if (!prompt) {
    throw new Error('prompt is required')
  }

  const result = await generateImages({
    conversationId: runtime?.conversationId,
    model: normalizeText(args.model) || undefined,
    prompt,
    outputPath: normalizeText(args.outputPath) || undefined,
    size: normalizeText(args.size) || undefined,
    quality: normalizeText(args.quality) || undefined,
    background: normalizeText(args.background) || undefined,
    outputFormat: normalizeText(args.outputFormat) || undefined,
    count: typeof args.count === 'number' ? args.count : undefined
  })

  const summaryLines = [
    `已生成 ${result.files.length} 张图片。`,
    `供应商: ${result.provider.name}`,
    `模型: ${result.model}`,
    `提示词: ${result.prompt}`,
    ...result.files.map((file, index) => `文件 ${index + 1}: ${path.resolve(file.filePath)}`)
  ]

  if (result.revisedPrompt && result.revisedPrompt !== result.prompt) {
    summaryLines.push(`模型优化后的提示词: ${result.revisedPrompt}`)
  }

  const output = buildChatAttachmentContent(summaryLines.join('\n'), result.files)
  logger.info(
    TAG,
    `Generated ${result.files.length} image(s) via tool with model=${result.model}, modelSource=${result.modelSource}, providerSource=${result.providerSource}`
  )
  return output
}

export function registerImageGenerateTool(): void {
  registerTool(def, handler)
  logger.info(TAG, 'image_generate tool registered')
}
