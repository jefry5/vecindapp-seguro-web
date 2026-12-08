import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'
import { resolve } from 'node:path'

class MemoryStorage {
  values = new Map()
  blocked = false
  removeBlocked = false
  blockedKeys = new Set()
  getItem(key) {
    if (this.blocked) throw new Error('blocked')
    return this.values.get(key) ?? null
  }
  setItem(key, value) {
    if (this.blocked || this.blockedKeys.has(key)) throw new Error('blocked')
    this.values.set(key, String(value))
  }
  removeItem(key) {
    if (this.blocked || this.removeBlocked) throw new Error('blocked')
    this.values.delete(key)
  }
}

const localStorage = new MemoryStorage()
const sessionStorage = new MemoryStorage()
let onStorage
globalThis.window = {
  localStorage,
  sessionStorage,
  addEventListener: (name, callback) => {
    if (name === 'storage') onStorage = callback
  },
}
const mainWindow = globalThis.window

let server
let http
let access
let session
let storage
const account = {
  id: 'account',
  name: 'Authority',
  email: 'test@example.invalid',
  role: 'autoridad',
  scope: { business_ids: [], institution_id: null, region_ids: [] },
  status: 'active',
  scope_label: null,
}
const response = (status, body) =>
  new Response(body ? JSON.stringify(body) : null, { status })

before(async () => {
  server = await createServer({
    configFile: false,
    envDir: false,
    server: { middlewareMode: true, ws: false },
    optimizeDeps: { noDiscovery: true },
    appType: 'custom',
    resolve: { alias: { '@': resolve('src') } },
    define: {
      'import.meta.env.VITE_API_BASE_URL': JSON.stringify(
        'https://test.invalid',
      ),
    },
  })
  http = await server.ssrLoadModule('/src/shared/api/httpClient.ts')
  access = await server.ssrLoadModule('/src/features/acceso/api.ts')
  session = await server.ssrLoadModule('/src/shared/api/session.ts')
  storage = await server.ssrLoadModule('/src/shared/api/sessionStorage.ts')
})

after(async () => {
  await server?.close()
})

test('HTTP: 401 cancelado ignorado por fetch no invalida sesión temporal ni persistente', async () => {
  for (const remember of [false, true]) {
    http.setSessionToken('fake-cancelled', remember)
    const controller = new AbortController()
    let finish
    globalThis.fetch = () =>
      new Promise((resolve) => {
        finish = resolve
      })
    const request = http.apiRequest('/api/v1/me', { signal: controller.signal })
    controller.abort()
    finish(response(401, { code: 'UNAUTHORIZED', message: 'expired' }))
    await assert.rejects(request, { name: 'AbortError' })
    assert.equal(http.hasSessionToken(), true)
    http.clearSessionToken()
  }
})

test('HTTP: respuesta exitosa cancelada se descarta incluso durante lectura del cuerpo', async () => {
  http.setSessionToken('fake-success')
  const controller = new AbortController()
  let finish
  globalThis.fetch = async () => ({
    status: 200,
    ok: true,
    json: () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  })
  const request = http.apiRequest('/api/v1/me', { signal: controller.signal })
  while (!finish) await new Promise((resolve) => setImmediate(resolve))
  controller.abort()
  finish({ ok: true })
  await assert.rejects(request, { name: 'AbortError' })
  assert.equal(http.hasSessionToken(), true)
  http.clearSessionToken()
})

test('HTTP: cancelada y 401 vigente coexisten; 401 vigente invalida sesión', async () => {
  http.setSessionToken('fake-concurrent')
  const controller = new AbortController()
  let finish
  globalThis.fetch = () =>
    new Promise((resolve) => {
      finish = resolve
    })
  const cancelled = http.apiRequest('/api/v1/me', { signal: controller.signal })
  controller.abort()
  finish(response(401, { code: 'UNAUTHORIZED', message: 'expired' }))
  await assert.rejects(cancelled, { name: 'AbortError' })
  assert.equal(http.hasSessionToken(), true)
  globalThis.fetch = async () =>
    response(401, { code: 'UNAUTHORIZED', message: 'expired' })
  await assert.rejects(http.apiRequest('/api/v1/me'), { status: 401 })
  assert.equal(http.hasSessionToken(), false)
})

