import { ConversationRepo, ModelProviderRepo } from '../../database/repositories'
import { getConfig } from '../config/store'
import type { AIProvider, Conversation } from '../../../shared/types'
import { logger } from '../../../shared/utils/logger'

const TAG = 'DefaultModelResolver'
const FALLBACK_MODEL = 'gpt-4o-mini'

export interface ResolvedConversationModel {
  provider: AIProvider
  modelName: string
  source: 'explicit' | 'conversation' | 'config' | 'active'
}

interface ResolveConversationModelOptions {
  conversationId?: string
  providerId?: string
  model?: string
}

function listProviders(): AIProvider[] {
  return ModelProviderRepo.list()
}

function normalizeValue(value?: string | null): string {
  return (value || '').trim()
}

function getProviderModels(provider?: AIProvider): string[] {
  if (!provider || !Array.isArray(provider.models)) return []
  return provider.models
    .map(item => normalizeValue(item))
    .filter(Boolean)
}

function hasProviderModel(provider: AIProvider | undefined, modelName?: string | null): boolean {
  const normalizedModel = normalizeValue(modelName)
  if (!provider || !normalizedModel) return false
  return getProviderModels(provider).includes(normalizedModel)
}

function getFirstProviderModel(provider?: AIProvider): string | null {
  return getProviderModels(provider)[0] || null
}

function findProviderById(providers: AIProvider[], providerId?: string | null, allowInactive = false): AIProvider | undefined {
  const normalizedProviderId = normalizeValue(providerId)
  if (!normalizedProviderId) return undefined
  const provider = providers.find(item => item.id === normalizedProviderId)
  if (!provider) return undefined
  if (!allowInactive && !provider.isActive) return undefined
  return provider
}

function parseDefaultModelConfig(value?: string | null): { providerId?: string; modelName?: string } {
  const normalized = normalizeValue(value)
  if (!normalized) return {}

  const separatorIndex = normalized.indexOf(':')
  if (separatorIndex <= 0 || separatorIndex >= normalized.length - 1) {
    return { modelName: normalized }
  }

  return {
    providerId: normalizeValue(normalized.slice(0, separatorIndex)),
    modelName: normalizeValue(normalized.slice(separatorIndex + 1))
  }
}

function resolveConversationBinding(
  providers: AIProvider[],
  conversation?: Conversation
): ResolvedConversationModel | null {
  if (!conversation) return null

  const provider = findProviderById(providers, conversation.modelProvider)
  const modelName = normalizeValue(conversation.modelName)
  if (!provider) {
    if (normalizeValue(conversation.modelProvider)) {
      logger.warn(TAG, `Conversation ${conversation.id} model provider is unavailable: ${conversation.modelProvider}`)
    }
    return null
  }

  if (modelName && hasProviderModel(provider, modelName)) {
    return { provider, modelName, source: 'conversation' }
  }

  const fallbackModel = getFirstProviderModel(provider)
  if (fallbackModel && !modelName) {
    return { provider, modelName: fallbackModel, source: 'conversation' }
  }

  if (modelName) {
    logger.warn(TAG, `Conversation ${conversation.id} model is unavailable: ${conversation.modelProvider}/${modelName}`)
  }
  return null
}

function resolveConfiguredDefaultModelFromProviders(providers: AIProvider[]): ResolvedConversationModel | null {
  const defaultModelValue = normalizeValue(getConfig('defaultModel'))
  const defaultProviderId = normalizeValue(getConfig('defaultProvider'))
  const parsed = parseDefaultModelConfig(defaultModelValue)
  const preferredProviderId = parsed.providerId || defaultProviderId
  const preferredModelName = parsed.modelName

  if (preferredProviderId) {
    const provider = findProviderById(providers, preferredProviderId)
    if (!provider) {
      logger.warn(TAG, `Configured default provider is unavailable: ${preferredProviderId}`)
    } else if (preferredModelName && hasProviderModel(provider, preferredModelName)) {
      return { provider, modelName: preferredModelName, source: 'config' }
    } else {
      if (preferredModelName) {
        logger.warn(TAG, `Configured default model is unavailable: ${preferredProviderId}/${preferredModelName}`)
      }
      const fallbackModel = getFirstProviderModel(provider)
      if (fallbackModel) {
        return { provider, modelName: fallbackModel, source: 'config' }
      }
    }
  }

  if (preferredModelName) {
    const matchedProviders = providers.filter(item => item.isActive && hasProviderModel(item, preferredModelName))
    if (matchedProviders.length === 1) {
      return { provider: matchedProviders[0], modelName: preferredModelName, source: 'config' }
    }
    if (matchedProviders.length > 1) {
      logger.warn(TAG, `Configured default model matches multiple providers: ${preferredModelName}`)
    } else {
      logger.warn(TAG, `Configured default model is unavailable: ${preferredModelName}`)
    }
  }

  return null
}

