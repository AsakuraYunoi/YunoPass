# `@asakurayunoi/yunopass-sdk`

YunoPass 无界面（Headless）TypeScript SDK，零第三方运行时依赖。  
各应用可以 100% 自由编写自己风格的原生登录、注册与个人资料 UI，只需通过本 SDK 统一完成接口调用、规则校验、错误处理与令牌管理。

## 安装（GitHub Packages）

本包托管于 GitHub Packages（未发布到 npmjs.com），安装步骤如下：

1. 在项目根目录或 `frontend/.npmrc` 中添加 scope 源映射（不含 Token，可安全提交）：

   ```ini
   @asakurayunoi:registry=https://npm.pkg.github.com
   ```

2. 在开发者本机 `~/.npmrc` 中注入带 `read:packages` 权限的 GitHub Token：

   ```bash
   gh auth refresh -s read:packages
   echo "//npm.pkg.github.com/:_authToken=$(gh auth token)" >> ~/.npmrc
   ```

3. 安装包：

   ```bash
   npm install @asakurayunoi/yunopass-sdk
   # 或
   pnpm add @asakurayunoi/yunopass-sdk
   ```

---

## 快速初始化

```ts
import {
  createYunoPassClient,
  createLocalStorageTokenStorage,
} from '@asakurayunoi/yunopass-sdk'

export const yunopass = createYunoPassClient({
  baseUrl: 'https://auth.example.com',
  clientId: 'your_client_id',
  tokenStorage: createLocalStorageTokenStorage('my_app_yunopass_token'),
  // 任意携带用户令牌的接口返回 401 时自动清理本地令牌并触发此回调
  onUnauthorized() {
    // 在这里切换回“请重新登录”状态
  },
})
```

> SSR / Node / 测试环境可改用 `createMemoryTokenStorage()`。

---

## 常见调用场景

### 1. 发送验证码（注意 Turnstile 复位）

```ts
import { isYunoPassError, validateEmail } from '@asakurayunoi/yunopass-sdk'

const emailCheck = validateEmail(emailInput)
if (!emailCheck.ok) {
  error = emailCheck.error
  return
}

try {
  await yunopass.auth.sendEmailCode({
    email: emailCheck.value!,
    turnstile_token: turnstileToken || undefined,
  })
} catch (err) {
  if (isYunoPassError(err)) {
    error = err.isRateLimited() ? '发送太频繁，请稍后再试' : err.message
  }
} finally {
  // 无论成功或失败，一次性 Turnstile token 都必须重置，防止改邮箱重发时报错
  turnstileRef.value?.reset()
}
```

### 2. 注册与登录（原生表单校验对齐后端）

```ts
import {
  validateLoginIdentifier,
  validatePassword,
  validateUsername,
  validateCode,
} from '@asakurayunoi/yunopass-sdk'

// 注册前校验（密码按 UTF-8 字节检查，兼容 bcrypt 72 字节上限，绝不 trim）
const u = validateUsername(usernameInput)
const p = validatePassword(passwordInput)
const c = validateCode(codeInput)

if (u.ok && p.ok && c.ok) {
  const loginData = await yunopass.auth.register({
    username: u.value,
    email: emailCheck.value!,
    code: c.value,
    password: p.value,
    nickname: nicknameInput.trim(),
  })
  // loginData.token 已自动写入 tokenStorage
}

// 登录支持邮箱或自定义用户名
const id = validateLoginIdentifier(identifierInput)
if (id.ok && p.ok) {
  await yunopass.auth.login({
    identifier: id.value,
    password: p.value,
  })
}
```

### 3. 修改资料与清空头像 / 头图

- **未传字段（`undefined`）**：保持原值不变。
- **传空字符串（`""`）**：显式清空。

```ts
await yunopass.user.updateProfile({
  nickname: '新昵称',
  avatar_url: '', // 清空头像
})
```

### 4. 业务后端池级管理（`poolAdmin`）

`poolAdmin(adminToken)` 会强制隔离浏览器/用户令牌，不会误触 `onUnauthorized`，**仅限业务后端服务端调用，切勿在浏览器暴露密钥**：

```ts
const admin = yunopass.poolAdmin(process.env.YUNOPASS_POOL_ADMIN_TOKEN!)
const { users, total } = await admin.listUsers({ page: 1, limit: 50 })
```

---

## 错误处理

所有请求失败都会抛出 `YunoPassError`：

- `err.status`：HTTP 状态码（网络/超时为 `0`）
- `err.errorCode`：结构化错误码（优先使用后端返回的 `error_code`，否则按状态码映射）
- `err.requestId`：透传的 `X-Request-Id`，方便跨服务排查日志
- 便捷判断方法：
  - `err.isUnauthorized()`
  - `err.isForbidden()`
  - `err.isNotFound()`
  - `err.isConflict()`
  - `err.isRateLimited()`
  - `err.isTimeout()`
  - `err.isNetworkError()`

---

## 本地构建、测试与打包

```bash
npm run typecheck   # TypeScript 类型检查
npm run build       # 编译输出至 dist/
npm test            # 运行单元测试（node --test）
```

在 `YunoPass` 仓库根目录也可使用独立脚本一键构建、测试并打包/发布到 GitHub Packages：

```bash
./DevTools/package/package_sdk.sh               # 生成 .tgz 至 release-sdk/
./DevTools/package/package_sdk.sh --dry-run     # 预演发布内容
./DevTools/package/package_sdk.sh --publish     # 正式发布至 GitHub Packages
```
