import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createYunoPassClient,
  createMemoryTokenStorage,
  isYunoPassError,
  YunoPassErrorCode,
  validateEmail,
  validateUsername,
  validateLoginIdentifier,
  validatePassword,
  validateNickname,
  validateCode,
  isPlaceholderEmail,
  getUtf8ByteLength,
  getCharCount,
} from '../dist/index.js'

function mockJsonResponse(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  })
}

test('validators align strictly with YunoPass backend rules', () => {
  assert.equal(validateEmail('Test@Example.COM').value, 'test@example.com')
  assert.equal(validateEmail('invalid').ok, false)

  assert.equal(validateUsername('@XiaoMing_26').value, 'xiaoming_26')
  assert.equal(validateUsername('1234567').value, '1234567')
  assert.equal(validateUsername('_bad').ok, false)
  assert.equal(validateUsername('ab').ok, false)
  assert.equal(validateUsername('中文名').ok, false)

  assert.equal(validateLoginIdentifier('a@b.com').value, 'a@b.com')
  assert.equal(validateLoginIdentifier('xiaoming_26').value, 'xiaoming_26')

  // 下限按 Unicode 字符数（>= 6），上限按 UTF-8 字节（<= 72），绝不 trim
  assert.equal(validatePassword('密码').ok, false) // 2 字符 6 字节，必须拦截
  assert.equal(validatePassword('      ').ok, false)
  assert.equal(validatePassword(' abc1 ').value, ' abc1 ') // 6 字符，保留首尾空格
  assert.equal(validatePassword('中'.repeat(24)).ok, true) // 24 字符 72 字节
  assert.equal(validatePassword('中'.repeat(25)).ok, false) // 25 字符 75 字节
  assert.equal(getUtf8ByteLength('中'), 3)
  assert.equal(getCharCount('😀a'), 2)

  // 昵称上限 64 Unicode 字符 + 拦截控制字符
  assert.equal(validateNickname('a'.repeat(64)).ok, true)
  assert.equal(validateNickname('a'.repeat(65)).ok, false)
  assert.equal(validateNickname('hi\nworld').ok, false)

  assert.equal(validateCode(' 123456 ').value, '123456')
  assert.equal(validateCode('12ab').ok, false)

  assert.equal(isPlaceholderEmail('null+12345@test.com'), true)
  assert.equal(isPlaceholderEmail('user@example.com'), false)
})

test('default requests omit X-Request-Id for CORS safety; opt-in enables it', async () => {
  const seenHeaders = []
  const fakeFetch = async (_url, init) => {
    seenHeaders.push(init.headers)
    return mockJsonResponse({ status: 'ok', service: 'YunoPass', version: '0.1.0' })
  }

  const defaultClient = createYunoPassClient({ baseUrl: 'https://auth.test', fetch: fakeFetch })
  const health = await defaultClient.public.health()
  assert.equal(health.status, 'ok')
  assert.equal(seenHeaders[0]['X-Request-Id'], undefined)

  const traceClient = createYunoPassClient({
    baseUrl: 'https://auth.test',
    sendRequestId: true,
    fetch: fakeFetch,
  })
  await traceClient.public.health()
  assert.ok(seenHeaders[1]['X-Request-Id'])
})

test('register sends username, stores token, and preserves code:0/200 compatibility', async () => {
  const calls = []
  const storage = createMemoryTokenStorage()
  const client = createYunoPassClient({
    baseUrl: 'https://auth.test',
    clientId: 'ymtv',
    tokenStorage: storage,
    fetch: async (url, init) => {
      calls.push({ url, body: init.body ? JSON.parse(init.body) : undefined })
      return mockJsonResponse({
        code: 0,
        message: 'ok',
        data: {
          token: 'jwt_reg_1',
          token_type: 'Bearer',
          expires_in: 3600,
          user: {
            id: 'u1',
            uid: 1,
            username: 'xiaoming_26',
            email: 'xm@test.com',
            nickname: '小明',
            avatar_url: null,
            user_pool_id: 'default',
            user_pool_name: '默认',
          },
        },
      })
    },
  })

  await client.auth.register({
    username: 'xiaoming_26',
    email: 'xm@test.com',
    code: '123456',
    password: '  pass12  ',
    nickname: '小明',
  })

  assert.equal(calls[0].body.username, 'xiaoming_26')
  assert.equal(calls[0].body.client_id, 'ymtv')
  assert.equal(calls[0].body.password, '  pass12  ')
  assert.equal(storage.getToken(), 'jwt_reg_1')
})

test('401 clears stored token and calls onUnauthorized only for authenticated calls', async () => {
  const storage = createMemoryTokenStorage('expired_jwt')
  let unauthorizedCalls = 0
  const client = createYunoPassClient({
    baseUrl: 'https://auth.test',
    tokenStorage: storage,
    onUnauthorized: () => {
      unauthorizedCalls += 1
    },
    fetch: async () => mockJsonResponse({ code: 401, message: 'unauthorized', data: null }, 401),
  })

  // 登录页输错密码返回 401 不应清掉原有存储令牌或触发回调
  await assert.rejects(
    () => client.auth.login({ identifier: 'a@b.com', password: 'wrong' }),
    (err) => isYunoPassError(err) && err.isUnauthorized()
  )
  assert.equal(storage.getToken(), 'expired_jwt')
  assert.equal(unauthorizedCalls, 0)

  // poolAdmin 返回 401 也不应清掉用户令牌或触发回调
  await assert.rejects(() => client.poolAdmin('bad_admin').status())
  assert.equal(storage.getToken(), 'expired_jwt')
  assert.equal(unauthorizedCalls, 0)

  // 携带存储令牌的用户接口返回 401 应清令牌并触发回调
  await assert.rejects(() => client.user.getProfile())
  assert.equal(storage.getToken(), null)
  assert.equal(unauthorizedCalls, 1)
})

test('updateProfile preserves empty string for clearing avatar/banner and upload sends FormData', async () => {
  const seen = []
  const client = createYunoPassClient({
    baseUrl: 'https://auth.test',
    tokenStorage: createMemoryTokenStorage('tok'),
    fetch: async (_url, init) => {
      seen.push({ headers: init.headers, body: init.body })
      return mockJsonResponse({ code: 200, message: 'ok', data: null })
    },
  })

  await client.user.updateProfile({ nickname: '新名字', avatar_url: '' })
  assert.deepEqual(JSON.parse(seen[0].body), { nickname: '新名字', avatar_url: '' })

  const blob = new Blob(['fakeimg'], { type: 'image/png' })
  await client.user.uploadAvatar(blob, 'a.png')
  assert.ok(seen[1].body instanceof FormData)
  assert.equal(seen[1].headers['Content-Type'], undefined)
})

test('timeout maps to YunoPassErrorCode.TIMEOUT', async () => {
  const client = createYunoPassClient({
    baseUrl: 'https://auth.test',
    timeoutMs: 20,
    fetch: (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
      }),
  })

  await assert.rejects(
    () => client.public.health(),
    (err) => isYunoPassError(err) && err.isTimeout() && err.errorCode === YunoPassErrorCode.TIMEOUT
  )
})