test('HTTP: señal ya cancelada, 403 y 5xx conservan la sesión', async () => {
  http.setSessionToken('fake-status')
  const controller = new AbortController()
  controller.abort()
  globalThis.fetch = async () => response(200, { ok: true })
  await assert.rejects(
    http.apiRequest('/api/v1/me', { signal: controller.signal }),
    { name: 'AbortError' },
  )
  for (const status of [403, 503]) {
    globalThis.fetch = async () =>
      response(status, { code: 'ERROR', message: 'error' })
    await assert.rejects(http.apiRequest('/api/v1/me'), { status })
    assert.equal(http.hasSessionToken(), true)
  }
  globalThis.fetch = async () => response(200, { ok: true })
  assert.deepEqual(await http.apiRequest('/api/v1/me'), { ok: true })
  http.clearSessionToken()
})

test('login temporal y persistente envían remember y guardan el token elegido', async () => {
  for (const remember of [false, true]) {
    globalThis.fetch = async (_url, options) => {
      assert.equal(JSON.parse(options.body).remember, remember)
      return response(200, { account, session: 'fake-login-token' })
    }
    await access.login('test@example.invalid', 'fake-password', remember)
    assert.equal(
      (remember ? localStorage : sessionStorage).getItem('vecindapp.session'),
      'fake-login-token',
    )
    assert.deepEqual(storage.readStoredSession(), {
      token: 'fake-login-token',
      kind: remember ? 'local' : 'session',
    })
    http.clearSessionToken()
  }
})

test('al recuperar prevalece la sesión temporal de la pestaña', () => {
  sessionStorage.removeItem('vecindapp.session.policy')
  localStorage.setItem('vecindapp.session', 'fake-persistent')
  sessionStorage.setItem('vecindapp.session', 'fake-temporary')
  assert.equal(storage.readStoredSession().kind, 'session')
  localStorage.removeItem('vecindapp.session')
  sessionStorage.removeItem('vecindapp.session')
})

test('403 y fallo de red conservan la sesión; 401 la invalida', async () => {
  http.setSessionToken('fake-valid', false)
  globalThis.fetch = async () => response(403, {})
  await assert.rejects(
    http.apiRequest('/api/test'),
    (error) => error.status === 403,
  )
  assert.equal(http.hasSessionToken(), true)
  globalThis.fetch = async () => {
    throw new Error('offline')
  }
  await assert.rejects(http.apiRequest('/api/test'), http.NetworkError)
  assert.equal(http.hasSessionToken(), true)
  globalThis.fetch = async () => response(503, {})
  await assert.rejects(
    http.apiRequest('/api/test'),
    (error) => error.status === 503,
  )
  assert.equal(http.hasSessionToken(), true)
  globalThis.fetch = async () => response(401, {})
  await assert.rejects(
    http.apiRequest('/api/test'),
    (error) => error.status === 401,
  )
  assert.equal(http.hasSessionToken(), false)
  assert.equal(sessionStorage.getItem('vecindapp.session'), null)
})

test('un 401 tardío no elimina la nueva sesión', async () => {
  http.setSessionToken('fake-old', false)
  let finish
  globalThis.fetch = () =>
    new Promise((resolveResponse) => {
      finish = resolveResponse
    })
  const pending = http.apiRequest('/api/test')
  http.clearSessionToken()
  http.setSessionToken('fake-new', false)
  finish(response(401, {}))
  await assert.rejects(pending, (error) => error.status === 401)
  assert.equal(http.hasSessionToken(), true)
  assert.equal(sessionStorage.getItem('vecindapp.session'), 'fake-new')
  http.clearSessionToken()
})

test('un 401 del sondeo notifica la invalidación central', async () => {
  http.setSessionToken('fake-poll', false)
  let changes = 0
  const unsubscribe = http.subscribeSession(() => {
    changes += 1
  })
  globalThis.fetch = async () => response(401, {})
  await assert.rejects(http.apiRequest('/api/v1/me/notices?kind=authority'))
  assert.equal(http.hasSessionToken(), false)
  assert.equal(changes, 1)
  unsubscribe()
})

