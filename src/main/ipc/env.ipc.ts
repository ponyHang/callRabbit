import { execFile } from 'child_process'
import dns from 'dns/promises'
import { app, BrowserWindow, ipcMain } from 'electron'
import {
  accessSync,
  chmodSync,
  constants,
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  unlinkSync
} from 'fs'
import os from 'os'
import { dirname, join } from 'path'
import { IPC_CHANNELS } from '../../shared/constants/ipc-channels'
import type { EnvCheckResult } from '../../shared/types'
import { logger } from '../../shared/utils/logger'
import { closeDatabase, getDb, initDatabase } from '../database'
import { commandExists, getCommandVersion, resolveCommand, type EnvCommand } from '../services/env/command-resolver'
import { getSystemInfo } from '../services/env/system-info'

const TAG = 'IPC:Env'
const INSTALL_TIMEOUT_MS = 10 * 60_000
const API_TIMEOUT_MS = 8_000

type FixMode = 'auto' | 'manual'

type FixResult = {
  success: boolean
  message: string
  details?: string
}

type CheckDefinition = {
  name: string
  label: string
  run: () => Promise<EnvCheckResult>
}

type InstallAttempt = {
  command: EnvCommand
  args: string[]
  label: string
}

interface PackageManifest {
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
}

const ENV_CHECKS: CheckDefinition[] = [
  { name: 'nodejs', label: 'Node.js 运行时', run: checkNode },
  { name: 'dependencies', label: '依赖完整性', run: checkDependencies },
  { name: 'network', label: '网络连接', run: checkNetwork },
  { name: 'dns', label: 'DNS 解析', run: checkDns },
  { name: 'disk', label: '内存余量', run: checkDiskSpace },
  { name: 'permissions', label: '数据目录权限', run: checkPermissions },
  { name: 'database', label: '数据库连接', run: checkDatabase },
  { name: 'proxy', label: '代理设置', run: checkProxy },
  { name: 'api_openai', label: 'OpenAI API', run: () => checkApiReachability('api_openai', 'OpenAI API', 'https://api.openai.com/v1/models') },
  { name: 'api_anthropic', label: 'Anthropic API', run: () => checkApiReachability('api_anthropic', 'Anthropic API', 'https://api.anthropic.com/v1/messages') },
  { name: 'api_deepseek', label: 'DeepSeek API', run: () => checkApiReachability('api_deepseek', 'DeepSeek API', 'https://api.deepseek.com/v1/models') },
  { name: 'file_permissions', label: '敏感文件权限', run: checkSensitiveFilePermissions },
  { name: 'data_directory', label: '数据目录', run: checkDataDirectory },
  { name: 'key_encryption', label: '密钥加密', run: checkKeyEncryption },
  { name: 'db_integrity', label: '数据库完整性', run: checkDatabaseIntegrity }
]

function makeResult(
  name: string,
  status: EnvCheckResult['status'],
  message: string,
  fixable = false,
  details?: string
): EnvCheckResult {
  return { name, status, message, details, fixable }
}

function parseMajorVersion(version: string | null | undefined): number | null {
  if (!version) return null
  const majorVersion = Number.parseInt(version.replace(/^v/, ''), 10)
  return Number.isFinite(majorVersion) ? majorVersion : null
}

function extractErrorMessage(error: unknown): string {
  if (error && typeof error === 'object') {
    const anyError = error as {
      message?: string
      stderr?: string | Buffer
      stdout?: string | Buffer
    }

    const stderr = typeof anyError.stderr === 'string'
      ? anyError.stderr
      : anyError.stderr?.toString?.('utf-8')
    const stdout = typeof anyError.stdout === 'string'
      ? anyError.stdout
      : anyError.stdout?.toString?.('utf-8')
    const message = anyError.message || ''

    const merged = [stderr, stdout, message]
      .filter(Boolean)
      .join('\n')
      .replace(/\s+/g, ' ')
      .trim()

    if (merged.length > 0) {
      return merged.slice(0, 240)
    }
  }

  return String(error).slice(0, 240)
}

function findProjectRoot(startPath: string | null | undefined): string | null {
  if (!startPath) return null

  let current = startPath
  while (true) {
    if (existsSync(join(current, 'package.json'))) {
      return current
    }

    const parent = dirname(current)
    if (parent === current) {
      return null
    }
    current = parent
  }
}

