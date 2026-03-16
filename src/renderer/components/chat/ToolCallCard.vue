<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { UploadedFile } from '../../../shared/types'
import { parseChatAttachmentContent } from '../../../shared/utils/chat-attachment-content'
import { filePathToUrl } from '../../utils/file-path'

type ToolStatus = 'pending' | 'running' | 'completed' | 'failed' | 'denied'

const props = withDefaults(
  defineProps<{
    toolName: string
    status?: ToolStatus
    arguments?: string
    output?: string
    error?: string
    durationMs?: number
  }>(),
  {
    status: 'completed'
  }
)

const PREVIEW_LIMIT_ARGUMENTS = 1800
const PREVIEW_LIMIT_OUTPUT = 3200
const PREVIEW_LIMIT_ERROR = 1800
const JSON_FORMAT_MAX_LENGTH = 80_000

const expandArguments = ref(false)
const expandOutput = ref(false)
const expandError = ref(false)
const expandAttachments = ref(true)
const attachmentImageUrls = ref<Record<string, string>>({})
const loadingAttachmentImagePaths = new Set<string>()

function maybeFormatJson(raw?: string): string {
  if (!raw) return ''
  const text = String(raw)
  if (!text.trim()) return ''
  if (text.length > JSON_FORMAT_MAX_LENGTH) return text

  const startsLikeJson = text.trimStart().startsWith('{') || text.trimStart().startsWith('[')
  if (!startsLikeJson) return text

  try {
    return JSON.stringify(JSON.parse(text), null, 2)
  } catch {
    return text
  }
}

function clipText(text: string, limit: number, expanded: boolean): string {
  if (expanded || text.length <= limit) return text
  return `${text.slice(0, limit)}\n\n...[为保证性能，已截断显示]`
}

const parsedOutputPayload = computed(() => parseChatAttachmentContent(props.output || ''))
const outputAttachments = computed(() => parsedOutputPayload.value.attachments)
const formattedArguments = computed(() => maybeFormatJson(props.arguments))
const formattedOutput = computed(() =>
  outputAttachments.value.length > 0
    ? parsedOutputPayload.value.text.trim()
    : maybeFormatJson(props.output)
)
const formattedError = computed(() => maybeFormatJson(props.error))

const displayArguments = computed(() =>
  clipText(formattedArguments.value, PREVIEW_LIMIT_ARGUMENTS, expandArguments.value)
)
const displayOutput = computed(() =>
  clipText(formattedOutput.value, PREVIEW_LIMIT_OUTPUT, expandOutput.value)
)
const displayError = computed(() =>
  clipText(formattedError.value, PREVIEW_LIMIT_ERROR, expandError.value)
)

const hasMoreArguments = computed(
  () => formattedArguments.value.length > PREVIEW_LIMIT_ARGUMENTS
)
const hasMoreOutput = computed(
  () => formattedOutput.value.length > PREVIEW_LIMIT_OUTPUT
)
const hasMoreError = computed(
  () => formattedError.value.length > PREVIEW_LIMIT_ERROR
)
const hasAttachmentPreview = computed(() => outputAttachments.value.length > 0)

const statusLabel = computed(() => {
  switch (props.status) {
    case 'pending': return '等待审批'
    case 'running': return '执行中'
    case 'completed': return '已完成'
    case 'failed': return '执行失败'
    case 'denied': return '已拒绝'
    default: return props.status
  }
})

const imageGenerationHint = computed(() => {
  if (props.toolName !== 'image_generate') return ''
  if (props.status === 'running') return '正在根据提示词绘制图片，完成后会直接显示预览并支持下载。'
  if (props.status === 'pending') return '等待执行图片生成。'
  return ''
})

const durationLabel = computed(() => {
  if (typeof props.durationMs !== 'number' || Number.isNaN(props.durationMs)) return ''
  if (props.durationMs < 1000) return `${props.durationMs}ms`
  return `${(props.durationMs / 1000).toFixed(2)}s`
})

async function ensureAttachmentImageUrl(file: UploadedFile): Promise<void> {
  if (!file.isImage || !file.filePath) return
  if (attachmentImageUrls.value[file.filePath] || loadingAttachmentImagePaths.has(file.filePath)) return

  loadingAttachmentImagePaths.add(file.filePath)
  try {
    const dataUrl = await window.api.chatReadUploadedImageDataUrl(file.filePath)
    if (!dataUrl) return
    attachmentImageUrls.value = { ...attachmentImageUrls.value, [file.filePath]: dataUrl }
  } finally {
    loadingAttachmentImagePaths.delete(file.filePath)
  }
}

function getAttachmentImageSrc(file: UploadedFile): string {
  return file.dataUrl || attachmentImageUrls.value[file.filePath] || ''
}

function openAttachment(file: UploadedFile): void {
  window.open(filePathToUrl(file.filePath), '_blank', 'noopener')
}

async function downloadAttachment(file: UploadedFile): Promise<void> {
  await window.api.chatSaveUploadedFileAs(file.filePath, file.name)
}

watch(
  outputAttachments,
  (files) => {
    for (const file of files) {
      if (!file.isImage) continue
      void ensureAttachmentImageUrl(file)
    }
  },
  { immediate: true }
)
</script>