test('un 401 anterior al evento de otra pestaña no elimina el reemplazo', async () => {
  http.setSessionToken('fake-old-persistent', true)
  let finish
  globalThis.fetch = () =>
    new Promise((resolveResponse) => {
      finish = resolveResponse
    })
  const pending = http.apiRequest('/api/test')
  localStorage.setItem('vecindapp.session', 'fake-new-persistent')
  finish(response(401, {}))
  await assert.rejects(pending)
  assert.equal(http.hasSessionToken(), false)
  assert.equal(localStorage.getItem('vecindapp.session'), 'fake-new-persistent')
  http.clearSessionToken()
  localStorage.removeItem('vecindapp.session')
})

test('logout correcto llama al endpoint existente y limpia almacenamiento', async () => {
  http.setSessionToken('fake-logout-success', false)
  globalThis.fetch = async (url, options) => {
    assert.equal(new URL(url).pathname, '/api/v1/access/sessions/current')
    assert.equal(options.method, 'DELETE')
    return response(204)
  }
  await session.logout()
  assert.equal(http.hasSessionToken(), false)
  assert.equal(sessionStorage.getItem('vecindapp.session'), null)
})

test('logout fallido limpia la sesión e informa el error', async () => {
  http.setSessionToken('fake-logout', true)
  globalThis.fetch = async () => {
    throw new Error('offline')
  }
  await assert.rejects(session.logout())
  assert.equal(http.hasSessionToken(), false)
  assert.equal(localStorage.getItem('vecindapp.session'), null)
})

test('almacenamiento bloqueado usa memoria y comunica la limitación', () => {
  sessionStorage.blocked = true
  http.setSessionToken('fake-memory', false)
  assert.equal(http.hasSessionToken(), true)
  assert.equal(http.isPersistenceUnavailable(), true)
  sessionStorage.blocked = false
  http.clearSessionToken()
})

test('cambios de sesión persistente se notifican sin afectar una sesión temporal', () => {
  http.setSessionToken('fake-persistent', true)
  let changes = 0
  const unsubscribe = http.subscribeSession(() => {
    changes += 1
  })
  localStorage.setItem('vecindapp.session', 'fake-replacement')
  onStorage({ storageArea: localStorage, key: 'vecindapp.session' })
  assert.equal(changes, 1)
  assert.equal(http.hasSessionToken(), false)
  localStorage.removeItem('vecindapp.session')
  onStorage({ storageArea: localStorage, key: 'vecindapp.session' })
  assert.equal(http.hasSessionToken(), false)
  http.setSessionToken('fake-temporary', false)
  localStorage.setItem('vecindapp.session', 'fake-unrelated')
  onStorage({ storageArea: localStorage, key: 'vecindapp.session' })
  assert.equal(sessionStorage.getItem('vecindapp.session'), 'fake-temporary')
  http.clearSessionToken()
  localStorage.removeItem('vecindapp.session')
  unsubscribe()
})

test('login fallido no elimina ni envía la sesión anterior', async () => {
  http.setSessionToken('fake-existing', true)
  globalThis.fetch = async (_url, options) => {
    assert.equal(options.headers.Authorization, undefined)
    return response(401, {})
  }
  await assert.rejects(
    access.login('test@example.invalid', 'fake-password', false),
  )
  assert.equal(http.hasSessionToken(), true)
  assert.equal(localStorage.getItem('vecindapp.session'), 'fake-existing')
  http.clearSessionToken()
})

for (const sameAccount of [true, false]) {
  test(`cambio a sesión temporal y cierre no recupera sesión anterior (${sameAccount ? 'misma' : 'otra'} cuenta)`, async () => {
    http.setSessionToken('fake-old-persistent', true)
    globalThis.fetch = async () =>
      response(200, {
        account: sameAccount ? account : { ...account, id: 'other-account' },
        session: 'fake-new-temporary',
      })
    await access.login('test@example.invalid', 'fake-password', false)
    assert.equal(localStorage.getItem('vecindapp.session'), null)
    assert.equal(storage.readStoredSession().token, 'fake-new-temporary')
    http.clearSessionToken()
    assert.equal(storage.readStoredSession(), null)
  })
}

