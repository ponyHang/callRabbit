import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import type { AppConfig } from '../../shared/types'

const api = (window as any).api

export const useAppStore = defineStore('app', () => {
  // State
  const theme = ref<'light' | 'dark' | 'system'>('system')
  const language = ref<'zh-CN' | 'en-US'>('zh-CN')
  const config = ref<AppConfig>({
    theme: 'system',
    themePreset: 'default',
    language: 'zh-CN',
    autoMemory: true,
    storageRootPath: '',
    defaultModel: '',
    defaultImageModel: '',
    brandName: 'GoRabbit',
    brandSubtitle: '你的本地助理',
    clockEnabled: true,
    clockStyle: 'digital',
    clockHourFormat: 'system',
    clockShowSeconds: true,
    clockShowDate: true,
    clockShowWeekday: true
  })

  // Apply theme to document element
  function applyTheme(newTheme: 'light' | 'dark' | 'system') {
    let resolvedTheme: 'light' | 'dark'
    if (newTheme === 'system') {
      resolvedTheme = window.matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light'
    } else {
      resolvedTheme = newTheme
    }
    document.documentElement.dataset.theme = resolvedTheme
    document.documentElement.style.removeProperty('color-scheme')
  }

  // Watch theme changes and apply
  watch(theme, (newTheme) => {
    applyTheme(newTheme)
  }, { immediate: true })

  // Listen for system theme changes when theme is 'system'
  if (typeof window !== 'undefined') {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      if (theme.value === 'system') {
        applyTheme('system')
      }
    })
  }

  // Actions
  async function loadConfig() {
    try {
      const allConfig = await api.configGetAll()
      if (allConfig) {
        config.value = { ...config.value, ...allConfig }
        theme.value = config.value.theme
        language.value = config.value.language
      }
    } catch (error) {
      console.error('Failed to load config:', error)
    }
  }

  async function setTheme(newTheme: 'light' | 'dark' | 'system') {
    theme.value = newTheme
    config.value.theme = newTheme
    try {
      await api.configSet('theme', newTheme)
    } catch (error) {
      console.error('Failed to save theme:', error)
    }
  }

  async function setLanguage(newLanguage: 'zh-CN' | 'en-US') {
    language.value = newLanguage
    config.value.language = newLanguage
    try {
      await api.configSet('language', newLanguage)
    } catch (error) {
      console.error('Failed to save language:', error)
    }
  }

  function toggleTheme() {
    const next = theme.value === 'light' ? 'dark'
      : theme.value === 'dark' ? 'system'
      : 'light'
    setTheme(next)
  }

  return {
    // State
    theme,
    language,
    config,
    // Actions
    loadConfig,
    setTheme,
    setLanguage,
    toggleTheme,
  }
})
