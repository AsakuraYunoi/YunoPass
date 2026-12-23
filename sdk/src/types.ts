/**
 * YunoPass 通用响应壳（后端 ApiResponse<T>）
 */
export interface YunoPassEnvelope<T> {
  code: number
  message: string
  data: T | null
  /** 预留：后续后端返回的结构化错误码 */
  error_code?: string
  /** 预留：链路追踪 ID */
  request_id?: string
}

/**
 * 令牌存储适配器接口：默认可使用内存或自定义存储，便于浏览器/SSR/测试复用
 */
export interface TokenStorage {
  getToken(): string | null
  setToken(token: string | null): void
}

/**
 * createYunoPassClient 初始化配置
 */
export interface YunoPassClientOptions {
  /** YunoPass 服务根地址，如 https://auth.example.com */
  baseUrl: string
  /** 当前应用在 YunoPass 后台注册的 client_id */
  clientId?: string
  /** 可选：显式指定 user_pool_id（未传时由后端按 client_id 自动推断） */
  userPoolId?: string
  /** 请求超时时间（毫秒），默认 15000 */
  timeoutMs?: number
  /** 自定义令牌存储适配器 */
  tokenStorage?: TokenStorage
  /** 遇到 HTTP 401（令牌过期或失效）时的回调，用于业务层切换回重登状态 */
  onUnauthorized?: (error: unknown) => void
  /** 是否在请求头自动附带 X-Request-Id（默认 false，需后端 CORS allow_headers 放行后再开启） */
  sendRequestId?: boolean
  /** 可选：自定义 fetch 实现（用于 Node/测试环境） */
  fetch?: typeof globalThis.fetch
  /** 可选：附加默认请求头 */
  headers?: Record<string, string>
}

export interface HealthCheckResponse {
  status: string
  service: string
  version: string
}

// ============================================================================
// 公开与运行时配置类型
// ============================================================================

export interface PublicTurnstileConfig {
  enabled: boolean
  site_key?: string | null
}

export interface PublicClientsConfig {
  email_cooldown_seconds?: number
  turnstile?: PublicTurnstileConfig
  oauth_providers?: Record<string, unknown> | unknown[]
  [key: string]: unknown
}

export interface PublicPoolInfo {
  id: string
  name: string
  description: string
  bound_apps: string[]
}

// ============================================================================
// 认证与账号类型（对齐 models/auth.rs）
// ============================================================================

export interface SendEmailCodeRequest {
  email: string
  user_pool_id?: string
  client_id?: string
  turnstile_token?: string
}

export interface SendCodeResponse {
  success: boolean
  dev_code?: string | null
}

export interface EmailLoginRequest {
  email: string
  code?: string
  nickname?: string
  password?: string
  user_pool_id?: string
  client_id?: string
}

export interface EmailRegisterRequest {
  email: string
  code?: string
  password?: string
  nickname?: string
  /** 目标用户名（需在 YunoPass 后端 EmailRegisterRequest 补齐接收） */
  username?: string
  user_pool_id?: string
  client_id?: string
}

export interface PasswordLoginRequest {
  email?: string
  identifier?: string
  password: string
  user_pool_id?: string
  client_id?: string
}

export interface ResetPasswordRequest {
  email: string
  code: string
  new_password: string
  user_pool_id?: string
  client_id?: string
}

export interface SendPhoneCodeRequest {
  phone: string
  user_pool_id?: string
  client_id?: string
}

export interface PhoneLoginRequest {
  phone: string
  code: string
  user_pool_id?: string
  client_id?: string
  bind_token?: string
  allow_register?: boolean
}

export interface UserResponse {
  id: string
  uid: number
  username: string
  email: string
  nickname: string
  avatar_url: string | null
  user_pool_id: string
  user_pool_name: string
}

export interface LoginResponse {
  token: string
  token_type: string
  expires_in: number
  user: UserResponse
}

export interface LookupAccountRequest {
  identifier: string
}

export interface PoolMatchItem {
  pool_id: string
  pool_name: string
  uid: number
  username: string
  nickname: string
  bound_apps: string[]
  connected_apps: string[]
}

export interface LookupAccountResponse {
  identifier: string
  matches: PoolMatchItem[]
}

// ============================================================================
// 用户资料与安全类型（对齐 models/user.rs）
// ============================================================================

export interface ConnectedAppInfo {
  client_id: string
  app_name: string
  first_authorized_at: string
  last_authorized_at: string
}

export interface UserProfile {
  id: string
  uid: number
  username: string
  email: string
  nickname: string
  avatar_url: string | null
  banner_url: string | null
  has_password: boolean
  email_verified: boolean
  user_pool_id: string
  user_pool_name: string
  created_at: string
  linked_providers: string[]
  connected_apps: ConnectedAppInfo[]
}

export interface UpdateProfileRequest {
  nickname?: string
  username?: string
  /** 传空字符串 "" 可清空头像 */
  avatar_url?: string
  /** 传空字符串 "" 可清空头图 */
  banner_url?: string
}

export interface SetPasswordRequest {
  old_password?: string
  new_password: string
}

export interface SendChangeEmailCodeRequest {
  new_email: string
  turnstile_token?: string
}

export interface ChangeEmailRequest {
  new_email: string
  code: string
}

export interface ChangeEmailResponse {
  email: string
  token: string
  expires_in: number
}

// ============================================================================
// 池级管理接口类型（供业务后端使用，对齐 models/admin.rs）
// ============================================================================

export interface PoolAdminStatusResponse {
  ok: boolean
  client_id: string
  pool_id: string
  user_count: number
}

export interface PoolAdminUserItem {
  id: string
  uid: number
  username: string
  email: string
  nickname: string
  avatar_url: string | null
  banner_url: string | null
  user_pool_id: string
  email_verified: boolean
  has_password: boolean
  created_at: string
  updated_at: string
  connected_apps: ConnectedAppInfo[]
}

export interface PoolAdminListUsersQuery {
  search?: string
  page?: number
  limit?: number
}

export interface PoolAdminListUsersResponse {
  users: PoolAdminUserItem[]
  total: number
  page: number
  limit: number
  pool_id: string
}

export interface PoolAdminCreateUserRequest {
  email: string
  nickname: string
  username?: string
  password?: string
  avatar_url?: string
  banner_url?: string
  email_verified?: boolean
}

export interface PoolAdminUpdateUserRequest {
  email?: string
  username?: string
  nickname?: string
  password?: string
  /** 传空字符串 "" 可清空头像 */
  avatar_url?: string
  /** 传空字符串 "" 可清空头图 */
  banner_url?: string
  email_verified?: boolean
}