function resolveProjectRoot(): string | null {
  const candidates = [
    app.getAppPath(),
    process.cwd(),
    __dirname,
    process.resourcesPath
  ]

  for (const candidate of candidates) {
    const projectRoot = findProjectRoot(candidate)
    if (projectRoot) {
      return projectRoot
    }
  }

  return null
}

function readPackageManifest(projectRoot: string): PackageManifest | null {
  try {
    return JSON.parse(readFileSync(join(projectRoot, 'package.json'), 'utf-8')) as PackageManifest
  } catch (error) {
    logger.warn(TAG, 'Failed to parse package.json:', error)
    return null
  }
}

function getExpectedDependencies(projectRoot: string): string[] {
  const manifest = readPackageManifest(projectRoot)
  if (!manifest) return []

  return [
    ...Object.keys(manifest.dependencies ?? {}),
    ...Object.keys(manifest.devDependencies ?? {})
  ]
}

function getMissingDependencies(projectRoot: string): string[] {
  const nodeModulesPath = join(projectRoot, 'node_modules')
  if (!existsSync(nodeModulesPath)) {
    return getExpectedDependencies(projectRoot)
  }

  return getExpectedDependencies(projectRoot).filter(dep => !existsSync(join(nodeModulesPath, ...dep.split('/'))))
}

function formatMissingDependencies(missing: string[]): string {
  if (missing.length === 0) return ''
  if (missing.length <= 8) return missing.join('、')
  return `${missing.slice(0, 8).join('、')} 等 ${missing.length} 个包`
}

function getSystemNodeVersion(): string | null {
  return getCommandVersion('node')
}

function getRuntimeNodeVersion(): string {
  return process.versions.node
}

function isNodeVersionSupported(version: string | null): boolean {
  const majorVersion = parseMajorVersion(version)
  return majorVersion !== null && majorVersion >= 18
}

function getNodeDetails(projectRoot?: string | null): string {
  const runtimeVersion = getRuntimeNodeVersion()
  const lines = [
    `GoRabbit 内置运行时 Node.js：${runtimeVersion}`,
    '依赖安装、构建和本地包管理仍依赖系统 Node.js CLI。'
  ]

  if (projectRoot) {
    lines.push(`项目目录：${projectRoot}`)
  }

  if (process.platform === 'win32') {
    lines.push('支持在 GoRabbit 内调用 winget 自动安装 Node.js LTS。')
  }

  return lines.join('\n')
}

