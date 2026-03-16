export function filePathToUrl(filePath: string): string {
  const normalized = filePath.replace(/\\/g, '/')
  const segments = normalized.split('/').filter((segment, index) => !(index === 0 && segment === ''))

  if (segments.length > 0 && /^[A-Za-z]:$/.test(segments[0])) {
    const [drive, ...rest] = segments
    return `file:///${drive}/${rest.map(segment => encodeURIComponent(segment)).join('/')}`
  }

  return `file:///${segments.map(segment => encodeURIComponent(segment)).join('/')}`
}