<template>
  <div class="tool-card" :class="`is-${status}`">
    <div class="tool-header">
      <div class="tool-name">{{ toolName || '未知工具' }}</div>
      <div class="tool-status">{{ statusLabel }}</div>
      <div v-if="durationLabel" class="tool-duration">{{ durationLabel }}</div>
    </div>

    <div v-if="formattedArguments" class="tool-section">
      <div class="tool-section-title">参数</div>
      <pre class="tool-section-content">{{ displayArguments }}</pre>
      <button v-if="hasMoreArguments" class="tool-toggle" @click="expandArguments = !expandArguments">
        {{ expandArguments ? '收起' : '展开' }}
      </button>
    </div>

    <div v-if="imageGenerationHint" class="tool-inline-hint">{{ imageGenerationHint }}</div>

    <div v-if="formattedOutput || outputAttachments.length > 0" class="tool-section">
      <div class="tool-section-heading">
        <div class="tool-section-title">输出</div>
        <button
          v-if="hasAttachmentPreview"
          class="tool-toggle"
          @click="expandAttachments = !expandAttachments"
        >
          {{ expandAttachments ? '收起附件' : '展开附件' }}
        </button>
      </div>
      <div v-if="outputAttachments.length > 0 && expandAttachments" class="tool-attachments">
        <div v-for="file in outputAttachments" :key="file.filePath" class="tool-attachment" :class="{ 'is-image': file.isImage }">
          <div class="tool-attachment-head">
            <div class="tool-attachment-meta">
              <span class="tool-attachment-name">{{ file.name }}</span>
              <span class="tool-attachment-size">{{ Math.max(1, Math.round(file.size / 1024)) }} KB</span>
            </div>
            <div class="tool-attachment-actions">
              <button class="tool-toggle" @click="openAttachment(file)">打开</button>
              <button class="tool-toggle" @click="downloadAttachment(file)">下载</button>
            </div>
          </div>
          <img
            v-if="file.isImage && getAttachmentImageSrc(file)"
            :src="getAttachmentImageSrc(file)"
            :alt="file.name"
            class="tool-attachment-image"
            @click="openAttachment(file)"
          />
        </div>
      </div>
      <pre v-if="formattedOutput" class="tool-section-content">{{ displayOutput }}</pre>
      <button v-if="formattedOutput && hasMoreOutput" class="tool-toggle" @click="expandOutput = !expandOutput">
        {{ expandOutput ? '收起' : '展开' }}
      </button>
    </div>

    <div v-if="formattedError" class="tool-section">
      <div class="tool-section-title is-error">错误</div>
      <pre class="tool-section-content is-error">{{ displayError }}</pre>
      <button v-if="hasMoreError" class="tool-toggle" @click="expandError = !expandError">
        {{ expandError ? '收起' : '展开' }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.tool-card {
  border-radius: 10px;
  border: 1px solid var(--color-border);
  background: var(--color-bg-secondary);
  padding: 10px 12px;
  max-width: min(920px, 100%);
  content-visibility: auto;
  contain-intrinsic-size: 120px;
}

.tool-card.is-running {
  border-color: color-mix(in srgb, var(--color-primary) 34%, var(--color-border));
}

.tool-card.is-failed,
.tool-card.is-denied {
  border-color: color-mix(in srgb, var(--color-danger) 34%, var(--color-border));
}

.tool-header {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.tool-name {
  font-size: 12px;
  font-weight: 620;
  color: var(--color-text);
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tool-status {
  margin-left: auto;
  font-size: 11px;
  color: var(--color-text-muted);
  border: 1px solid var(--color-border);
  border-radius: 999px;
  padding: 2px 7px;
}

.tool-duration {
  font-size: 11px;
  color: var(--color-text-muted);
}

.tool-section {
  margin-top: 8px;
}

.tool-section-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 4px;
}

.tool-inline-hint {
  margin-top: 8px;
  border-radius: 8px;
  border: 1px dashed var(--color-border);
  background: color-mix(in srgb, var(--color-primary) 6%, var(--color-bg));
  padding: 8px 10px;
  font-size: 12px;
  color: var(--color-text-secondary);
}

.tool-section-title {
  font-size: 11px;
  font-weight: 600;
  color: var(--color-text-muted);
  margin-bottom: 4px;
}

.tool-attachments {
  display: grid;
  gap: 10px;
  margin-bottom: 8px;
}

.tool-attachment {
  border: 1px solid var(--color-border);
  border-radius: 10px;
  background: var(--color-bg);
  overflow: hidden;
}

.tool-attachment-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px;
}

.tool-attachment-meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.tool-attachment-name {
  font-size: 12px;
  font-weight: 600;
  color: var(--color-text);
  word-break: break-all;
}

.tool-attachment-size {
  font-size: 11px;
  color: var(--color-text-muted);
}

.tool-attachment-actions {
  display: flex;
  gap: 6px;
  flex-shrink: 0;
}

.tool-attachment-image {
  display: block;
  width: 100%;
  max-height: 340px;
  object-fit: cover;
  cursor: zoom-in;
  border-top: 1px solid var(--color-border);
}

.tool-section-title.is-error {
  color: var(--color-danger);
}

.tool-section-content {
  margin: 0;
  max-height: 320px;
  overflow: auto;
  white-space: pre-wrap;
  word-break: break-word;
  border-radius: 8px;
  border: 1px solid var(--color-border);
  background: var(--color-bg);
  padding: 8px 10px;
  font-size: 11.5px;
  line-height: 1.45;
  font-family: 'Fira Code', 'Consolas', monospace;
  color: var(--color-text);
}

.tool-section-content.is-error {
  border-color: color-mix(in srgb, var(--color-danger) 32%, var(--color-border));
}

.tool-toggle {
  margin-top: 6px;
  border: 1px solid var(--color-border);
  background: transparent;
  color: var(--color-text-muted);
  border-radius: 6px;
  font-size: 11px;
  padding: 2px 8px;
}

.tool-toggle:hover {
  color: var(--color-text);
  border-color: var(--color-primary);
}
</style>