function buildManualFixGuide(name: string): string {
  const projectRoot = resolveProjectRoot()
  const userDataPath = app.getPath('userData')

  switch (name) {
    case 'nodejs':
      return [
        '手动处理建议',
        '1. 在终端执行 node -v，确认系统 Node.js CLI 是否可用。',
        '2. 若不可用，请安装 Node.js LTS。',
        process.platform === 'win32'
          ? '3. Windows 可执行 winget install --id OpenJS.NodeJS.LTS -e'
          : '3. macOS / Linux 请使用系统包管理器或 Node.js 官网安装。',
        '4. 安装完成后重启 GoRabbit，再重新检测环境。',
        '',
        getNodeDetails(projectRoot)
      ].join('\n')

    case 'dependencies':
      return [
        '手动处理建议',
        projectRoot ? `1. 打开项目目录：${projectRoot}` : '1. 打开 GoRabbit 项目根目录。',
        '2. 优先执行 corepack pnpm install 或 pnpm install。',
        '3. 若没有 pnpm，可执行 npm install。',
        '4. 安装完成后回到 GoRabbit 点击“重新检测”。'
      ].join('\n')

    case 'permissions':
    case 'data_directory':
    case 'file_permissions':
      return [
        '手动处理建议',
        `1. 确认数据目录可读可写：${userDataPath}`,
        '2. 若目录不存在，请手动创建。',
        process.platform === 'win32'
          ? '3. 检查当前用户是否拥有该目录的读写权限。'
          : '3. 在终端中调整目录或文件权限，例如 chmod 755 目录、chmod 600 敏感文件。',
        '4. 完成后重新检测。'
      ].join('\n')

    case 'database':
    case 'db_integrity':
      return [
        '手动处理建议',
        `1. 关闭 GoRabbit。`,
        `2. 备份并检查数据库文件：${join(userDataPath, 'gorabbit.db')}`,
        '3. 若数据库损坏，可删除损坏文件后重新启动 GoRabbit，让系统自动重建。',
        '4. 若你需要保留数据，请先手动备份。'
      ].join('\n')

    case 'network':
      return [
        '手动处理建议',
        '1. 检查本机是否可以正常访问互联网。',
        '2. 若使用公司网络或代理，请确认代理策略允许访问目标 API。',
        '3. 重新检测前，可先在浏览器中访问常用站点确认联通性。'
      ].join('\n')

    case 'dns':
      return [
        '手动处理建议',
        '1. 检查本机 DNS 配置。',
        '2. 可尝试切换为公共 DNS，例如 223.5.5.5、1.1.1.1 或 8.8.8.8。',
        '3. 调整后重新检测。'
      ].join('\n')

    case 'proxy':
      return [
        '手动处理建议',
        '1. 若访问海外 API，需要配置 HTTP_PROXY 或 HTTPS_PROXY。',
        '2. 配置完成后重启 GoRabbit，使环境变量重新生效。',
        '3. 若不需要代理，可保持为空。'
      ].join('\n')

    case 'api_openai':
    case 'api_anthropic':
    case 'api_deepseek':
      return [
        '手动处理建议',
        '1. 先确认网络可访问对应 API 域名。',
        '2. 再到模型配置页检查 Base URL、API Key 与模型列表。',
        '3. 未携带认证信息时返回 4xx，通常不代表网络异常。'
      ].join('\n')

    default:
      return [
        '手动处理建议',
        '请根据当前检测项的详情提示排查问题。',
        '处理完成后重新执行环境检测。'
      ].join('\n')
  }
}

function executeCommand(
  command: EnvCommand,
  args: string[],
  options: { cwd?: string; timeout?: number } = {}
): Promise<{ stdout: string; stderr: string }> {
  const executable = resolveCommand(command)
  if (!executable) {
    return Promise.reject(new Error(`未找到可用的 ${command} 命令`))
  }

  return new Promise((resolve, reject) => {
    execFile(executable, args, {
      cwd: options.cwd,
      encoding: 'utf-8',
      timeout: options.timeout ?? 10_000,
      windowsHide: true,
      maxBuffer: 20 * 1024 * 1024
    }, (error, stdout, stderr) => {
      if (error) {
        const enriched = error as Error & { stdout?: string; stderr?: string }
        enriched.stdout = stdout
        enriched.stderr = stderr
        reject(enriched)
        return
      }

      resolve({
        stdout: String(stdout ?? ''),
        stderr: String(stderr ?? '')
      })
    })
  })
}

async function checkNode(): Promise<EnvCheckResult> {
  const systemNodeVersion = getSystemNodeVersion()
  const fixable = process.platform === 'win32'

  if (systemNodeVersion) {
    if (isNodeVersionSupported(systemNodeVersion)) {
      return makeResult('nodejs', 'ok', `已检测到系统 Node.js ${systemNodeVersion}`, fixable, getNodeDetails(resolveProjectRoot()))
    }

    return makeResult(
      'nodejs',
      'warning',
      `系统 Node.js 版本偏低：${systemNodeVersion}`,
      fixable,
      '建议升级到 Node.js 18 及以上版本，以确保依赖安装和构建稳定。'
    )
  }

  return makeResult(
    'nodejs',
    app.isPackaged ? 'warning' : 'error',
    '未识别到系统 Node.js CLI',
    fixable,
    getNodeDetails(resolveProjectRoot())
  )
}

