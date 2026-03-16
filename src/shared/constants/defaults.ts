import type { ModelInfo } from '../types'

// Default model presets
export const MODEL_PRESETS: Record<string, { baseUrl: string; models: ModelInfo[] }> = {
  openai: {
    baseUrl: 'https://api.openai.com/v1',
    models: [
      { id: 'gpt-image-1', name: 'GPT Image 1', maxTokens: 32768, supportsStreaming: false, supportsVision: true },
      { id: 'gpt-4o', name: 'GPT-4o', maxTokens: 128000, supportsStreaming: true, supportsVision: true },
      { id: 'gpt-4o-mini', name: 'GPT-4o Mini', maxTokens: 128000, supportsStreaming: true, supportsVision: true },
      { id: 'gpt-4-turbo', name: 'GPT-4 Turbo', maxTokens: 128000, supportsStreaming: true, supportsVision: true }
    ]
  },
  claude: {
    baseUrl: 'https://api.anthropic.com',
    models: [
      { id: 'claude-sonnet-4-20250514', name: 'Claude Sonnet 4', maxTokens: 200000, supportsStreaming: true },
      { id: 'claude-3-5-haiku-20241022', name: 'Claude 3.5 Haiku', maxTokens: 200000, supportsStreaming: true }
    ]
  },
  deepseek: {
    baseUrl: 'https://api.deepseek.com/v1',
    models: [
      { id: 'deepseek-chat', name: 'DeepSeek Chat', maxTokens: 64000, supportsStreaming: true },
      { id: 'deepseek-reasoner', name: 'DeepSeek Reasoner', maxTokens: 64000, supportsStreaming: true }
    ]
  },
  ollama: {
    baseUrl: 'http://localhost:11434/v1',
    models: [
      { id: 'llama3', name: 'Llama 3', maxTokens: 8192, supportsStreaming: true },
      { id: 'qwen2.5', name: 'Qwen 2.5', maxTokens: 32768, supportsStreaming: true },
      { id: 'mistral', name: 'Mistral', maxTokens: 32768, supportsStreaming: true }
    ]
  }
}

export const DEFAULT_CONFIG = {
  theme: 'system' as const,
  themePreset: 'default',
  language: 'zh-CN' as const,
  defaultModel: '',
  defaultImageModel: '',
  autoMemory: true,
  botName: 'GoRabbit',
  brandName: 'GoRabbit',
  brandSubtitle: '你的本地助理',
  selfLearning: false,
  selfLearningInterval: 24,
  storageRootPath: '',
  clockEnabled: true,
  clockStyle: 'digital' as const,
  clockHourFormat: 'system' as const,
  clockShowSeconds: true,
  clockShowDate: true,
  clockShowWeekday: true,
  agentTimeout: 300,
  agentMaxIterations: 20,
  minimizeToTray: true,
  maxPermissionMode: false,
  apiServerEnabled: false,
  apiServerPort: 3000,
  apiServerKey: ''
}
