import fs from 'fs'
import path from 'path'

const DEFAULT_BRANCHES = ['main', 'master']
const TEXT_FILE_EXTENSIONS = new Set([
  '.md', '.mdx', '.txt', '.json', '.yaml', '.yml', '.toml', '.ini', '.cfg', '.conf',
  '.js', '.jsx', '.ts', '.tsx', '.mts', '.cts', '.mjs', '.cjs', '.py', '.rb', '.go',
  '.rs', '.java', '.kt', '.swift', '.php', '.sh', '.ps1', '.bat', '.cmd', '.html',
  '.css', '.scss', '.sass', '.less', '.xml', '.csv', '.tsv', '.sql', '.prompt'
])
const TEXT_FILE_NAMES = new Set(['README', 'README.md', 'SKILL.md', 'AGENT.md', 'LICENSE'])
const GITHUB_API_HEADERS = {
  Accept: 'application/vnd.github+json',
  'User-Agent': 'GoRabbit'
}
const GITHUB_DIRECTORY_MAX_FILES = 80
const GITHUB_DIRECTORY_MAX_FILE_SIZE = 512 * 1024

export interface ResolvedRemoteManifest {
  content: string
  resolvedUrl: string
  attemptedUrls: string[]
}

export interface GitHubManifestLocation {
  owner: string
  repo: string
  ref: string
  manifestPath: string
  directoryPath: string
}

export interface GitHubDirectorySyncResult {
  downloadedFiles: string[]
  skippedFiles: string[]
}

interface GitHubRepositorySource {
  owner: string
  repo: string
  ref: string | null
  basePath: string
}

interface GitHubContentEntry {
  type: 'file' | 'dir' | 'symlink' | 'submodule'
  name: string
  path: string
  size?: number
  download_url?: string | null
}

interface GitHubTreeEntry {
  path: string
  type: 'blob' | 'tree' | 'commit'
}

function normalizeGitHubSourceInput(source: string): string {
  const trimmed = source.trim()
  if (!trimmed) return ''

  const sshMatch = trimmed.match(/^git@github\.com:([^/]+)\/(.+?)(?:\.git)?$/i)
  if (sshMatch) {
    return `https://github.com/${sshMatch[1]}/${sshMatch[2].replace(/\.git$/i, '')}`
  }

  const withoutGitPrefix = trimmed.replace(/^git\+/, '')

  try {
    const url = new URL(withoutGitPrefix)
    if (/(^|\.)github\.com$/i.test(url.hostname)) {
      url.pathname = url.pathname.replace(/\.git$/i, '')
      url.search = ''
      url.hash = ''
      return url.toString().replace(/\/$/, '')
    }

    if (/(^|\.)raw\.githubusercontent\.com$/i.test(url.hostname)) {
      url.search = ''
      url.hash = ''
      return url.toString()
    }
  } catch {
    // Ignore URL parse failures and fall back to the raw value.
  }

  return withoutGitPrefix.replace(/\.git$/i, '')
}

function normalizeManifestBasePath(pathname: string, manifestName: string): string {
  const trimmed = pathname.replace(/^\/+/, '').replace(/\/+$/g, '')
  if (!trimmed) return ''

  const upperManifestName = manifestName.toUpperCase()
  const upperTrimmed = trimmed.toUpperCase()
  if (upperTrimmed === upperManifestName) {
    return ''
  }

  if (upperTrimmed.endsWith(`/${upperManifestName}`)) {
    return trimmed.slice(0, -(manifestName.length + 1))
  }

  return trimmed
}