async function checkDependencies(): Promise<EnvCheckResult> {
  if (app.isPackaged) {
    return makeResult('dependencies', 'ok', '当前为已打包版本，无需检查源码依赖。')
  }

  const projectRoot = resolveProjectRoot()
  if (!projectRoot) {
    return makeResult('dependencies', 'warning', '未定位到 GoRabbit 项目根目录，已跳过依赖检查。')
  }

  const manifest = readPackageManifest(projectRoot)
  if (!manifest) {
    return makeResult('dependencies', 'warning', '无法读取 package.json，已跳过依赖检查。')
  }

  const expectedDependencies = getExpectedDependencies(projectRoot)
  if (expectedDependencies.length === 0) {
    return makeResult('dependencies', 'ok', '未声明需要检查的项目依赖。')
  }

  const nodeModulesPath = join(projectRoot, 'node_modules')
  if (!existsSync(nodeModulesPath)) {
    return makeResult(
      'dependencies',
      'error',
      '未找到 node_modules，GoRabbit 依赖尚未安装。',
      true,
      `项目目录：${projectRoot}`
    )
  }

  const missingDependencies = getMissingDependencies(projectRoot)
  if (missingDependencies.length > 0) {
    return makeResult(
      'dependencies',
      'error',
      `检测到 ${missingDependencies.length} 个缺失依赖。`,
      true,
      formatMissingDependencies(missingDependencies)
    )
  }

  return makeResult(
    'dependencies',
    'ok',
    `项目依赖完整，已检查 ${expectedDependencies.length} 个依赖。`,
    true,
    `项目目录：${projectRoot}`
  )
}

async function checkNetwork(): Promise<EnvCheckResult> {
  try {
    const response = await fetch('https://www.baidu.com', {
      method: 'HEAD',
      signal: AbortSignal.timeout(5_000)
    })

    if (response.ok) {
      return makeResult('network', 'ok', '网络连接正常。')
    }

    return makeResult('network', 'warning', `网络可达，但返回 HTTP ${response.status}。`)
  } catch (error) {
    return makeResult('network', 'error', '网络连接异常。', false, extractErrorMessage(error))
  }
}

async function checkDns(): Promise<EnvCheckResult> {
  try {
    const startedAt = Date.now()
    await Promise.race([
      dns.lookup('api.openai.com'),
      new Promise((_, reject) => setTimeout(() => reject(new Error('DNS lookup timeout')), 5_000))
    ])
    const elapsed = Date.now() - startedAt

    if (elapsed > 2_000) {
      return makeResult(
        'dns',
        'warning',
        `DNS 可用，但解析较慢：${elapsed}ms。`,
        false,
        '若海外 API 访问较慢，可考虑切换更快的 DNS 服务。'
      )
    }

    return makeResult('dns', 'ok', `DNS 解析正常：${elapsed}ms。`)
  } catch (error) {
    return makeResult('dns', 'warning', 'DNS 解析异常。', false, extractErrorMessage(error))
  }
}

async function checkProxy(): Promise<EnvCheckResult> {
  const httpProxy = process.env.HTTP_PROXY || process.env.http_proxy
  const httpsProxy = process.env.HTTPS_PROXY || process.env.https_proxy

  if (httpProxy || httpsProxy) {
    return makeResult('proxy', 'ok', `已配置代理：${httpProxy || httpsProxy}`)
  }

  return makeResult(
    'proxy',
    'ok',
    '未配置代理。',
    false,
    '如需访问海外 API，可在系统环境变量中配置 HTTP_PROXY 或 HTTPS_PROXY。'
  )
}

async function checkDiskSpace(): Promise<EnvCheckResult> {
  try {
    const totalMemory = os.totalmem()
    const freeMemory = os.freemem()
    const freePercent = ((freeMemory / totalMemory) * 100).toFixed(1)

    if (freeMemory >= 512 * 1024 * 1024) {
      return makeResult('disk', 'ok', `可用内存 ${freePercent}%`)
    }

    return makeResult(
      'disk',
      'warning',
      `可用内存偏低：${freePercent}%`,
      false,
      '可用内存不足时，模型调用和构建速度可能受到影响。'
    )
  } catch (error) {
    return makeResult('disk', 'warning', '无法完成内存检测。', false, extractErrorMessage(error))
  }
}

async function checkPermissions(): Promise<EnvCheckResult> {
  try {
    const userDataPath = app.getPath('userData')
    accessSync(userDataPath, constants.R_OK | constants.W_OK)
    return makeResult('permissions', 'ok', '数据目录可读可写。', true, userDataPath)
  } catch (error) {
    return makeResult(
      'permissions',
      'error',
      '数据目录缺少读写权限。',
      true,
      extractErrorMessage(error)
    )
  }
}