test('recarga antes del evento no adopta la sesión nueva y muestra aviso', async () => {
  http.setSessionToken('fake-old-binding', true)
  localStorage.setItem('vecindapp.session', 'fake-new-shared')
  const originalHandler = onStorage
  const freshServer = await createServer({
    configFile: false,
    envDir: false,
    server: { middlewareMode: true, ws: false },
    optimizeDeps: { noDiscovery: true },
    appType: 'custom',
    define: {
      'import.meta.env.VITE_API_BASE_URL': JSON.stringify(
        'https://test.invalid',
      ),
    },
  })
  try {
    const reloaded = await freshServer.ssrLoadModule(
      '/src/shared/api/httpClient.ts',
    )
    assert.equal(reloaded.hasSessionToken(), false)
    assert.ok(reloaded.getSessionNotice())
    assert.equal(storage.readStoredSession(), null)
    assert.equal(localStorage.getItem('vecindapp.session'), 'fake-new-shared')
  } finally {
    onStorage = originalHandler
    await freshServer.close()
    http.clearSessionToken()
    localStorage.removeItem('vecindapp.session')
  }
})

test('al cerrar sesión temporal coexistente se bloquea la copia persistente', () => {
  localStorage.setItem('vecindapp.session', 'fake-independent')
  http.setSessionToken('fake-temporary', false, null)
  assert.equal(http.hasSessionToken(), true)
  http.clearSessionToken()
  assert.equal(storage.readStoredSession(), null)
  assert.equal(localStorage.getItem('vecindapp.session'), 'fake-independent')
  localStorage.removeItem('vecindapp.session')
})

test('cambiar una sesión temporal no elimina la persistente independiente de otra pestaña', async () => {
  http.setSessionToken('fake-temporary-old', false)
  localStorage.setItem('vecindapp.session', 'fake-independent')
  globalThis.fetch = async () =>
    response(200, { account, session: 'fake-temporary-new' })
  await access.login('test@example.invalid', 'fake-password', false)
  assert.equal(localStorage.getItem('vecindapp.session'), 'fake-independent')
  assert.equal(storage.readStoredSession().token, 'fake-temporary-new')
  http.clearSessionToken()
  assert.equal(storage.readStoredSession(), null)
  localStorage.removeItem('vecindapp.session')
})

test('recordar desde una sesión temporal sustituye la persistente y permite recuperarla', async () => {
  http.setSessionToken('fake-temporary', false)
  localStorage.setItem('vecindapp.session', 'fake-independent')
  globalThis.fetch = async () => response(200, { account, session: 'fake-new' })
  await access.login('test@example.invalid', 'fake-password', true)
  assert.equal(http.hasSessionToken(), true)
  assert.equal(http.isPersistenceUnavailable(), false)
  assert.equal(localStorage.getItem('vecindapp.session'), 'fake-new')
  assert.equal(storage.readStoredSession().token, 'fake-new')
  http.clearSessionToken()
  localStorage.removeItem('vecindapp.session')
})

test('eliminación e incorporación posteriores no adoptan automáticamente otra cuenta', () => {
  http.setSessionToken('fake-previous', true)
  localStorage.removeItem('vecindapp.session')
  onStorage({ storageArea: localStorage, key: 'vecindapp.session' })
  localStorage.setItem('vecindapp.session', 'fake-new-account')
  onStorage({ storageArea: localStorage, key: 'vecindapp.session' })
  assert.equal(http.hasSessionToken(), false)
  assert.equal(storage.readStoredSession(), null)
  assert.ok(http.getSessionNotice())
  localStorage.removeItem('vecindapp.session')
})

test('eventos retrasados y fuera de orden no adoptan una sesión compartida nueva', () => {
  http.setSessionToken('fake-previous', true)
  localStorage.setItem('vecindapp.session', 'fake-new-account')
  onStorage({
    storageArea: localStorage,
    key: 'vecindapp.session',
    newValue: null,
  })
  onStorage({
    storageArea: localStorage,
    key: 'vecindapp.session',
    newValue: 'fake-previous',
  })
  assert.equal(http.hasSessionToken(), false)
  assert.equal(storage.readStoredSession(), null)
  assert.equal(localStorage.getItem('vecindapp.session'), 'fake-new-account')
  localStorage.removeItem('vecindapp.session')
})

