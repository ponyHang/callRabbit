import dns from 'dns'
import { promisify } from 'util'
import type { EnvCheckResult } from '../../../shared/types'
import { logger } from '../../../shared/utils/logger'

const TAG = 'NetworkChecker'

const dnsResolve = promisify(dns.resolve)

/** Well-known hosts used for generic connectivity checks */
const CONNECTIVITY_HOSTS = ['dns.google', 'one.one.one.one']
const CONNECTIVITY_TIMEOUT_MS = 5_000

/**
 * Check basic internet connectivity by resolving a well-known hostname.
 */
export async function checkConnectivity(): Promise<EnvCheckResult> {
  for (const host of CONNECTIVITY_HOSTS) {
    try {
      await withTimeout(dnsResolve(host), CONNECTIVITY_TIMEOUT_MS)
      return {
        name: 'Internet Connectivity',
        status: 'ok',
        message: `Successfully resolved ${host}`,
        fixable: false
      }
    } catch {
      // Try next host
    }
  }

  logger.warn(TAG, 'All connectivity checks failed')
  return {
    name: 'Internet Connectivity',
    status: 'error',
    message: 'Unable to reach the internet',
    details: 'Could not resolve any well-known DNS hosts. Check your network connection.',
    fixable: false
  }
}

/**
 * Verify that DNS resolution is functioning correctly.
 */
export async function checkDns(): Promise<EnvCheckResult> {
  try {
    const start = Date.now()
    await withTimeout(dnsResolve('api.openai.com'), CONNECTIVITY_TIMEOUT_MS)
    const elapsed = Date.now() - start

    if (elapsed > 2000) {
      return {
        name: 'DNS Resolution',
        status: 'warning',
        message: `DNS is working but slow (${elapsed}ms)`,
        details: 'Consider switching to a faster DNS server (e.g., 8.8.8.8 or 1.1.1.1).',
        fixable: false
      }
    }

    return {
      name: 'DNS Resolution',
      status: 'ok',
      message: `DNS resolution OK (${elapsed}ms)`,
      fixable: false
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    logger.error(TAG, 'DNS check failed:', msg)
    return {
      name: 'DNS Resolution',
      status: 'error',
      message: 'DNS resolution failed',
      details: msg,
      fixable: false
    }
  }
}

/**
 * Check reachability of a specific API endpoint.
 *
 * Sends a lightweight HEAD request and evaluates the response status.
 *
 * @param url The full URL to probe.
 */
export async function checkApiEndpoint(url: string): Promise<EnvCheckResult> {
  const name = `API Endpoint (${new URL(url).hostname})`

  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), CONNECTIVITY_TIMEOUT_MS)

    const start = Date.now()

    try {
      const response = await fetch(url, {
        method: 'HEAD',
        signal: controller.signal
      })
      const elapsed = Date.now() - start

      // Any non-network-error response means the endpoint is reachable.
      // 401/403 are expected when no auth token is provided.
      if (response.ok || response.status === 401 || response.status === 403) {
        return {
          name,
          status: 'ok',
          message: `Reachable (${elapsed}ms, HTTP ${response.status})`,
          fixable: false
        }
      }

      return {
        name,
        status: 'warning',
        message: `Reachable but returned HTTP ${response.status} (${elapsed}ms)`,
        fixable: false
      }
    } finally {
      clearTimeout(timer)
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)

    if (msg.includes('abort') || msg.includes('AbortError')) {
      return {
        name,
        status: 'error',
        message: 'Request timed out',
        details: `Could not reach ${url} within ${CONNECTIVITY_TIMEOUT_MS}ms`,
        fixable: false
      }
    }

    logger.error(TAG, `API endpoint check failed for ${url}:`, msg)
    return {
      name,
      status: 'error',
      message: 'Endpoint unreachable',
      details: msg,
      fixable: false
    }
  }
}

/** Race a promise against a timeout */
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out after ${ms}ms`)), ms)
    promise.then(
      (val) => { clearTimeout(timer); resolve(val) },
      (err) => { clearTimeout(timer); reject(err) }
    )
  })
}
