/**
 * Theme Presets
 *
 * Each theme preset defines a complete set of CSS variable overrides
 * for both light and dark modes.
 */

export interface ThemePreset {
  id: string
  name: string
  description: string
  colors: {
    light: Record<string, string>
    dark: Record<string, string>
  }
}

type ThemeMode = 'light' | 'dark'

type ThemeBaseColors = {
  '--color-bg': string
  '--color-bg-secondary': string
  '--color-bg-tertiary': string
  '--color-text': string
  '--color-text-secondary': string
  '--color-text-muted': string
  '--color-border': string
  '--color-primary': string
  '--color-primary-hover': string
  '--color-primary-light': string
  '--color-success'?: string
  '--color-warning'?: string
  '--color-danger'?: string
}

const DEFAULT_SEMANTIC_COLORS: Record<ThemeMode, Pick<ThemeBaseColors, '--color-success' | '--color-warning' | '--color-danger'>> = {
  light: {
    '--color-success': '#23a972',
    '--color-warning': '#cf973f',
    '--color-danger': '#d76a72'
  },
  dark: {
    '--color-success': '#3ac188',
    '--color-warning': '#e0ab55',
    '--color-danger': '#ef8d93'
  }
}

function normalizeHex(hex: string): string {
  const value = hex.trim()
  if (!value.startsWith('#')) return value

  if (value.length === 4) {
    return `#${value[1]}${value[1]}${value[2]}${value[2]}${value[3]}${value[3]}`.toLowerCase()
  }

  return value.toLowerCase()
}

function hexToRgb(hex: string): [number, number, number] {
  const normalized = normalizeHex(hex)
  const value = normalized.startsWith('#') ? normalized.slice(1) : normalized

  if (value.length !== 6) {
    throw new Error(`Unsupported color value: ${hex}`)
  }

  return [
    Number.parseInt(value.slice(0, 2), 16),
    Number.parseInt(value.slice(2, 4), 16),
    Number.parseInt(value.slice(4, 6), 16)
  ]
}

function rgbToHex(rgb: [number, number, number]): string {
  return `#${rgb.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`
}

function mixHex(colorA: string, colorB: string, weightB: number): string {
  const [redA, greenA, blueA] = hexToRgb(colorA)
  const [redB, greenB, blueB] = hexToRgb(colorB)
  const weight = Math.min(1, Math.max(0, weightB))

  return rgbToHex([
    Math.round(redA * (1 - weight) + redB * weight),
    Math.round(greenA * (1 - weight) + greenB * weight),
    Math.round(blueA * (1 - weight) + blueB * weight)
  ])
}

