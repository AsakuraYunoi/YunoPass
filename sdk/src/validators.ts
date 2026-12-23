/**
 * 校验常量：与 YunoPass 后端（bcrypt 72 字节上限 & user_db::validate_username）保持一致
 */
export const USERNAME_MIN_LENGTH = 3
export const USERNAME_MAX_LENGTH = 32
export const PASSWORD_MIN_CHARS = 6
export const PASSWORD_MAX_BYTES = 72
export const NICKNAME_MAX_LENGTH = 64
export const EMAIL_MAX_LENGTH = 254

export interface ValidationResult<T = string> {
  ok: boolean
  /** 校验通过后的规范化值（密码绝不做 trim） */
  value?: T
  /** 失败原因（可直接用于 UI 提示） */
  error?: string
}

const textEncoder = new TextEncoder()

/**
 * 计算字符串的 UTF-8 字节长度（避免 JS UTF-16 .length 对中文/emoji 的误判）
 */
export function getUtf8ByteLength(value: string): number {
  return textEncoder.encode(value).length
}

/**
 * 计算 Unicode 字符数（与 Rust str::chars().count() 语义一致）
 */
export function getCharCount(value: string): number {
  return Array.from(value).length
}

/**
 * 校验邮箱地址
 */
export function validateEmail(raw: string): ValidationResult {
  const normalized = raw.trim().toLowerCase()
  if (!normalized || normalized.length > EMAIL_MAX_LENGTH) {
    return { ok: false, error: '请输入有效的邮箱地址' }
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
    return { ok: false, error: '请输入有效的邮箱地址' }
  }
  return { ok: true, value: normalized }
}

/**
 * 校验并规范化用户名（与 YunoPass 后端 validate_username 规则一致）
 * - 允许带或不带前缀 @，统一转为小写
 * - 长度 3–32 位
 * - 须以英文字母或数字开头
 * - 仅允许小写英文字母、数字、下划线 (_) 与短横线 (-)
 */
export function validateUsername(raw: string): ValidationResult {
  const cleaned = raw.trim().replace(/^@+/, '').toLowerCase()
  if (cleaned.length < USERNAME_MIN_LENGTH || cleaned.length > USERNAME_MAX_LENGTH) {
    return {
      ok: false,
      error: `用户名长度需在 ${USERNAME_MIN_LENGTH} 到 ${USERNAME_MAX_LENGTH} 个字符之间`,
    }
  }
  if (!/^[a-z0-9]/.test(cleaned)) {
    return { ok: false, error: '用户名必须以英文字母或数字开头' }
  }
  if (!/^[a-z0-9_-]+$/.test(cleaned)) {
    return { ok: false, error: '用户名仅支持英文字母、数字、下划线 (_) 与短横线 (-)' }
  }
  return { ok: true, value: cleaned }
}

/**
 * 校验登录标识（合法邮箱或合法用户名）
 */
export function validateLoginIdentifier(raw: string): ValidationResult {
  const trimmed = raw.trim()
  if (!trimmed) {
    return { ok: false, error: '请输入邮箱或用户名' }
  }
  if (trimmed.includes('@') && !trimmed.startsWith('@')) {
    return validateEmail(trimmed)
  }
  return validateUsername(trimmed)
}

/**
 * 校验密码：下限按 Unicode 字符数（与 Rust chars().count() >= 6 一致），
 * 上限按 UTF-8 字节数（<= 72 字节，兼容 bcrypt），绝不裁剪首尾空格
 */
export function validatePassword(
  raw: string,
  options: { minChars?: number; maxBytes?: number } = {}
): ValidationResult {
  const minChars = options.minChars ?? PASSWORD_MIN_CHARS
  const maxBytes = options.maxBytes ?? PASSWORD_MAX_BYTES

  if (!raw || raw.trim().length === 0) {
    return { ok: false, error: '密码不能全为空格' }
  }
  if (getCharCount(raw) < minChars) {
    return { ok: false, error: `密码长度至少需要 ${minChars} 个字符` }
  }
  if (getUtf8ByteLength(raw) > maxBytes) {
    return {
      ok: false,
      error: `密码长度不能超过 ${maxBytes} 字节（中文/符号占多个字节）`,
    }
  }
  return { ok: true, value: raw }
}

/**
 * 校验数字验证码（4–8 位）
 */
export function validateCode(raw: string): ValidationResult {
  const cleaned = raw.trim()
  if (!/^\d{4,8}$/.test(cleaned)) {
    return { ok: false, error: '请输入有效的数字验证码' }
  }
  return { ok: true, value: cleaned }
}

/**
 * 校验昵称（非空、无控制字符、Unicode 字符数不超限）
 */
export function validateNickname(
  raw: string,
  maxLength: number = NICKNAME_MAX_LENGTH
): ValidationResult {
  const cleaned = raw.trim()
  if (!cleaned) {
    return { ok: false, error: '昵称不能为空' }
  }
  if (getCharCount(cleaned) > maxLength) {
    return { ok: false, error: `昵称长度不能超过 ${maxLength} 个字符` }
  }
  if (/[\u0000-\u001f\u007f]/.test(cleaned)) {
    return { ok: false, error: '昵称包含非法控制字符' }
  }
  return { ok: true, value: cleaned }
}

/**
 * 判断是否为占位邮箱（如 null+123@test.com）
 */
export function isPlaceholderEmail(email?: string | null): boolean {
  if (!email) return true
  return /^null\+\d+@test\.com$/i.test(email.trim())
}
