import { createHmac } from 'crypto'

/** Default request timeout in milliseconds */
const DEFAULT_TIMEOUT_MS = 10_000

/** Standard result returned by all webhook operations */
export interface WebhookResult {
  success: boolean
  message: string
}

/**
 * Abstract base class for webhook integrations.
 *
 * Provides shared utilities for HTTP posting, HMAC signing,
 * timeout handling, and error normalisation.
 */
export abstract class WebhookBase {
  protected url: string
  protected secret: string
  protected timeoutMs: number

  constructor(url: string, secret: string = '', timeoutMs: number = DEFAULT_TIMEOUT_MS) {
    this.url = url
    this.secret = secret
    this.timeoutMs = timeoutMs
  }

  /**
   * Send content through the webhook. Implementations must serialise
   * the payload according to the target platform's format.
   */
  abstract send(content: string, ...args: unknown[]): Promise<WebhookResult>

  /**
   * Send a test / ping message to verify the webhook is reachable
   * and correctly configured.
   */
  async test(): Promise<WebhookResult> {
    try {
      return await this.send('GoRabbit webhook test message')
    } catch (error) {
      return {
        success: false,
        message: `Test failed: ${normalizeError(error)}`
      }
    }
  }

  /**
   * Compute an HMAC signature.
   *
   * @param data      The raw data to sign.
   * @param algorithm Hash algorithm (default: sha256).
   * @returns The hex-encoded HMAC digest.
   */
  protected hmacSign(data: string, algorithm: string = 'sha256'): string {
    return createHmac(algorithm, this.secret).update(data).digest('hex')
  }

  /**
   * Compute an HMAC signature and return it as a Base64-encoded string.
   */
  protected hmacSignBase64(data: string, algorithm: string = 'sha256'): string {
    return createHmac(algorithm, this.secret).update(data).digest('base64')
  }

  /**
   * Post a JSON payload to the configured webhook URL with timeout handling.
   *
   * @param body    The serialisable request body.
   * @param headers Additional HTTP headers.
   * @returns The parsed JSON response.
   */
  protected async post(
    body: Record<string, unknown>,
    headers: Record<string, string> = {}
  ): Promise<unknown> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), this.timeoutMs)

    try {
      const response = await fetch(this.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...headers
        },
        body: JSON.stringify(body),
        signal: controller.signal
      })

      const responseText = await response.text()

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${responseText.slice(0, 500)}`)
      }

      try {
        return JSON.parse(responseText)
      } catch {
        return responseText
      }
    } catch (error) {
      if ((error as Error).name === 'AbortError') {
        throw new Error(`Request timed out after ${this.timeoutMs}ms`)
      }
      throw error
    } finally {
      clearTimeout(timer)
    }
  }
}

/** Safely convert an unknown error value to a human-readable string */
function normalizeError(error: unknown): string {
  if (error instanceof Error) return error.message
  return String(error)
}