function parseGitHubRepositorySource(source: string, manifestName: string): GitHubRepositorySource | null {
  const trimmed = normalizeGitHubSourceInput(source)
  if (!trimmed) return null

  if (/^[\w.-]+\/[\w.-]+(?:\/.+)?$/i.test(trimmed) && !trimmed.startsWith('http')) {
    const [owner, repoRaw, ...rest] = trimmed.split('/').filter(Boolean)
    if (!owner || !repoRaw) return null
    return {
      owner,
      repo: repoRaw.replace(/\.git$/i, ''),
      ref: null,
      basePath: normalizeManifestBasePath(rest.join('/'), manifestName)
    }
  }

  try {
    const url = new URL(trimmed)
    const parts = url.pathname.split('/').filter(Boolean)

    if (/(^|\.)raw\.githubusercontent\.com$/i.test(url.hostname)) {
      if (parts.length < 4) return null
      const [owner, repoRaw, ref, ...rest] = parts
      return {
        owner,
        repo: repoRaw.replace(/\.git$/i, ''),
        ref,
        basePath: normalizeManifestBasePath(rest.join('/'), manifestName)
      }
    }

    if (!/(^|\.)github\.com$/i.test(url.hostname) || parts.length < 2) {
      return null
    }

    const [owner, repoRaw, mode, ref, ...rest] = parts
    const repo = repoRaw.replace(/\.git$/i, '')
    if (!mode) {
      return { owner, repo, ref: null, basePath: '' }
    }

    if ((mode === 'tree' || mode === 'blob' || mode === 'raw') && ref) {
      return {
        owner,
        repo,
        ref,
        basePath: normalizeManifestBasePath(rest.join('/'), manifestName)
      }
    }

    return null
  } catch {
    return null
  }
}

async function fetchGitHubRepositoryDefaultBranch(owner: string, repo: string): Promise<string | null> {
  const response = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
    headers: GITHUB_API_HEADERS,
    signal: AbortSignal.timeout(12_000)
  })
  if (!response.ok) {
    return null
  }

  const payload = await response.json()
  const defaultBranch = typeof payload?.default_branch === 'string' ? payload.default_branch.trim() : ''
  return defaultBranch || null
}

async function resolveGitHubRefCandidates(owner: string, repo: string, explicitRef: string | null): Promise<string[]> {
  if (explicitRef) return [explicitRef]

  const refs = new Set<string>()
  try {
    const defaultBranch = await fetchGitHubRepositoryDefaultBranch(owner, repo)
    if (defaultBranch) refs.add(defaultBranch)
  } catch {
    // Fall back to common branch names.
  }

  DEFAULT_BRANCHES.forEach(branch => refs.add(branch))
  return Array.from(refs).filter(Boolean)
}

async function fetchGitHubTreeEntries(owner: string, repo: string, ref: string): Promise<GitHubTreeEntry[]> {
  const response = await fetch(
    `https://api.github.com/repos/${owner}/${repo}/git/trees/${encodeURIComponent(ref)}?recursive=1`,
    {
      headers: GITHUB_API_HEADERS,
      signal: AbortSignal.timeout(20_000)
    }
  )
  if (!response.ok) {
    throw new Error(`GitHub tree API returned HTTP ${response.status}`)
  }

  const payload = await response.json()
  return Array.isArray(payload?.tree) ? payload.tree as GitHubTreeEntry[] : []
}

export function sanitizePackageId(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[\\/]+/g, '-')
    .replace(/[^a-z0-9\u4e00-\u9fff_-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-|-$/g, '') || `package-${Date.now()}`
}

export function derivePackageSeedFromSource(source: string): string {
  const trimmed = normalizeGitHubSourceInput(source).trim().replace(/\/+$/g, '')
  if (!trimmed) return 'remote-package'

  if (/^[\w.-]+\/[\w.-]+(?:\/.+)?$/i.test(trimmed) && !trimmed.startsWith('http')) {
    const parts = trimmed.split('/').filter(Boolean)
    if (parts.length >= 2) {
      return parts[parts.length - 1].replace(/\.md$/i, '') || parts[1]
    }
  }

  try {
    const url = new URL(trimmed)
    const parts = url.pathname.split('/').filter(Boolean)
    const lastPart = parts[parts.length - 1] || ''
    const last = /^(skill|agent)\.md$/i.test(lastPart)
      ? parts[parts.length - 2] || parts[1] || url.hostname
      : lastPart || parts[parts.length - 2] || url.hostname
    return last.replace(/\.md$/i, '') || 'remote-package'
  } catch {
    const parts = trimmed.split('/').filter(Boolean)
    return (parts[parts.length - 1] || 'remote-package').replace(/\.md$/i, '')
  }
}

