import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useIpc } from './useIpc'
import type { AppConfig } from '../../shared/types'

type Theme = AppConfig['theme']

/**
 * Composable for theme management.
 *
 * Supports light, dark, and system-follow modes. The chosen preference
 * is persisted to the config store via the IPC bridge.
 */
export function useTheme() {
  const api = useIpc()

  const theme = ref<Theme>('system')

  /** Resolved dark-mode flag (accounts for 'system' preference) */
  const isDark = computed<boolean>(() => {
    if (theme.value === 'dark') return true
    if (theme.value === 'light') return false
    // 'system' -- fall back to OS preference
    return typeof window !== 'undefined'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false
  })

  /** MediaQueryList for watching OS-level dark-mode changes */
  let mediaQuery: MediaQueryList | null = null

  /** Handler for OS dark-mode changes when theme === 'system' */
  function onSystemChange(): void {
    if (theme.value === 'system') {
      applyToDocument()
    }
  }

  /** Apply the resolved theme to the document root */
  function applyToDocument(): void {
    const resolved = isDark.value ? 'dark' : 'light'
    document.documentElement.dataset.theme = resolved
  }

  /** Persist and apply a new theme */
  async function setTheme(newTheme: Theme): Promise<void> {
    theme.value = newTheme
    applyToDocument()
    await api.configSet('theme', newTheme)
  }

  /** Toggle between light and dark (skips system) */
  async function toggleTheme(): Promise<void> {
    const next: Theme = isDark.value ? 'light' : 'dark'
    await setTheme(next)
  }

  onMounted(async () => {
    // Load persisted theme preference
    try {
      const saved = await api.configGet('theme')
      if (saved) {
        theme.value = saved
      }
    } catch {
      // Use default 'system' if config not available yet
    }

    applyToDocument()

    // Watch OS-level changes
    mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
    mediaQuery.addEventListener('change', onSystemChange)
  })

  onUnmounted(() => {
    mediaQuery?.removeEventListener('change', onSystemChange)
    mediaQuery = null
  })

  return {
    theme,
    isDark,
    setTheme,
    toggleTheme
  }
}
