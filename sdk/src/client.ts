import { YunoPassHttpClient, type RequestOptions } from './http.js'
import type {
  ChangeEmailRequest,
  ChangeEmailResponse,
  EmailLoginRequest,
  EmailRegisterRequest,
  HealthCheckResponse,
  LoginResponse,
  LookupAccountResponse,
  PasswordLoginRequest,
  PhoneLoginRequest,
  PoolAdminCreateUserRequest,
  PoolAdminListUsersQuery,
  PoolAdminListUsersResponse,
  PoolAdminStatusResponse,
  PoolAdminUpdateUserRequest,
  PoolAdminUserItem,
  PublicClientsConfig,
  PublicPoolInfo,
  ResetPasswordRequest,
  SendChangeEmailCodeRequest,
  SendCodeResponse,
  SendEmailCodeRequest,
  SendPhoneCodeRequest,
  SetPasswordRequest,
  UpdateProfileRequest,
  UserProfile,
  YunoPassClientOptions,
} from './types.js'

export interface YunoPassAuthCallOptions {
  /** 登录/注册成功后是否自动将返回的 token 写入 tokenStorage，默认 true */
  autoStoreToken?: boolean
  signal?: AbortSignal
}

export interface YunoPassTokenCallOptions {
  /** 可选：显式指定本次请求使用的用户令牌（不传则读取 tokenStorage） */
  token?: string
  signal?: AbortSignal
}

function isFormDataValue(value: FormData | Blob): value is FormData {
  return typeof FormData !== 'undefined' && value instanceof FormData
}

function buildMediaFormData(
  fieldName: 'avatar' | 'banner',
  fileOrForm: FormData | Blob,
  filename?: string
): FormData {
  if (isFormDataValue(fileOrForm)) {
    return fileOrForm
  }
  const form = new FormData()
  if (filename) {
    form.append(fieldName, fileOrForm, filename)
  } else {
    form.append(fieldName, fileOrForm)
  }
  return form
}

/**
 * 创建无界面（Headless）YunoPass 客户端实例。
 * 各应用可自由实现任意风格的原生登录/注册 UI，仅通过此实例与 YunoPass 通信。
 */