export function buildManifestSourceCandidates(source: string, manifestName: string): string[] {
  const trimmed = normalizeGitHubSourceInput(source).trim()
  if (!trimmed) return []

  const normalizedManifestName = manifestName.toUpperCase()
  const candidates = new Set<string>()
  const addCandidate = (url?: string) => {
    if (!url) return
    candidates.add(url.trim())
  }

  const appendManifestIfNeeded = (basePath: string) => {
    const normalized = basePath.replace(/\/+$/g, '')
    if (!normalized) return manifestName
    if (normalized.toUpperCase().endsWith(`/${normalizedManifestName}`) || normalized.toUpperCase().endsWith(normalizedManifestName)) {
      return normalized
    }
    return `${normalized}/${manifestName}`
  }

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed)
      const parts = url.pathname.split('/').filter(Boolean)
      const isGithubHost = /(^|\.)github\.com$/i.test(url.hostname)
      const isRawGithubHost = /(^|\.)raw\.githubusercontent\.com$/i.test(url.hostname)

      if (isRawGithubHost) {
        addCandidate(trimmed)
      } else if (isGithubHost && parts.length >= 2) {
        const [owner, repo, mode, branch, ...rest] = parts
        if ((mode === 'blob' || mode === 'raw') && branch) {
          addCandidate(`https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${rest.join('/')}`)
        }

        if (mode === 'tree' && branch) {
          addCandidate(`https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${appendManifestIfNeeded(rest.join('/'))}`)
        }

        DEFAULT_BRANCHES.forEach(candidateBranch => {
          const basePath = mode === 'tree' && branch ? rest.join('/') : ''
          addCandidate(`https://raw.githubusercontent.com/${owner}/${repo}/${candidateBranch}/${appendManifestIfNeeded(basePath)}`)
        })
      } else if (trimmed.toUpperCase().endsWith(normalizedManifestName)) {
        addCandidate(trimmed)
      }
    } catch {
      if (trimmed.toUpperCase().endsWith(normalizedManifestName)) {
        addCandidate(trimmed)
      }
    }
  }

  if (/^[\w.-]+\/[\w.-]+(?:\/.+)?$/i.test(trimmed) && !trimmed.startsWith('http')) {
    const [owner, repo, ...rest] = trimmed.split('/').filter(Boolean)
    const basePath = rest.join('/')
    DEFAULT_BRANCHES.forEach(branch => {
      addCandidate(`https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${appendManifestIfNeeded(basePath)}`)
    })
  }

  return Array.from(candidates)
}

export function resolveLocalSourcePath(source: string): string | null {
  const trimmed = source.trim()
  if (!trimmed) return null

  if (/^file:\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed)
      if (url.protocol !== 'file:') return null
      const pathname = decodeURIComponent(url.pathname)
      const normalizedPath = process.platform === 'win32'
        ? pathname.replace(/^\/([a-zA-Z]:)/, '$1').replace(/\//g, '\\')
        : pathname
      return path.normalize(normalizedPath)
    } catch {
      return null
    }
  }

  if (/^https?:\/\//i.test(trimmed) || /^git@/i.test(trimmed)) {
    return null
  }

  const looksLikeWindowsDrivePath = /^[a-zA-Z]:[\\/]/.test(trimmed)
  const looksLikeUncPath = /^\\\\/.test(trimmed)
  const looksLikeRelativePath = /^\.{1,2}[\\/]/.test(trimmed)
  const looksLikeUnixAbsolutePath = trimmed.startsWith('/') && !/^[\w.-]+\/[\w.-]+(?:\/.+)?$/i.test(trimmed)
  const containsBackslash = trimmed.includes('\\')

  if (
    looksLikeWindowsDrivePath
    || looksLikeUncPath
    || looksLikeRelativePath
    || looksLikeUnixAbsolutePath
    || containsBackslash
    || fs.existsSync(trimmed)
    || fs.existsSync(path.resolve(trimmed))
  ) {
    return path.resolve(trimmed)
  }

  return null
}