for (const identity of ['misma cuenta', 'cuenta diferente']) {
  test(`reemplazo persistente exige nuevo acceso incluso con ${identity}`, () => {
    http.setSessionToken('fake-previous', true)
    localStorage.setItem('vecindapp.session', 'fake-replacement')
    onStorage({ storageArea: localStorage, key: 'vecindapp.session' })
    assert.equal(http.hasSessionToken(), false)
    assert.equal(storage.readStoredSession(), null)
    assert.ok(http.getSessionNotice())
    localStorage.removeItem('vecindapp.session')
  })
}

test('el fallo de limpieza durante login permanece visible pese a escritura exitosa', async () => {
  http.setSessionToken('fake-old', true)
  localStorage.removeBlocked = true
  globalThis.fetch = async () => response(200, { account, session: 'fake-new' })
  await access.login('test@example.invalid', 'fake-password', false)
  assert.equal(sessionStorage.getItem('vecindapp.session'), 'fake-new')
  assert.equal(http.isPersistenceUnavailable(), true)
  http.clearSessionToken()
  assert.equal(http.isPersistenceUnavailable(), true)
  assert.equal(storage.readStoredSession(), null)
  localStorage.removeBlocked = false
  globalThis.fetch = async () =>
    response(200, { account, session: 'fake-retry' })
  await access.login('test@example.invalid', 'fake-password', false)
  assert.equal(localStorage.getItem('vecindapp.session'), null)
  assert.equal(http.isPersistenceUnavailable(), false)
  http.clearSessionToken()
})

test('fallo de limpieza durante el registro no oculta la copia anterior', async () => {
  http.setSessionToken('fake-old-register', true)
  localStorage.removeBlocked = true
  globalThis.fetch = async (_url, options) => {
    assert.equal(options.headers.Authorization, undefined)
    return response(200, {
      account,
      session: 'fake-register',
      next_action: 'home',
    })
  }
  await access.registerAuthority({
    invitationToken: 'fake-invitation',
    name: 'Authority',
    email: 'test@example.invalid',
    phone: '123',
    password: 'fake-password',
  })
  assert.equal(http.isPersistenceUnavailable(), true)
  assert.equal(storage.readStoredSession().token, 'fake-register')
  http.clearSessionToken()
  assert.equal(storage.readStoredSession(), null)
  localStorage.removeBlocked = false
  localStorage.removeItem('vecindapp.session')
})

test('si no puede leerse la política no se recupera una cuenta persistente', () => {
  localStorage.setItem('vecindapp.session', 'fake-old')
  sessionStorage.blocked = true
  assert.equal(storage.loadStoredSession().failed, true)
  assert.equal(storage.readStoredSession(), null)
  sessionStorage.blocked = false
  localStorage.removeItem('vecindapp.session')
})

test('un login tardío no sobrescribe una sesión instalada mientras esperaba', async () => {
  http.setSessionToken('fake-old-temporary', false)
  localStorage.setItem('vecindapp.session', 'fake-old-shared')
  let finish
  globalThis.fetch = () =>
    new Promise((resolveResponse) => {
      finish = resolveResponse
    })
  const pending = access.login('test@example.invalid', 'fake-password', true)
  localStorage.setItem('vecindapp.session', 'fake-concurrent-new')
  finish(response(200, { account, session: 'fake-late-result' }))
  await pending
  assert.equal(localStorage.getItem('vecindapp.session'), 'fake-concurrent-new')
  assert.equal(http.isPersistenceUnavailable(), true)
  assert.equal(storage.readStoredSession(), null)
  http.clearSessionToken()
  localStorage.removeItem('vecindapp.session')
})

test('un intento obsoleto no instala su resultado después de un nuevo acceso', async () => {
  http.setSessionToken('fake-original', false)
  let finish
  globalThis.fetch = () =>
    new Promise((resolveResponse) => {
      finish = resolveResponse
    })
  const pending = access.login('test@example.invalid', 'fake-password', true)
  http.setSessionToken('fake-newer', true)
  finish(response(200, { account, session: 'fake-old-result' }))
  await assert.rejects(pending)
  assert.equal(localStorage.getItem('vecindapp.session'), 'fake-newer')
  http.clearSessionToken()
})