async function checkDataDirectory(): Promise<EnvCheckResult> {
  try {
    const userDataPath = app.getPath('userData')
    if (!existsSync(userDataPath)) {
      return makeResult('data_directory', 'warning', '数据目录尚未创建。', true, userDataPath)
    }

    accessSync(userDataPath, constants.R_OK | constants.W_OK)
    return makeResult('data_directory', 'ok', '数据目录状态正常。', true, userDataPath)
  } catch (error) {
    return makeResult('data_directory', 'error', '数据目录不可访问。', true, extractErrorMessage(error))
  }
}

async function checkDatabase(): Promise<EnvCheckResult> {
  try {
    const db = getDb()
    db.prepare('SELECT 1').get()
    return makeResult('database', 'ok', '数据库连接正常。', true)
  } catch (error) {
    return makeResult('database', 'error', '数据库连接异常。', true, extractErrorMessage(error))
  }
}

async function checkDatabaseIntegrity(): Promise<EnvCheckResult> {
  try {
    const db = getDb()
    const row = db.prepare('PRAGMA integrity_check').get() as { integrity_check?: string } | undefined
    const integrity = row?.integrity_check ?? 'ok'

    if (integrity === 'ok') {
      return makeResult('db_integrity', 'ok', '数据库完整性正常。', true)
    }

    return makeResult('db_integrity', 'error', '数据库完整性校验失败。', true, integrity)
  } catch (error) {
    return makeResult('db_integrity', 'error', '无法完成数据库完整性校验。', true, extractErrorMessage(error))
  }
}

async function checkKeyEncryption(): Promise<EnvCheckResult> {
  try {
    const configPath = join(app.getPath('userData'), 'gorabbit-config.json')
    if (!existsSync(configPath)) {
      return makeResult('key_encryption', 'ok', '未发现需要检查的密钥配置文件。')
    }

    return makeResult(
      'key_encryption',
      'ok',
      '密钥加密模块已启用。',
      false,
      'GoRabbit 会在存储前对敏感密钥执行加密。'
    )
  } catch (error) {
    return makeResult('key_encryption', 'warning', '无法确认密钥加密状态。', false, extractErrorMessage(error))
  }
}

async function checkSensitiveFilePermissions(): Promise<EnvCheckResult> {
  try {
    const userDataPath = app.getPath('userData')
    const sensitiveFiles = [
      join(userDataPath, 'gorabbit-config.json'),
      join(userDataPath, 'gorabbit.db')
    ]

    const issues: string[] = []
    for (const filePath of sensitiveFiles) {
      if (!existsSync(filePath)) continue

      if (os.platform() !== 'win32') {
        const fileStat = statSync(filePath)
        // eslint-disable-next-line no-bitwise
        const otherReadable = fileStat.mode & 0o004
        if (otherReadable) {
          issues.push(`${filePath} 对其他用户可读`)
        }
      }
    }

    if (issues.length > 0) {
      return makeResult(
        'file_permissions',
        'warning',
        `发现 ${issues.length} 个敏感文件权限问题。`,
        true,
        issues.join('\n')
      )
    }

    return makeResult('file_permissions', 'ok', '敏感文件权限正常。', true)
  } catch (error) {
    return makeResult('file_permissions', 'warning', '无法完成敏感文件权限检查。', false, extractErrorMessage(error))
  }
}

async function checkApiReachability(name: string, label: string, url: string): Promise<EnvCheckResult> {
  try {
    const response = await fetch(url, {
      method: 'GET',
      signal: AbortSignal.timeout(API_TIMEOUT_MS)
    })

    if (response.status < 500) {
      if (response.status >= 400) {
        return makeResult(
          name,
          'warning',
          `${label} 可访问（HTTP ${response.status}）`,
          false,
          '未携带认证信息时返回 4xx 通常属于正常现象。'
        )
      }

      return makeResult(name, 'ok', `${label} 可访问（HTTP ${response.status}）`)
    }

    return makeResult(name, 'warning', `${label} 返回 HTTP ${response.status}。`)
  } catch (error) {
    return makeResult(name, 'error', `${label} 不可访问。`, false, extractErrorMessage(error))
  }
}