function resolveExplicitSelection(
  providers: AIProvider[],
  conversation: Conversation | undefined,
  providerId?: string,
  model?: string
): ResolvedConversationModel | null {
  const normalizedProviderId = normalizeValue(providerId)
  const normalizedModel = normalizeValue(model)
  if (!normalizedProviderId && !normalizedModel) return null

  if (normalizedProviderId) {
    const provider = findProviderById(providers, normalizedProviderId, true)
    if (!provider) {
      logger.warn(TAG, `Explicit provider is unavailable: ${normalizedProviderId}`)
      return null
    }

    if (normalizedModel) {
      return { provider, modelName: normalizedModel, source: 'explicit' }
    }

    if (conversation?.modelProvider === provider.id && hasProviderModel(provider, conversation.modelName)) {
      return { provider, modelName: normalizeValue(conversation.modelName), source: 'explicit' }
    }

    const configured = resolveConfiguredDefaultModelFromProviders(providers)
    if (configured && configured.provider.id === provider.id) {
      return { provider, modelName: configured.modelName, source: 'explicit' }
    }

    return { provider, modelName: getFirstProviderModel(provider) || FALLBACK_MODEL, source: 'explicit' }
  }

  if (conversation?.modelProvider) {
    const conversationProvider = findProviderById(providers, conversation.modelProvider)
    if (conversationProvider && hasProviderModel(conversationProvider, normalizedModel)) {
      return { provider: conversationProvider, modelName: normalizedModel, source: 'explicit' }
    }
  }

  const configured = resolveConfiguredDefaultModelFromProviders(providers)
  if (configured && configured.modelName === normalizedModel) {
    return { provider: configured.provider, modelName: normalizedModel, source: 'explicit' }
  }

  const matchedProviders = providers.filter(item => item.isActive && hasProviderModel(item, normalizedModel))
  if (matchedProviders.length === 1) {
    return { provider: matchedProviders[0], modelName: normalizedModel, source: 'explicit' }
  }

  if (matchedProviders.length > 1) {
    logger.warn(TAG, `Explicit model matches multiple providers: ${normalizedModel}`)
  }

  const activeProvider = providers.find(item => item.isActive)
  if (!activeProvider) return null
  return { provider: activeProvider, modelName: normalizedModel, source: 'explicit' }
}

function resolveActiveFallbackModel(providers: AIProvider[]): ResolvedConversationModel | null {
  const provider = providers.find(item => item.isActive)
  if (!provider) return null
  return {
    provider,
    modelName: getFirstProviderModel(provider) || FALLBACK_MODEL,
    source: 'active'
  }
}

export function resolveConfiguredDefaultModel(): ResolvedConversationModel | null {
  return resolveConfiguredDefaultModelFromProviders(listProviders())
}

export function resolveConversationModel(options: ResolveConversationModelOptions = {}): ResolvedConversationModel | null {
  const providers = listProviders()
  const conversation = options.conversationId
    ? ConversationRepo.getById(options.conversationId)
    : undefined

  return resolveExplicitSelection(providers, conversation, options.providerId, options.model)
    || resolveConversationBinding(providers, conversation)
    || resolveConfiguredDefaultModelFromProviders(providers)
    || resolveActiveFallbackModel(providers)
}

export function buildConversationDefaultModelFields(): Pick<Conversation, 'modelProvider' | 'modelName'> {
  const resolved = resolveConfiguredDefaultModel() || resolveActiveFallbackModel(listProviders())
  if (!resolved) return {}
  return {
    modelProvider: resolved.provider.id,
    modelName: resolved.modelName
  }
}

export function persistConversationResolvedModel(
  conversationId: string,
  resolvedModel: Pick<ResolvedConversationModel, 'provider' | 'modelName'>
): void {
  const conversation = ConversationRepo.getById(conversationId)
  if (!conversation) return

  if (conversation.modelProvider === resolvedModel.provider.id && conversation.modelName === resolvedModel.modelName) {
    return
  }

  ConversationRepo.update(conversationId, {
    modelProvider: resolvedModel.provider.id,
    modelName: resolvedModel.modelName
  })
}