function rgba(hex: string, alpha: number): string {
  const [red, green, blue] = hexToRgb(hex)
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`
}

function rgbValue(hex: string): string {
  const [red, green, blue] = hexToRgb(hex)
  return `${red} ${green} ${blue}`
}

function buildThemeColors(mode: ThemeMode, baseColors: ThemeBaseColors): Record<string, string> {
  const semanticColors = {
    ...DEFAULT_SEMANTIC_COLORS[mode],
    ...baseColors
  }
  const surfaceBase = mixHex(baseColors['--color-bg'], baseColors['--color-bg-secondary'], mode === 'dark' ? 0.22 : 0.32)
  const surfaceTint = mixHex(baseColors['--color-bg-secondary'], baseColors['--color-primary-light'], mode === 'dark' ? 0.16 : 0.22)

  return {
    ...semanticColors,
    '--color-primary-rgb': rgbValue(baseColors['--color-primary']),
    '--color-shadow-rgb': rgbValue(mode === 'dark' ? baseColors['--color-bg'] : baseColors['--color-text']),
    '--color-overlay': mode === 'dark'
      ? rgba(baseColors['--color-bg'], 0.74)
      : rgba(baseColors['--color-text'], 0.56),
    '--surface-base': surfaceBase,
    '--surface-muted': rgba(surfaceTint, mode === 'dark' ? 0.9 : 0.84),
    '--surface-elevated': rgba(mixHex(baseColors['--color-bg-secondary'], surfaceTint, mode === 'dark' ? 0.3 : 0.26), mode === 'dark' ? 0.95 : 0.97),
    '--surface-glass': `linear-gradient(180deg, ${rgba(surfaceTint, mode === 'dark' ? 0.94 : 0.92)} 0%, ${rgba(surfaceBase, mode === 'dark' ? 0.88 : 0.84)} 56%, ${rgba(baseColors['--color-bg'], mode === 'dark' ? 0.86 : 0.8)} 100%)`,
    '--border-soft': rgba(baseColors['--color-text-muted'], mode === 'dark' ? 0.28 : 0.2),
    '--border-strong': rgba(baseColors['--color-text-muted'], mode === 'dark' ? 0.36 : 0.28)
  }
}

function createPresetColors(light: ThemeBaseColors, dark: ThemeBaseColors): ThemePreset['colors'] {
  return {
    light: buildThemeColors('light', light),
    dark: buildThemeColors('dark', dark)
  }
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'default',
    name: 'QQ 蓝',
    description: '清透明亮的 QQ 风格蓝，作为默认主题',
    colors: createPresetColors(
      {
        '--color-bg': '#eef4ff',
        '--color-bg-secondary': '#ffffff',
        '--color-bg-tertiary': '#e4edff',
        '--color-text': '#15233c',
        '--color-text-secondary': '#52647d',
        '--color-text-muted': '#8697af',
        '--color-border': '#d6e3f7',
        '--color-primary': '#4c84ff',
        '--color-primary-hover': '#386ce8',
        '--color-primary-light': '#e8f0ff'
      },
      {
        '--color-bg': '#0d1626',
        '--color-bg-secondary': '#122033',
        '--color-bg-tertiary': '#182943',
        '--color-text': '#e8f1ff',
        '--color-text-secondary': '#a4b7d3',
        '--color-text-muted': '#6f839f',
        '--color-border': '#273955',
        '--color-primary': '#70a3ff',
        '--color-primary-hover': '#5a91ff',
        '--color-primary-light': '#162c4b'
      }
    )
  },
  {
    id: 'ocean',
    name: '雾海蓝',
    description: '偏灰蓝的冷静科技感',
    colors: createPresetColors(
      {
        '--color-bg': '#f5f8fb',
        '--color-bg-secondary': '#ffffff',
        '--color-bg-tertiary': '#edf3f8',
        '--color-text': '#172433',
        '--color-text-secondary': '#5a6b7d',
        '--color-text-muted': '#8d9eb0',
        '--color-border': '#d9e3eb',
        '--color-primary': '#6ea4cf',
        '--color-primary-hover': '#4b88b7',
        '--color-primary-light': '#eaf3fb'
      },
      {
        '--color-bg': '#0f1821',
        '--color-bg-secondary': '#14202c',
        '--color-bg-tertiary': '#1b2937',
        '--color-text': '#e4edf6',
        '--color-text-secondary': '#9fb0c1',
        '--color-text-muted': '#718294',
        '--color-border': '#293847',
        '--color-primary': '#84b8e2',
        '--color-primary-hover': '#6aa6d8',
        '--color-primary-light': '#172839'
      }
    )
  },
  {
    id: 'forest',
    name: '森氧绿',
    description: '柔和尾草绿，舒展耐看',
    colors: createPresetColors(
      {
        '--color-bg': '#f6f8f4',
        '--color-bg-secondary': '#ffffff',
        '--color-bg-tertiary': '#eef3eb',
        '--color-text': '#1d251d',
        '--color-text-secondary': '#596957',
        '--color-text-muted': '#8e9b8d',
        '--color-border': '#dbe4d8',
        '--color-primary': '#7aa675',
        '--color-primary-hover': '#588758',
        '--color-primary-light': '#edf5ea'
      },
      {
        '--color-bg': '#111811',
        '--color-bg-secondary': '#162017',
        '--color-bg-tertiary': '#1f2c21',
        '--color-text': '#e7eee5',
        '--color-text-secondary': '#a7b6a4',
        '--color-text-muted': '#748671',
        '--color-border': '#2c392d',
        '--color-primary': '#8cc487',
        '--color-primary-hover': '#74b66f',
        '--color-primary-light': '#1b2e1c'
      }
    )
  },
  {
    id: 'sunset',
    name: '琥珀暮色',
    description: '暖金与奶油白的柔和组合',
    colors: createPresetColors(
      {
        '--color-bg': '#fbf7f2',
        '--color-bg-secondary': '#ffffff',
        '--color-bg-tertiary': '#f5ede4',
        '--color-text': '#2b2218',
        '--color-text-secondary': '#7a6652',
        '--color-text-muted': '#ab937c',
        '--color-border': '#ead9c7',
        '--color-primary': '#d09a62',
        '--color-primary-hover': '#b7814d',
        '--color-primary-light': '#f8efe4'
      },
      {
        '--color-bg': '#18120d',
        '--color-bg-secondary': '#201913',
        '--color-bg-tertiary': '#2b2119',
        '--color-text': '#f3e7d8',
        '--color-text-secondary': '#c3ab93',
        '--color-text-muted': '#8e755d',
        '--color-border': '#3a2d21',
        '--color-primary': '#e1ab73',
        '--color-primary-hover': '#d29a62',
        '--color-primary-light': '#2d2016'
      }
    )
  },
  {
    id: 'rose',
    name: '云樱粉',
    description: '低饱和樱粉，柔和不甜腻',
    colors: createPresetColors(
      {
        '--color-bg': '#fbf6f7',
        '--color-bg-secondary': '#ffffff',
        '--color-bg-tertiary': '#f6eaed',
        '--color-text': '#2a1e22',
        '--color-text-secondary': '#7b6269',
        '--color-text-muted': '#aa8d96',
        '--color-border': '#ead8dd',
        '--color-primary': '#d08ca1',
        '--color-primary-hover': '#b86f86',
        '--color-primary-light': '#f8edf1'
      },
      {
        '--color-bg': '#181214',
        '--color-bg-secondary': '#20181b',
        '--color-bg-tertiary': '#2b2025',
        '--color-text': '#f2e4e8',
        '--color-text-secondary': '#c1a5ae',
        '--color-text-muted': '#8d727c',
        '--color-border': '#392a31',
        '--color-primary': '#e0a7b8',
        '--color-primary-hover': '#cf8ba2',
        '--color-primary-light': '#2c1f25'
      }
    )
  },
  {
    id: 'midnight',
    name: '夜幕紫',
    description: '偏灰紫的静谧夜色质感',
    colors: createPresetColors(
      {
        '--color-bg': '#f6f7fb',
        '--color-bg-secondary': '#ffffff',
        '--color-bg-tertiary': '#eceff7',
        '--color-text': '#1c2233',
        '--color-text-secondary': '#5d667d',
        '--color-text-muted': '#9099b0',
        '--color-border': '#dbe0ec',
        '--color-primary': '#7d89d8',
        '--color-primary-hover': '#616fc1',
        '--color-primary-light': '#edf0ff'
      },
      {
        '--color-bg': '#11131c',
        '--color-bg-secondary': '#161a25',
        '--color-bg-tertiary': '#202535',
        '--color-text': '#e7eaf6',
        '--color-text-secondary': '#a5aec6',
        '--color-text-muted': '#757f96',
        '--color-border': '#2a3144',
        '--color-primary': '#98a5f0',
        '--color-primary-hover': '#7f8ee2',
        '--color-primary-light': '#1c2236'
      }
    )
  },
  {
    id: 'minimal',
    name: '月岩灰',
    description: '带一点暖意的高级中性色',
    colors: createPresetColors(
      {
        '--color-bg': '#f7f7f6',
        '--color-bg-secondary': '#ffffff',
        '--color-bg-tertiary': '#efefed',
        '--color-text': '#232524',
        '--color-text-secondary': '#616662',
        '--color-text-muted': '#949995',
        '--color-border': '#dedfdb',
        '--color-primary': '#8b948f',
        '--color-primary-hover': '#717975',
        '--color-primary-light': '#eff1ef'
      },
      {
        '--color-bg': '#131413',
        '--color-bg-secondary': '#181a18',
        '--color-bg-tertiary': '#202320',
        '--color-text': '#e8e9e7',
        '--color-text-secondary': '#a7aba7',
        '--color-text-muted': '#787d78',
        '--color-border': '#2c302d',
        '--color-primary': '#b7beb9',
        '--color-primary-hover': '#d1d6d2',
        '--color-primary-light': '#202420'
      }
    )
  },
  {
    id: 'cyber',
    name: '冰川青',
    description: '清透青蓝，带一点未来感',
    colors: createPresetColors(
      {
        '--color-bg': '#f3faf8',
        '--color-bg-secondary': '#ffffff',
        '--color-bg-tertiary': '#e8f5f1',
        '--color-text': '#162722',
        '--color-text-secondary': '#53736b',
        '--color-text-muted': '#86a39a',
        '--color-border': '#d3e6e0',
        '--color-primary': '#57bca2',
        '--color-primary-hover': '#339d84',
        '--color-primary-light': '#e8f7f3'
      },
      {
        '--color-bg': '#0f1715',
        '--color-bg-secondary': '#141e1b',
        '--color-bg-tertiary': '#1b2824',
        '--color-text': '#e2f0ec',
        '--color-text-secondary': '#9eb8b0',
        '--color-text-muted': '#708982',
        '--color-border': '#293933',
        '--color-primary': '#73d6bd',
        '--color-primary-hover': '#55c7aa',
        '--color-primary-light': '#173129'
      }
    )
  }
]

export const THEME_PRESET_CSS_VARIABLES = Array.from(
  new Set(
    THEME_PRESETS.flatMap((preset) => [
      ...Object.keys(preset.colors.light),
      ...Object.keys(preset.colors.dark)
    ])
  )
)
