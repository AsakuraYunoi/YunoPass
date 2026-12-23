import { YunoPassError, YunoPassErrorCode } from './errors.js'
import type { TokenStorage, YunoPassClientOptions, YunoPassEnvelope } from './types.js'

const DEFAULT_TIMEOUT_MS = 15_000

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH'

export interface RequestOptions {
  method?: HttpMethod
  /** JSON 对象或 FormData（FormData 不会强制设置 Content-Type） */
  body?: unknown
  /** 查询参数（会自动跳过 undefined / null） */
  query?: Record<string, string | number | boolean | undefined | null>
  /** 显式覆盖令牌（例如服务端传 pool-admin client_secret 或临时令牌） */
  token?: string | null
  /** 是否自动附加存储中的用户令牌，默认 true */
  useStoredToken?: boolean
  /** 附加请求头 */
  headers?: Record<string, string>
  /** 单次请求超时覆盖（毫秒） */
  timeoutMs?: number
  /** 外部取消信号 */
  signal?: AbortSignal
  /** 是否为公开接口（遇到 401 时是否触发 onUnauthorized，默认仅在带存储令牌请求时触发） */
  skipUnauthorizedHook?: boolean
  /** 若为 true，则返回原始 JSON（用于 /api/health 等未包裹 ApiResponse 的接口） */
  rawResponse?: boolean
}

/**
 * 内存令牌存储（适合 SSR、Node 服务或临时会话）
 */
export function createMemoryTokenStorage(initialToken: string | null = null): TokenStorage {
  let current: string | null = initialToken
  return {
    getToken() {
      return current
    },
    setToken(token: string | null) {
      current = token && token.trim() ? token.trim() : null
    },
  }
}

/**
 * 浏览器 localStorage 令牌存储（带环境安全检查）
 */
export function createLocalStorageTokenStorage(
  storageKey = 'yunopass_token_v1'
): TokenStorage {
  return {
    getToken() {
      if (typeof globalThis === 'undefined' || !('localStorage' in globalThis)) {
        return null
      }
      try {
        const value = globalThis.localStorage.getItem(storageKey)
        return value && value.trim() ? value.trim() : null
      } catch {
        return null
      }
    },
    setToken(token: string | null) {
      if (typeof globalThis === 'undefined' || !('localStorage' in globalThis)) {
        return
      }
      try {
        if (token && token.trim()) {
          globalThis.localStorage.setItem(storageKey, token.trim())
        } else {
          globalThis.localStorage.removeItem(storageKey)
        }
      } catch {
        // 忽略隐私模式或配额异常
      }
    },
  }
}

function normalizeBaseUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, '')
}

function generateRequestId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID()
  }
  return `yp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

function buildUrl(
  baseUrl: string,
  path: string,
  query?: Record<string, string | number | boolean | undefined | null>
): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`
  const url = new URL(`${baseUrl}${normalizedPath}`)
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null) {
        url.searchParams.set(key, String(value))
      }
    }
  }
  return url.toString()
}

function isFormData(value: unknown): value is FormData {
  return typeof FormData !== 'undefined' && value instanceof FormData
}

export class YunoPassHttpClient {
  readonly baseUrl: string
  readonly timeoutMs: number
  readonly tokenStorage: TokenStorage
  private readonly defaultHeaders: Record<string, string>
  private readonly fetchImpl: typeof globalThis.fetch
  private readonly onUnauthorized?: (error: YunoPassError) => void
  private readonly sendRequestId: boolean

  constructor(options: YunoPassClientOptions) {
    if (!options.baseUrl || !options.baseUrl.trim()) {
      throw new Error('YunoPassClientOptions.baseUrl 不能为空')
    }
    this.baseUrl = normalizeBaseUrl(options.baseUrl)
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
    this.tokenStorage = options.tokenStorage ?? createMemoryTokenStorage()
    this.defaultHeaders = { ...(options.headers ?? {}) }
    this.fetchImpl = options.fetch ?? globalThis.fetch.bind(globalThis)
    this.onUnauthorized = options.onUnauthorized
    this.sendRequestId = options.sendRequestId ?? false
  }

