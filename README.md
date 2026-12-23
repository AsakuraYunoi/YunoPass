# YunoPass

基于 **Rust (Axum + Tokio + SQLite)** 与 **Vue 3 + TypeScript** 构建的自托管统一身份认证、用户账户门户与 OAuth 2.0 + PKCE 授权中心。

本仓库目前公开托管项目概览与前端无界面 TypeScript SDK（`@asakurayunoi/yunopass-sdk`）。

**技术栈**：Rust 2021 · Axum 0.7 · Tokio · SQLite (WAL) · Vue 3.5 · TypeScript · Docker

---

## 核心特性

- **统一账户门户**：支持邮箱密码登录 / 注册、邮箱验证码登录、个人资料编辑、头像与横幅上传、已授权应用管理及第三方账号绑定。
- **OAuth 2.0 + PKCE 授权中心**：支持授权码模式（`S256` PKCE）、Refresh Token 单次轮换、令牌校验与吊销，兼容 Web、`chrome-extension://`、`chromiumapp.org`、`tauri://` 等多端回调协议。
- **多租户分用户池隔离**：按业务应用划分独立用户池，账号、用户名与媒体存储目录彼此隔离。
- **第三方登录与防滥用**：内置 Google / GitHub OAuth 登录绑定、SMTP 发信、频率限制、域名黑白名单、Cloudflare Turnstile 人机验证与自定义 HTML 邮件模板。
- **应用级池管理 API（`poolAdmin`）**：业务后端可通过服务端凭据安全管理所属用户池内的用户，严格禁止跨池读写或迁移。
- **无界面 TypeScript SDK**：零第三方运行时依赖，帮助各业务应用 100% 自由编写原生登录、注册与资料 UI。

---

## 架构概览

```mermaid
flowchart LR
    Client["Web / 桌面端 / 移动客户端"]
    SDK["@asakurayunoi/yunopass-sdk"]
    App["YunoPass 服务<br/>Axum API + Vue 3 SPA"]
    Biz["业务后端 (BFF)"]
    DB["SQLite + 用户池媒体目录"]

    Client --> SDK
    SDK -- "1. 直连认证 / 资料管理" --> App
    Client -- "2. 标准 OAuth2 + PKCE 授权" --> App
    Biz -- "3. 换票与池级用户管理<br/>(/oauth/token, /api/pool-admin/*)" --> App
    App --> DB
```

---

## 安装 SDK（GitHub Packages）

`@asakurayunoi/yunopass-sdk` 托管于 **GitHub Packages**（未发布至 npmjs.com 公共源），安装前需配置一次 scope 源与访问令牌。

### 1. 在消费项目中配置 `.npmrc`

在项目根目录（或 `frontend/.npmrc`）新增一行（不含密钥，可安全提交至 Git）：

```ini
@asakurayunoi:registry=https://npm.pkg.github.com
```

### 2. 在本机配置认证 Token

需要一个具备 `read:packages` 权限的 GitHub Token。推荐使用已登录的 `gh` CLI 直接写入 `~/.npmrc`：

```bash
gh auth refresh -s read:packages
echo "//npm.pkg.github.com/:_authToken=$(gh auth token)" >> ~/.npmrc
```

> 请勿将 `_authToken` 提交到代码仓库或项目内的 `.npmrc` 文件中。

### 3. 安装依赖

```bash
npm install @asakurayunoi/yunopass-sdk
# 或使用 pnpm
pnpm add @asakurayunoi/yunopass-sdk
```

详细的初始化、登录注册、验证码、Turnstile 复位、资料修改、`poolAdmin` 及错误处理方法，请参阅 **[sdk/README.md](sdk/README.md)**。

---

## 仓库目录

```text
YunoPass/
├── README.md        # 项目概览与 SDK 安装说明
└── sdk/             # @asakurayunoi/yunopass-sdk 源码、类型定义、单元测试与调用文档
    ├── README.md
    ├── package.json
    ├── tsconfig.json
    ├── src/
    └── test/
```
