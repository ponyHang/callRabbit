const IMAGE_MODEL_HINTS = [
  'image',
  'imagine',
  'dall',
  'flux',
  'sdxl',
  'stable-diffusion',
  'stable_diffusion',
  'paint',
  'seedream',
  'jimeng',
  'wanx',
  'cogview',
  'kolors',
  'midjourney',
  'recraft',
  'ideogram',
  'imagen',
  'grok-imagine',
  'photon'
]

export function looksLikeImageModel(modelName: string | null | undefined): boolean {
  const normalized = String(modelName || '').trim().toLowerCase()
  if (!normalized) return false
  return IMAGE_MODEL_HINTS.some(hint => normalized.includes(hint))
}