  getToken(): string | null {
    return this.tokenStorage.getToken()
  }

  setToken(token: string | null): void {
    this.tokenStorage.setToken(token)
  }

  clearToken(): void {
    this.tokenStorage.setToken(null)
  }

  async request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const method = options.method ?? 'GET'
    const url = buildUrl(this.baseUrl, path, options.query)
    const requestId = generateRequestId()

    const useStoredToken = options.useStoredToken ?? true
    const hasExplicitToken = options.token !== undefined
    const effectiveToken = hasExplicitToken
      ? options.token
      : useStoredToken
        ? this.tokenStorage.getToken()
        : null

    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...(this.sendRequestId ? { 'X-Request-Id': requestId } : {}),
      ...this.defaultHeaders,
      ...(options.headers ?? {}),
    }

    let serializedBody: BodyInit | undefined
    if (options.body !== undefined) {
      if (isFormData(options.body)) {
        serializedBody = options.body
      } else {
        headers['Content-Type'] = 'application/json'
        serializedBody = JSON.stringify(options.body)
      }
    }

    if (effectiveToken) {
      headers.Authorization = `Bearer ${effectiveToken}`
    }

    const timeoutMs = options.timeoutMs ?? this.timeoutMs
    const controller = new AbortController()
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      controller.abort()
    }, timeoutMs)

    const onExternalAbort = () => controller.abort()
    if (options.signal) {
      if (options.signal.aborted) {
        clearTimeout(timer)
        throw new YunoPassError({
          message: '请求已取消',
          errorCode: YunoPassErrorCode.NETWORK_ERROR,
          requestId,
        })
      }
      options.signal.addEventListener('abort', onExternalAbort, { once: true })
    }

    let response: Response
    try {
      response = await this.fetchImpl(url, {
        method,
        headers,
        body: serializedBody,
        mode: 'cors',
        signal: controller.signal,
      })
    } catch (cause) {
      if (timedOut) {
        throw new YunoPassError({
          message: 'YunoPass 请求超时，请检查网络后重试。',
          errorCode: YunoPassErrorCode.TIMEOUT,
          requestId,
          cause,
        })
      }
      throw new YunoPassError({
        message: '无法连接 YunoPass 认证服务，请稍后重试。',
        errorCode: YunoPassErrorCode.NETWORK_ERROR,
        requestId,
        cause,
      })
    } finally {
      clearTimeout(timer)
      if (options.signal) {
        options.signal.removeEventListener('abort', onExternalAbort)
      }
    }

    const responseRequestId =
      response.headers.get('x-request-id') ??
      response.headers.get('X-Request-Id') ??
      (this.sendRequestId ? requestId : undefined)

    if (options.rawResponse) {
      let rawJson: unknown = null
      try {
        rawJson = await response.json()
      } catch {
        rawJson = null
      }
      if (!response.ok || rawJson === null) {
        throw new YunoPassError({
          message: `YunoPass 请求失败（${response.status}）`,
          status: response.status,
          code: response.status,
          requestId: responseRequestId,
        })
      }
      return rawJson as T
    }

    let payload: YunoPassEnvelope<T> | null = null
    try {
      payload = (await response.json()) as YunoPassEnvelope<T>
    } catch {
      payload = null
    }

    if (
      !response.ok ||
      payload === null ||
      typeof payload !== 'object' ||
      (payload.code !== 0 && payload.code !== 200)
    ) {
      const error = new YunoPassError({
        message: payload?.message || `YunoPass 请求失败（${response.status}）`,
        status: response.status,
        code: payload?.code ?? response.status,
        errorCode: payload?.error_code,
        requestId: payload?.request_id ?? responseRequestId,
      })

      // 仅当使用存储中的用户令牌请求时才自动清理并回调，避免误清登录页的密码错误
      if (
        error.isUnauthorized() &&
        !hasExplicitToken &&
        useStoredToken &&
        Boolean(effectiveToken) &&
        !options.skipUnauthorizedHook
      ) {
        this.tokenStorage.setToken(null)
        this.onUnauthorized?.(error)
      }

      throw error
    }

    return payload.data as T
  }
}
