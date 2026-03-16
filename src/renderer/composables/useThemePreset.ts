import { THEME_PRESETS, THEME_PRESET_CSS_VARIABLES } from '../../shared/constants/themes'

const DEFAULT_THEME_PRESET_ID = 'default'

function resolvePresetId(presetId?: string | null): string {
  return THEME_PRESETS.some((preset) => preset.id === presetId) ? String(presetId) : DEFAULT_THEME_PRESET_ID
}

function getPresetById(presetId?: string | null) {
  const resolvedId = resolvePresetId(presetId)
  return THEME_PRESETS.find((preset) => preset.id === resolvedId) ?? THEME_PRESETS[0]
}

/**
 * Composable for managing theme preset colors.
 *
 * Theme presets override the base CSS variables (--color-primary, --color-bg, etc.)
 * while the light/dark mode toggle continues to control the data-theme attribute.
 * Each preset provides both light and dark color sets, and the correct set is
 * applied based on the current resolved mode.
 */
export function useThemePreset() {
  /**
   * Apply a theme preset by ID.
   * Reads the current data-theme attribute to determine light/dark mode,
   * then sets the corresponding CSS custom properties on :root.
   */
  function applyPreset(presetId: string) {
    const preset = getPresetById(presetId)
    if (!preset) return

    // Determine current mode (light/dark)
    const root = document.documentElement
    const isDark = root.getAttribute('data-theme') === 'dark'
    const colors = isDark ? preset.colors.dark : preset.colors.light

    root.dataset.themePreset = preset.id

    for (const key of THEME_PRESET_CSS_VARIABLES) {
      root.style.removeProperty(key)
    }

    for (const [key, value] of Object.entries(colors)) {
      root.style.setProperty(key, value)
    }
  }

  function applyCurrentPreset() {
    applyPreset(getCurrentPresetId())
  }

  /**
   * Get the currently persisted preset ID.
   * Returns 'default' as the fallback value.
   */
  function getCurrentPresetId(): string {
    return resolvePresetId(document.documentElement.dataset.themePreset)
  }

  /**
   * Remove all custom CSS properties set by a theme preset,
   * allowing the base stylesheet defaults to take over again.
   */
  function clearPreset() {
    const root = document.documentElement
    for (const key of THEME_PRESET_CSS_VARIABLES) {
      root.style.removeProperty(key)
    }

    delete root.dataset.themePreset
  }

  return { applyPreset, applyCurrentPreset, getCurrentPresetId, clearPreset, presets: THEME_PRESETS }
}