export async function fetchFirstAvailableManifest(source: string, manifestName: string): Promise<ResolvedRemoteManifest> {
  const attemptedUrls = buildManifestSourceCandidates(source, manifestName)
  if (attemptedUrls.length === 0) {
    throw new Error(`无法识别来源：${source}`)
  }

  const failures: string[] = []
  for (const candidate of attemptedUrls) {
    try {
      const response = await fetch(candidate, {
        signal: AbortSignal.timeout(15_000)
      })
      if (!response.ok) {
        failures.push(`${candidate} -> HTTP ${response.status}`)
        continue
      }

      const content = await response.text()
      if (!content.trim()) {
        failures.push(`${candidate} -> empty content`)
        continue
      }

      return {
        content,
        resolvedUrl: candidate,
        attemptedUrls
      }
    } catch (error: any) {
      failures.push(`${candidate} -> ${error?.message || 'unknown error'}`)
    }
  }

  throw new Error(
    `无法下载 ${manifestName}，已尝试 ${attemptedUrls.length} 个地址：${failures.slice(0, 3).join('；')}`
  )
}

function escapeGitHubPath(pathname: string): string {
  return pathname
    .split('/')
    .filter(Boolean)
    .map(segment => encodeURIComponent(segment))
    .join('/')
}

function normalizeManifestPath(pathname: string, manifestName: string): string | null {
  const trimmed = pathname.replace(/^\/+/, '').replace(/\/+$/g, '')
  if (!trimmed) return manifestName
  if (trimmed.toUpperCase().endsWith(`/${manifestName.toUpperCase()}`) || trimmed.toUpperCase() === manifestName.toUpperCase()) {
    return trimmed
  }
  return null
}

function parseGitHubManifestLocationFromUrl(urlString: string, manifestName: string): GitHubManifestLocation | null {
  try {
    const url = new URL(normalizeGitHubSourceInput(urlString))
    const parts = url.pathname.split('/').filter(Boolean)

    if (/(^|\.)raw\.githubusercontent\.com$/i.test(url.hostname)) {
      if (parts.length < 4) return null
      const [owner, repo, ref, ...rest] = parts
      const manifestPath = normalizeManifestPath(rest.join('/'), manifestName)
      if (!manifestPath) return null
      return {
        owner,
        repo,
        ref,
        manifestPath,
        directoryPath: manifestPath.split('/').slice(0, -1).join('/')
      }
    }

    if (!/(^|\.)github\.com$/i.test(url.hostname) || parts.length < 2) {
      return null
    }

    const [owner, repo, mode, ref, ...rest] = parts
    if (!owner || !repo) return null

    if (!mode) {
      return {
        owner,
        repo,
        ref: DEFAULT_BRANCHES[0],
        manifestPath: manifestName,
        directoryPath: ''
      }
    }

    if ((mode === 'blob' || mode === 'raw' || mode === 'tree') && ref) {
      const manifestPath = normalizeManifestPath(rest.join('/'), manifestName)
      if (!manifestPath) {
        if (mode !== 'tree') return null
        const directoryPath = rest.join('/')
        return {
          owner,
          repo,
          ref,
          manifestPath: directoryPath ? `${directoryPath}/${manifestName}` : manifestName,
          directoryPath
        }
      }

      return {
        owner,
        repo,
        ref,
        manifestPath,
        directoryPath: manifestPath.split('/').slice(0, -1).join('/')
      }
    }

    return null
  } catch {
    return null
  }
}

export async function findGitHubManifestLocations(source: string, manifestName: string): Promise<GitHubManifestLocation[]> {
  const repositorySource = parseGitHubRepositorySource(source, manifestName)
  if (!repositorySource) return []

  const refs = await resolveGitHubRefCandidates(repositorySource.owner, repositorySource.repo, repositorySource.ref)
  const manifestNameLower = manifestName.toLowerCase()
  const normalizedBasePath = repositorySource.basePath.replace(/^\/+/, '').replace(/\/+$/g, '')

  for (const ref of refs) {
    try {
      const treeEntries = await fetchGitHubTreeEntries(repositorySource.owner, repositorySource.repo, ref)
      const matches = treeEntries
        .filter(entry => entry.type === 'blob' && entry.path.split('/').pop()?.toLowerCase() === manifestNameLower)
        .filter(entry => !normalizedBasePath || entry.path === `${normalizedBasePath}/${manifestName}` || entry.path.startsWith(`${normalizedBasePath}/`))
        .map((entry) => {
          const directoryPath = path.posix.dirname(entry.path)
          return {
            owner: repositorySource.owner,
            repo: repositorySource.repo,
            ref,
            manifestPath: entry.path,
            directoryPath: directoryPath === '.' ? '' : directoryPath
          }
        })
        .sort((left, right) => left.manifestPath.localeCompare(right.manifestPath))

      if (matches.length > 0) {
        return matches
      }
    } catch {
      // Try the next candidate branch.
    }
  }

  return []
}

