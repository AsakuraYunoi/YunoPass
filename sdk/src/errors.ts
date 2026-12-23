/**
 * 统一的结构化错误码（前端可据此分支，避免依赖中文 message 文案）
 */
export const YunoPassErrorCode = {
  NETWORK_ERROR: 'NETWORK_ERROR',
  TIMEOUT: 'TIMEOUT',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  RATE_LIMITED: 'RATE_LIMITED',
  BAD_REQUEST: 'BAD_REQUEST',
  INVALID_RESPONSE: 'INVALID_RESPONSE',
  SERVER_ERROR: 'SERVER_ERROR',
  UNKNOWN: 'UNKNOWN',
} as const

export type YunoPassErrorCodeValue =
  (typeof YunoPassErrorCode)[keyof typeof YunoPassErrorCode] | (string & {})

export interface YunoPassErrorOptions {
  message: string
  status?: number
  code?: number
  errorCode?: YunoPassErrorCodeValue
  requestId?: string
  cause?: unknown
}

/**
 * YunoPass SDK 统一异常类
 */
export class YunoPassError extends Error {
  /** HTTP 状态码（网络/超时错误时为 0） */
  readonly status: number
  /** 业务响应体中的 code 字段 */
  readonly code: number
  /** 结构化错误码（优先使用后端 error_code，否则按 HTTP 状态映射） */
  readonly errorCode: YunoPassErrorCodeValue
  /** 链路追踪 ID（来自响应头 X-Request-Id 或响应体 request_id） */
  readonly requestId?: string

  constructor(options: YunoPassErrorOptions) {
    super(options.message, options.cause !== undefined ? { cause: options.cause } : undefined)
    this.name = 'YunoPassError'
    this.status = options.status ?? 0
    this.code = options.code ?? options.status ?? 0
    this.errorCode = options.errorCode ?? inferErrorCodeFromStatus(this.status)
    this.requestId = options.requestId
  }

  isUnauthorized(): boolean {
    return this.status === 401 || this.errorCode === YunoPassErrorCode.UNAUTHORIZED
  }

  isForbidden(): boolean {
    return this.status === 403 || this.errorCode === YunoPassErrorCode.FORBIDDEN
  }

  isNotFound(): boolean {
    return this.status === 404 || this.errorCode === YunoPassErrorCode.NOT_FOUND
  }

  isConflict(): boolean {
    return this.status === 409 || this.errorCode === YunoPassErrorCode.CONFLICT
  }

  isRateLimited(): boolean {
    return this.status === 429 || this.errorCode === YunoPassErrorCode.RATE_LIMITED
  }

  isTimeout(): boolean {
    return this.errorCode === YunoPassErrorCode.TIMEOUT
  }

  isNetworkError(): boolean {
    return this.errorCode === YunoPassErrorCode.NETWORK_ERROR
  }
}

export function inferErrorCodeFromStatus(status: number): YunoPassErrorCodeValue {
  if (status === 400 || status === 422) return YunoPassErrorCode.BAD_REQUEST
  if (status === 401) return YunoPassErrorCode.UNAUTHORIZED
  if (status === 403) return YunoPassErrorCode.FORBIDDEN
  if (status === 404) return YunoPassErrorCode.NOT_FOUND
  if (status === 409) return YunoPassErrorCode.CONFLICT
  if (status === 429) return YunoPassErrorCode.RATE_LIMITED
  if (status >= 500) return YunoPassErrorCode.SERVER_ERROR
  return YunoPassErrorCode.UNKNOWN
}

export function isYunoPassError(value: unknown): value is YunoPassError {
  return value instanceof YunoPassError
}