export function createYunoPassClient(options: YunoPassClientOptions) {
  const http = new YunoPassHttpClient(options)
  const defaultClientId = options.clientId?.trim() || undefined
  const defaultPoolId = options.userPoolId?.trim() || undefined

  function withIdentityScope<T extends { client_id?: string; user_pool_id?: string }>(
    payload: T
  ): T {
    return {
      ...payload,
      ...(payload.client_id === undefined && defaultClientId
        ? { client_id: defaultClientId }
        : {}),
      ...(payload.user_pool_id === undefined && defaultPoolId
        ? { user_pool_id: defaultPoolId }
        : {}),
    }
  }

  function applyTokenIfAuto(res: LoginResponse, autoStoreToken = true): LoginResponse {
    if (autoStoreToken && res?.token) {
      http.setToken(res.token)
    }
    return res
  }

  function userReqOptions(callOpts?: YunoPassTokenCallOptions): RequestOptions {
    return {
      ...(callOpts?.token !== undefined ? { token: callOpts.token } : {}),
      ...(callOpts?.signal ? { signal: callOpts.signal } : {}),
    }
  }

  const publicApi = {
    /** 健康检查（后端返回原始 JSON，不含 ApiResponse 包装） */
    health(signal?: AbortSignal): Promise<HealthCheckResponse> {
      return http.request('/api/health', {
        method: 'GET',
        useStoredToken: false,
        skipUnauthorizedHook: true,
        rawResponse: true,
        signal,
      })
    },

    /** 获取公开客户端与运行时配置（Turnstile 开关、邮箱冷却秒数等） */
    getClients(signal?: AbortSignal): Promise<PublicClientsConfig> {
      return http.request('/api/clients', {
        method: 'GET',
        useStoredToken: false,
        skipUnauthorizedHook: true,
        signal,
      })
    },

    /** 获取指定用户池公开信息 */
    getPoolInfo(poolId: string, signal?: AbortSignal): Promise<PublicPoolInfo> {
      return http.request(`/api/pools/${encodeURIComponent(poolId.trim())}/public`, {
        method: 'GET',
        useStoredToken: false,
        skipUnauthorizedHook: true,
        signal,
      })
    },
  }

  const authApi = {
    /** 跨池探测邮箱或 @username 命中的账号（Identifier-First 登录） */
    lookup(identifier: string, signal?: AbortSignal): Promise<LookupAccountResponse> {
      return http.request('/api/auth/lookup', {
        method: 'POST',
        body: { identifier: identifier.trim() },
        useStoredToken: false,
        skipUnauthorizedHook: true,
        signal,
      })
    },

    /** 发送邮箱验证码（登录/注册/重置密码通用） */
    sendEmailCode(
      payload: SendEmailCodeRequest,
      signal?: AbortSignal
    ): Promise<SendCodeResponse> {
      return http.request('/api/auth/email/send-code', {
        method: 'POST',
        body: withIdentityScope({
          ...payload,
          email: payload.email.trim(),
        }),
        useStoredToken: false,
        skipUnauthorizedHook: true,
        signal,
      })
    },

    /** 邮箱 + 验证码 + 密码注册（支持传 username；不裁剪密码首尾空格） */
    async register(
      payload: EmailRegisterRequest,
      callOpts?: YunoPassAuthCallOptions
    ): Promise<LoginResponse> {
      const res = await http.request<LoginResponse>('/api/auth/register', {
        method: 'POST',
        body: withIdentityScope({
          ...payload,
          email: payload.email.trim(),
          ...(payload.code !== undefined ? { code: payload.code.trim() } : {}),
          ...(payload.nickname !== undefined ? { nickname: payload.nickname.trim() } : {}),
          ...(payload.username !== undefined && payload.username.trim()
            ? { username: payload.username.trim() }
            : {}),
        }),
        useStoredToken: false,
        skipUnauthorizedHook: true,
        signal: callOpts?.signal,
      })
      return applyTokenIfAuto(res, callOpts?.autoStoreToken ?? true)
    },

    /** 邮箱验证码快捷登录 */
    async emailLogin(
      payload: EmailLoginRequest,
      callOpts?: YunoPassAuthCallOptions
    ): Promise<LoginResponse> {
      const res = await http.request<LoginResponse>('/api/auth/email/login', {
        method: 'POST',
        body: withIdentityScope({
          ...payload,
          email: payload.email.trim(),
          ...(payload.code !== undefined ? { code: payload.code.trim() } : {}),
          ...(payload.nickname !== undefined ? { nickname: payload.nickname.trim() } : {}),
        }),
        useStoredToken: false,
        skipUnauthorizedHook: true,
        signal: callOpts?.signal,
      })
      return applyTokenIfAuto(res, callOpts?.autoStoreToken ?? true)
    },

    /** 邮箱或用户名 + 密码登录（不裁剪密码首尾空格） */
    async login(
      payload: PasswordLoginRequest,
      callOpts?: YunoPassAuthCallOptions
    ): Promise<LoginResponse> {
      const rawIdentifier = (payload.identifier ?? payload.email ?? '').trim()
      const isEmail = rawIdentifier.includes('@') && !rawIdentifier.startsWith('@')
      const res = await http.request<LoginResponse>('/api/auth/email/password-login', {
        method: 'POST',
        body: withIdentityScope({
          ...(isEmail ? { email: rawIdentifier } : {}),
          identifier: rawIdentifier,
          password: payload.password,
          ...(payload.user_pool_id !== undefined ? { user_pool_id: payload.user_pool_id } : {}),
          ...(payload.client_id !== undefined ? { client_id: payload.client_id } : {}),
        }),
        useStoredToken: false,
        skipUnauthorizedHook: true,
        signal: callOpts?.signal,
      })
      return applyTokenIfAuto(res, callOpts?.autoStoreToken ?? true)
    },

    /** 通过邮箱验证码重置密码 */
    resetPassword(payload: ResetPasswordRequest, signal?: AbortSignal): Promise<null> {
      return http.request('/api/auth/email/reset-password', {
        method: 'POST',
        body: withIdentityScope({
          ...payload,
          email: payload.email.trim(),
          code: payload.code.trim(),
        }),
        useStoredToken: false,
        skipUnauthorizedHook: true,
        signal,
      })
    },

    /** 发送短信验证码 */
    sendPhoneCode(
      payload: SendPhoneCodeRequest,
      signal?: AbortSignal
    ): Promise<SendCodeResponse> {
      return http.request('/api/auth/phone/send-code', {
        method: 'POST',
        body: withIdentityScope({
          ...payload,
          phone: payload.phone.trim(),
        }),
        useStoredToken: false,
        skipUnauthorizedHook: true,
        signal,
      })
    },

    /** 手机号 + 验证码登录 */
    async phoneLogin(
      payload: PhoneLoginRequest,
      callOpts?: YunoPassAuthCallOptions
    ): Promise<LoginResponse> {
      const res = await http.request<LoginResponse>('/api/auth/phone/login', {
        method: 'POST',
        body: withIdentityScope({
          ...payload,
          phone: payload.phone.trim(),
          code: payload.code.trim(),
        }),
        useStoredToken: false,
        skipUnauthorizedHook: true,
        signal: callOpts?.signal,
      })
      return applyTokenIfAuto(res, callOpts?.autoStoreToken ?? true)
    },

    /** 构造第三方 OAuth 登录跳转地址 */
    getOAuthLoginUrl(
      provider: string,
      query?: Record<string, string | number | boolean | undefined>
    ): string {
      const url = new URL(`${http.baseUrl}/api/auth/${encodeURIComponent(provider)}/login`)
      if (defaultClientId && query?.client_id === undefined) {
        url.searchParams.set('client_id', defaultClientId)
      }
      if (query) {
        for (const [k, v] of Object.entries(query)) {
          if (v !== undefined) url.searchParams.set(k, String(v))
        }
      }
      return url.toString()
    },

    /** 清除本地存储的用户令牌 */
    logout(): void {
      http.clearToken()
    },
  }

  const userApi = {
    /** 获取当前登录用户完整资料 */
    getProfile(callOpts?: YunoPassTokenCallOptions): Promise<UserProfile> {
      return http.request('/api/user/profile', {
        method: 'GET',
        ...userReqOptions(callOpts),
      })
    },

    /** 更新用户资料（avatar_url / banner_url 传空字符串 "" 表示清空） */
    updateProfile(
      payload: UpdateProfileRequest,
      callOpts?: YunoPassTokenCallOptions
    ): Promise<null> {
      const body: Record<string, string> = {}
      if (payload.nickname !== undefined) body.nickname = payload.nickname.trim()
      if (payload.username !== undefined) body.username = payload.username.trim()
      if (payload.avatar_url !== undefined) body.avatar_url = payload.avatar_url.trim()
      if (payload.banner_url !== undefined) body.banner_url = payload.banner_url.trim()

      return http.request('/api/user/profile', {
        method: 'POST',
        body,
        ...userReqOptions(callOpts),
      })
    },

    /** 发送换绑邮箱验证码 */
    sendChangeEmailCode(
      payload: SendChangeEmailCodeRequest,
      callOpts?: YunoPassTokenCallOptions
    ): Promise<SendCodeResponse> {
      return http.request('/api/user/email/send-code', {
        method: 'POST',
        body: {
          new_email: payload.new_email.trim(),
          ...(payload.turnstile_token ? { turnstile_token: payload.turnstile_token } : {}),
        },
        ...userReqOptions(callOpts),
      })
    },

    /** 提交换绑邮箱（若未显式传入 token，则自动用返回的新 JWT 覆盖本地存储） */
    async changeEmail(
      payload: ChangeEmailRequest,
      callOpts?: YunoPassTokenCallOptions
    ): Promise<ChangeEmailResponse> {
      const res = await http.request<ChangeEmailResponse>('/api/user/email/change', {
        method: 'POST',
        body: {
          new_email: payload.new_email.trim(),
          code: payload.code.trim(),
        },
        ...userReqOptions(callOpts),
      })
      if (callOpts?.token === undefined && res?.token) {
        http.setToken(res.token)
      }
      return res
    },

    /** 设置或修改登录密码（不裁剪首尾空格） */
    setPassword(
      payload: SetPasswordRequest,
      callOpts?: YunoPassTokenCallOptions
    ): Promise<null> {
      return http.request('/api/user/password', {
        method: 'POST',
        body: {
          ...(payload.old_password !== undefined ? { old_password: payload.old_password } : {}),
          new_password: payload.new_password,
        },
        ...userReqOptions(callOpts),
      })
    },

    /** 上传头像（支持 Blob / File / FormData） */
    uploadAvatar(
      file: FormData | Blob,
      filename?: string,
      callOpts?: YunoPassTokenCallOptions
    ): Promise<string> {
      return http.request('/api/user/avatar', {
        method: 'POST',
        body: buildMediaFormData('avatar', file, filename),
        ...userReqOptions(callOpts),
      })
    },

    /** 上传头图（支持 Blob / File / FormData） */
    uploadBanner(
      file: FormData | Blob,
      filename?: string,
      callOpts?: YunoPassTokenCallOptions
    ): Promise<string> {
      return http.request('/api/user/banner', {
        method: 'POST',
        body: buildMediaFormData('banner', file, filename),
        ...userReqOptions(callOpts),
      })
    },

    /** 构造用户头像直链 */
    getAvatarUrl(userId: string): string {
      return `${http.baseUrl}/api/user/avatar/${encodeURIComponent(userId)}`
    },

    /** 构造用户头图直链 */
    getBannerUrl(userId: string): string {
      return `${http.baseUrl}/api/user/banner/${encodeURIComponent(userId)}`
    },

    /** 解绑第三方 OAuth 账号 */
    unbindProvider(provider: string, callOpts?: YunoPassTokenCallOptions): Promise<null> {
      return http.request(`/api/user/unbind/${encodeURIComponent(provider)}`, {
        method: 'DELETE',
        ...userReqOptions(callOpts),
      })
    },

    /** 移除已授权应用记录 */
    removeConnectedApp(clientId: string, callOpts?: YunoPassTokenCallOptions): Promise<null> {
      return http.request(`/api/user/connected-apps/${encodeURIComponent(clientId)}`, {
        method: 'DELETE',
        ...userReqOptions(callOpts),
      })
    },
  }

  /**
   * 池级管理接口（仅供业务后端/服务端使用，需显式传入池管理凭证 token）
   */
  function createPoolAdminApi(adminToken: string) {
    const adminOpts = (signal?: AbortSignal): RequestOptions => ({
      token: adminToken,
      useStoredToken: false,
      skipUnauthorizedHook: true,
      signal,
    })

    return {
      status(signal?: AbortSignal): Promise<PoolAdminStatusResponse> {
        return http.request('/api/pool-admin/status', {
          method: 'GET',
          ...adminOpts(signal),
        })
      },

      listUsers(
        query?: PoolAdminListUsersQuery,
        signal?: AbortSignal
      ): Promise<PoolAdminListUsersResponse> {
        return http.request('/api/pool-admin/users', {
          method: 'GET',
          query: query as Record<string, string | number | boolean | undefined>,
          ...adminOpts(signal),
        })
      },

      getUser(userId: string, signal?: AbortSignal): Promise<PoolAdminUserItem> {
        return http.request(`/api/pool-admin/users/${encodeURIComponent(userId)}`, {
          method: 'GET',
          ...adminOpts(signal),
        })
      },

      createUser(
        payload: PoolAdminCreateUserRequest,
        signal?: AbortSignal
      ): Promise<PoolAdminUserItem> {
        return http.request('/api/pool-admin/users', {
          method: 'POST',
          body: payload,
          ...adminOpts(signal),
        })
      },

      updateUser(
        userId: string,
        payload: PoolAdminUpdateUserRequest,
        signal?: AbortSignal
      ): Promise<PoolAdminUserItem> {
        return http.request(`/api/pool-admin/users/${encodeURIComponent(userId)}`, {
          method: 'PUT',
          body: payload,
          ...adminOpts(signal),
        })
      },

      deleteUser(userId: string, signal?: AbortSignal): Promise<null> {
        return http.request(`/api/pool-admin/users/${encodeURIComponent(userId)}`, {
          method: 'DELETE',
          ...adminOpts(signal),
        })
      },

      uploadAvatar(
        userId: string,
        file: FormData | Blob,
        filename?: string,
        signal?: AbortSignal
      ): Promise<string> {
        return http.request(`/api/pool-admin/users/${encodeURIComponent(userId)}/avatar`, {
          method: 'POST',
          body: buildMediaFormData('avatar', file, filename),
          ...adminOpts(signal),
        })
      },

      uploadBanner(
        userId: string,
        file: FormData | Blob,
        filename?: string,
        signal?: AbortSignal
      ): Promise<string> {
        return http.request(`/api/pool-admin/users/${encodeURIComponent(userId)}/banner`, {
          method: 'POST',
          body: buildMediaFormData('banner', file, filename),
          ...adminOpts(signal),
        })
      },
    }
  }

  return {
    baseUrl: http.baseUrl,
    clientId: defaultClientId,
    userPoolId: defaultPoolId,
    getToken: () => http.getToken(),
    setToken: (token: string | null) => http.setToken(token),
    clearToken: () => http.clearToken(),
    public: publicApi,
    auth: authApi,
    user: userApi,
    poolAdmin: createPoolAdminApi,
    /** 底层请求方法，供未来新增实验性接口直接复用 */
    rawRequest: <T>(path: string, reqOpts?: RequestOptions) => http.request<T>(path, reqOpts),
  }
}

export type YunoPassClient = ReturnType<typeof createYunoPassClient>