export function resolveGitHubManifestLocation(
  source: string,
  resolvedUrl: string,
  manifestName: string
): GitHubManifestLocation | null {
  return (
    parseGitHubManifestLocationFromUrl(resolvedUrl, manifestName)
    || parseGitHubManifestLocationFromUrl(source, manifestName)
  )
}

function shouldDownloadGitHubFile(fileName: string, size = 0): boolean {
  if (TEXT_FILE_NAMES.has(fileName)) return size <= GITHUB_DIRECTORY_MAX_FILE_SIZE
  const lowerName = fileName.toLowerCase()
  const extension = path.extname(lowerName)
  return TEXT_FILE_EXTENSIONS.has(extension) && size <= GITHUB_DIRECTORY_MAX_FILE_SIZE
}

function relativePathFromBase(fullPath: string, basePath: string): string {
  if (!basePath) return fullPath
  if (fullPath === basePath) return ''
  return fullPath.startsWith(`${basePath}/`) ? fullPath.slice(basePath.length + 1) : fullPath
}

async function fetchGitHubDirectoryEntries(
  location: GitHubManifestLocation,
  directoryPath: string
): Promise<GitHubContentEntry[]> {
  const encodedPath = escapeGitHubPath(directoryPath)
  const baseUrl = `https://api.github.com/repos/${location.owner}/${location.repo}/contents`
  const requestUrl = encodedPath
    ? `${baseUrl}/${encodedPath}?ref=${encodeURIComponent(location.ref)}`
    : `${baseUrl}?ref=${encodeURIComponent(location.ref)}`

  const response = await fetch(requestUrl, {
    headers: GITHUB_API_HEADERS,
    signal: AbortSignal.timeout(20_000)
  })
  if (!response.ok) {
    throw new Error(`GitHub API returned HTTP ${response.status}`)
  }

  const payload = await response.json()
  return Array.isArray(payload) ? payload as GitHubContentEntry[] : [payload as GitHubContentEntry]
}

export async function downloadGitHubDirectory(
  location: GitHubManifestLocation,
  targetDir: string
): Promise<GitHubDirectorySyncResult> {
  const downloadedFiles: string[] = []
  const skippedFiles: string[] = []

  const walk = async (directoryPath: string): Promise<void> => {
    const entries = await fetchGitHubDirectoryEntries(location, directoryPath)

    for (const entry of entries) {
      if (downloadedFiles.length >= GITHUB_DIRECTORY_MAX_FILES) {
        skippedFiles.push(`${entry.path} (file limit reached)`)
        continue
      }

      if (entry.type === 'dir') {
        await walk(entry.path)
        continue
      }

      if (entry.type !== 'file') {
        skippedFiles.push(`${entry.path} (unsupported type: ${entry.type})`)
        continue
      }

      if (!shouldDownloadGitHubFile(entry.name, entry.size ?? 0)) {
        skippedFiles.push(`${entry.path} (skipped by filter or size)`)
        continue
      }

      if (!entry.download_url) {
        skippedFiles.push(`${entry.path} (missing download URL)`)
        continue
      }

      const fileResponse = await fetch(entry.download_url, {
        headers: GITHUB_API_HEADERS,
        signal: AbortSignal.timeout(20_000)
      })
      if (!fileResponse.ok) {
        skippedFiles.push(`${entry.path} (HTTP ${fileResponse.status})`)
        continue
      }

      const fileContent = await fileResponse.text()
      const relativeFilePath = relativePathFromBase(entry.path, location.directoryPath) || entry.name
      const localFilePath = path.join(targetDir, relativeFilePath)
      fs.mkdirSync(path.dirname(localFilePath), { recursive: true })
      fs.writeFileSync(localFilePath, fileContent, 'utf-8')
      downloadedFiles.push(entry.path)
    }
  }

  await walk(location.directoryPath)
  return { downloadedFiles, skippedFiles }
}