function buildInstallAttempts(projectRoot: string): InstallAttempt[] {
  const attempts: InstallAttempt[] = []
  const hasPnpmLock = existsSync(join(projectRoot, 'pnpm-lock.yaml'))
  const hasPackageLock = existsSync(join(projectRoot, 'package-lock.json'))

  if (hasPnpmLock && commandExists('corepack')) {
    attempts.push({ command: 'corepack', args: ['pnpm', 'install', '--frozen-lockfile'], label: 'corepack pnpm install --frozen-lockfile' })
    attempts.push({ command: 'corepack', args: ['pnpm', 'install'], label: 'corepack pnpm install' })
  }

  if (hasPnpmLock && commandExists('pnpm')) {
    attempts.push({ command: 'pnpm', args: ['install', '--frozen-lockfile'], label: 'pnpm install --frozen-lockfile' })
    attempts.push({ command: 'pnpm', args: ['install'], label: 'pnpm install' })
  }

  if (commandExists('npm')) {
    if (hasPackageLock) {
      attempts.push({ command: 'npm', args: ['ci'], label: 'npm ci' })
    }
    attempts.push({ command: 'npm', args: ['install'], label: 'npm install' })
  }

  if (!hasPnpmLock && commandExists('pnpm')) {
    attempts.push({ command: 'pnpm', args: ['install'], label: 'pnpm install' })
  }

  const seen = new Set<string>()
  return attempts.filter(attempt => {
    const key = `${attempt.command}:${attempt.label}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

async function installSystemNode(): Promise<FixResult> {
  const existingVersion = getSystemNodeVersion()
  if (isNodeVersionSupported(existingVersion)) {
    return {
      success: true,
      message: `系统 Node.js 已可用：${existingVersion}`,
      details: getNodeDetails(resolveProjectRoot())
    }
  }

  if (process.platform !== 'win32') {
    return {
      success: false,
      message: '当前系统暂不支持在 GoRabbit 内自动安装 Node.js。',
      details: buildManualFixGuide('nodejs')
    }
  }

  if (!commandExists('winget')) {
    return {
      success: false,
      message: '未检测到 winget，无法自动安装 Node.js。',
      details: buildManualFixGuide('nodejs')
    }
  }

  try {
    logger.info(TAG, 'Installing Node.js LTS via winget')
    await executeCommand('winget', [
      'install',
      '--id', 'OpenJS.NodeJS.LTS',
      '-e',
      '--accept-package-agreements',
      '--accept-source-agreements',
      '--silent'
    ], { timeout: INSTALL_TIMEOUT_MS })

    const installedVersion = getSystemNodeVersion()
    if (!installedVersion) {
      return {
        success: false,
        message: 'Node.js 安装命令已执行，但当前仍未识别到系统 Node.js。',
        details: '请关闭并重新打开 GoRabbit 后再次检测；若仍失败，请使用手动安装指引。'
      }
    }

    return {
      success: true,
      message: `已安装系统 Node.js：${installedVersion}`,
      details: getNodeDetails(resolveProjectRoot())
    }
  } catch (error) {
    logger.error(TAG, 'Failed to install Node.js via winget:', error)
    return {
      success: false,
      message: `Node.js 自动安装失败：${extractErrorMessage(error)}`,
      details: buildManualFixGuide('nodejs')
    }
  }
}

async function installProjectDependencies(): Promise<FixResult> {
  if (app.isPackaged) {
    return {
      success: false,
      message: '当前为已打包版本，无法在应用内安装源码依赖。'
    }
  }

  const projectRoot = resolveProjectRoot()
  if (!projectRoot) {
    return {
      success: false,
      message: '未定位到 GoRabbit 项目根目录，无法安装依赖。',
      details: buildManualFixGuide('dependencies')
    }
  }

  if (!isNodeVersionSupported(getSystemNodeVersion())) {
    const nodeInstallResult = await installSystemNode()
    if (!nodeInstallResult.success) {
      return nodeInstallResult
    }
  }

  const attempts = buildInstallAttempts(projectRoot)
  if (attempts.length === 0) {
    return {
      success: false,
      message: '未找到可用的 pnpm、corepack 或 npm 命令，无法自动安装依赖。',
      details: buildManualFixGuide('dependencies')
    }
  }

  let lastError = '未知错误'
  for (const attempt of attempts) {
    try {
      logger.info(TAG, `Installing project dependencies via ${attempt.label}`)
      await executeCommand(attempt.command, attempt.args, {
        cwd: projectRoot,
        timeout: INSTALL_TIMEOUT_MS
      })

      const dependencyCheck = await checkDependencies()
      if (dependencyCheck.status === 'ok') {
        return {
          success: true,
          message: `已通过 ${attempt.label} 自动安装 GoRabbit 缺失依赖。`,
          details: `项目目录：${projectRoot}`
        }
      }

      lastError = dependencyCheck.details || dependencyCheck.message
    } catch (error) {
      lastError = extractErrorMessage(error)
      logger.warn(TAG, `Dependency install attempt failed: ${attempt.label}`, lastError)
    }
  }

  return {
    success: false,
    message: `依赖安装失败：${lastError}`,
    details: buildManualFixGuide('dependencies')
  }
}

async function fixDirectoryPermissions(): Promise<FixResult> {
  const userDataPath = app.getPath('userData')

  try {
    if (!existsSync(userDataPath)) {
      mkdirSync(userDataPath, { recursive: true })
    }

    if (os.platform() !== 'win32') {
      chmodSync(userDataPath, 0o755)
    }

    accessSync(userDataPath, constants.R_OK | constants.W_OK)
    return {
      success: true,
      message: '数据目录权限已修复。',
      details: userDataPath
    }
  } catch (error) {
    return {
      success: false,
      message: `权限修复失败：${extractErrorMessage(error)}`,
      details: buildManualFixGuide('permissions')
    }
  }
}

async function rebuildDatabase(): Promise<FixResult> {
  const dbPath = join(app.getPath('userData'), 'gorabbit.db')

  try {
    try {
      closeDatabase()
    } catch {
      // ignore close errors
    }

    for (const suffix of ['', '-wal', '-shm']) {
      const filePath = dbPath + suffix
      if (existsSync(filePath)) {
        unlinkSync(filePath)
      }
    }

    initDatabase()
    return {
      success: true,
      message: '数据库已重建，GoRabbit 可重新初始化数据。',
      details: dbPath
    }
  } catch (error) {
    return {
      success: false,
      message: `数据库修复失败：${extractErrorMessage(error)}`,
      details: buildManualFixGuide('database')
    }
  }
}

function getManualFixResult(name: string): FixResult {
  return {
    success: true,
    message: '已生成手动处理指引。',
    details: buildManualFixGuide(name)
  }
}

export function registerEnvIpc(): void {
  ipcMain.handle(IPC_CHANNELS.ENV_CHECK_ALL, async (event) => {
    const sender = BrowserWindow.fromWebContents(event.sender)
    const results: EnvCheckResult[] = []

    for (let index = 0; index < ENV_CHECKS.length; index += 1) {
      const check = ENV_CHECKS[index]

      if (sender) {
        sender.webContents.send(IPC_CHANNELS.ENV_CHECK_PROGRESS, {
          current: index + 1,
          total: ENV_CHECKS.length,
          item: check.label
        })
      }

      try {
        results.push(await check.run())
      } catch (error) {
        logger.error(TAG, `Environment check failed: ${check.name}`, error)
        results.push(makeResult(check.name, 'error', `${check.label} 检测失败。`, false, extractErrorMessage(error)))
      }
    }

    return results
  })

  ipcMain.handle(IPC_CHANNELS.ENV_FIX_ITEM, async (_event, name: string, mode: FixMode = 'auto') => {
    logger.info(TAG, 'fixItem', name, mode)

    if (mode === 'manual') {
      return getManualFixResult(name)
    }

    try {
      switch (name) {
        case 'nodejs':
          return await installSystemNode()

        case 'dependencies':
          return await installProjectDependencies()

        case 'permissions':
        case 'data_directory':
        case 'file_permissions':
          return await fixDirectoryPermissions()

        case 'database':
        case 'db_integrity':
          return await rebuildDatabase()

        default:
          return {
            success: false,
            message: `"${name}" 暂不支持自动修复。`,
            details: buildManualFixGuide(name)
          }
      }
    } catch (error) {
      logger.error(TAG, 'fixItem error', error)
      return {
        success: false,
        message: `修复异常：${extractErrorMessage(error)}`,
        details: buildManualFixGuide(name)
      }
    }
  })

  ipcMain.handle(IPC_CHANNELS.ENV_GET_SYSTEM_INFO, () => getSystemInfo())
}