test('errores al escribir token o marca mantienen bloqueada la recuperación e informan', () => {
  for (const failure of ['token', 'policy', 'final-policy']) {
    http.setSessionToken('fake-before', false)
    if (failure === 'token') localStorage.blockedKeys.add('vecindapp.session')
    if (failure === 'policy')
      sessionStorage.blockedKeys.add('vecindapp.session.policy')
    const originalSet = sessionStorage.setItem.bind(sessionStorage)
    if (failure === 'final-policy') {
      sessionStorage.setItem = (key, value) => {
        if (key === 'vecindapp.session.policy' && value === 'local')
          throw new Error('blocked')
        originalSet(key, value)
      }
    }
    http.setSessionToken('fake-after', true)
    assert.equal(http.isPersistenceUnavailable(), true)
    if (failure !== 'policy') assert.equal(storage.readStoredSession(), null)
    localStorage.blockedKeys.clear()
    sessionStorage.blockedKeys.clear()
    sessionStorage.setItem = originalSet
    http.clearSessionToken()
    localStorage.removeItem('vecindapp.session')
  }
})

for (const sameAccount of [true, false]) {
  test(`dos pestañas: sustitución persistente con ${sameAccount ? 'misma' : 'distinta'} cuenta`, async () => {
    const tabStorage = new MemoryStorage()
    const tabWindow = {
      localStorage,
      sessionStorage: tabStorage,
      addEventListener() {},
    }
    const otherServer = await createServer({
      configFile: false,
      envDir: false,
      server: { middlewareMode: true, ws: false },
      optimizeDeps: { noDiscovery: true },
      appType: 'custom',
      resolve: { alias: { '@': resolve('src') } },
      define: {
        'import.meta.env.VITE_API_BASE_URL': JSON.stringify(
          'https://test.invalid',
        ),
      },
    })
    try {
      globalThis.window = tabWindow
      const otherAccess = await otherServer.ssrLoadModule(
        '/src/features/acceso/api.ts',
      )
      const otherHttp = await otherServer.ssrLoadModule(
        '/src/shared/api/httpClient.ts',
      )
      globalThis.window = mainWindow
      http.setSessionToken('fake-account-a', true)
      globalThis.window = tabWindow
      globalThis.fetch = async () =>
        response(200, {
          account: sameAccount ? account : { ...account, id: 'other-account' },
          session: 'fake-account-b',
        })
      await otherAccess.login('test@example.invalid', 'fake-password', true)
      assert.equal(localStorage.getItem('vecindapp.session'), 'fake-account-b')
      assert.equal(otherHttp.isPersistenceUnavailable(), false)
      assert.equal(storage.readStoredSession().token, 'fake-account-b')
      globalThis.window = mainWindow
      onStorage({ storageArea: localStorage, key: 'vecindapp.session' })
      assert.equal(http.hasSessionToken(), false)
      assert.ok(http.getSessionNotice())
      assert.equal(storage.readStoredSession(), null)
      globalThis.window = tabWindow
      assert.equal(storage.readStoredSession().token, 'fake-account-b')
      otherHttp.clearSessionToken()
    } finally {
      globalThis.window = mainWindow
      await otherServer.close()
    }
  })
}

test('un módulo inicializado de nuevo recupera el token y valida con /me', async () => {
  sessionStorage.removeItem('vecindapp.session.policy')
  sessionStorage.setItem('vecindapp.session', 'fake-restored')
  const freshServer = await createServer({
    configFile: false,
    envDir: false,
    server: { middlewareMode: true, ws: false },
    optimizeDeps: { noDiscovery: true },
    appType: 'custom',
    define: {
      'import.meta.env.VITE_API_BASE_URL': JSON.stringify(
        'https://test.invalid',
      ),
    },
  })
  const reloaded = await freshServer.ssrLoadModule(
    '/src/shared/api/httpClient.ts',
  )
  assert.equal(reloaded.hasSessionToken(), true)
  globalThis.fetch = async (url, options) => {
    assert.equal(new URL(url).pathname, '/api/v1/me')
    assert.equal(options.headers.Authorization, 'Bearer fake-restored')
    return response(200, {
      account,
      preferences: { hide_details: false, sound: true, vibration: false },
    })
  }
  const result = await reloaded.apiRequest('/api/v1/me')
  assert.equal(result.account.role, 'autoridad')
  reloaded.clearSessionToken()
  await freshServer.close()
})
