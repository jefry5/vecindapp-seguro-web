import assert from 'node:assert/strict'
import { before, after, test } from 'node:test'
import { resolve } from 'node:path'
import { createServer } from 'vite'

const values = new Map()
const storage = {
  getItem: (k) => values.get(k) ?? null,
  setItem: (k, v) => values.set(k, v),
  removeItem: (k) => values.delete(k),
}
const listeners = new Map()
const events = {
  addEventListener(name, fn) {
    const set = listeners.get(name) ?? new Set()
    set.add(fn)
    listeners.set(name, set)
  },
  removeEventListener(name, fn) {
    listeners.get(name)?.delete(fn)
  },
}
globalThis.window = {
  ...events,
  localStorage: storage,
  sessionStorage: storage,
}
globalThis.localStorage = storage
globalThis.document = { ...events, visibilityState: 'visible' }
const channels = new Set()
globalThis.BroadcastChannel = class {
  constructor() {
    channels.add(this)
  }
  postMessage(data) {
    for (const channel of channels)
      if (channel !== this) channel.onmessage?.({ data })
  }
  close() {
    channels.delete(this)
  }
}
let lock = Promise.resolve()
Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  value: {
    locks: {
      request(_name, { signal }, callback) {
        const next = lock.then(() => {
          if (signal.aborted) throw new DOMException('aborted', 'AbortError')
          return callback({})
        })
        lock = next.catch(() => {})
        return next
      },
    },
  },
})
const account = {
  id: 'a',
  name: 'A',
  email: 'a@example.invalid',
  role: 'autoridad',
  status: 'active',
  scope: { business_ids: [], institution_id: null, region_ids: [] },
  scope_label: null,
}
let prefs = { hide_details: true, sound: true, vibration: true }
let handler, server, Coordinator, timeouts, setToken, hasToken
const ok = (body) => new Response(JSON.stringify(body), { status: 200 })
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
  ;({ PreferencesCoordinator: Coordinator, PREFERENCE_TIMEOUTS: timeouts } =
    await server.ssrLoadModule('/src/app/preferencesCoordinator.ts'))
  ;({ setSessionToken: setToken, hasSessionToken: hasToken } =
    await server.ssrLoadModule('/src/shared/api/httpClient.ts'))
  globalThis.fetch = (url, options) => handler(url, options)
})
after(async () => server?.close())
const standard = async (_url, options) => {
  if (options.method === 'PUT') {
    prefs = JSON.parse(options.body)
    return ok({ preferences: prefs })
  }
  return ok({ account, preferences: prefs })
}
const wait = (ms = 160) => new Promise((r) => setTimeout(r, ms))

test('escrituras simultáneas aplican intención sobre lectura vigente y sincronizan', async () => {
  setToken('a')
  prefs = { hide_details: true, sound: true, vibration: true }
  handler = standard
  let a, b
  const first = new Coordinator(
    'a',
    (v) => {
      a = v
    },
    () => {},
  )
  const second = new Coordinator(
    'a',
    (v) => {
      b = v
    },
    () => {},
  )
  await Promise.all([
    first.save({ sound: false }),
    second.save({ vibration: false }),
  ])
  await wait()
  assert.deepEqual(prefs, {
    hide_details: true,
    sound: false,
    vibration: false,
  })
  assert.deepEqual(a, prefs)
  assert.deepEqual(b, prefs)
  first.dispose()
  second.dispose()
  assert.equal(channels.size, 0)
})
test('GET fallido no hace PUT', async () => {
  setToken('a')
  let puts = 0
  handler = async (_url, options) => {
    if (options.method === 'PUT') puts++
    throw new Error('offline')
  }
  const coordinator = new Coordinator(
    'a',
    () => assert.fail(),
    () => {},
  )
  await assert.rejects(coordinator.save({ sound: false }))
  assert.equal(puts, 0)
  coordinator.dispose()
})
test('PUT sin respuesta termina, libera lock y comunica resultado incierto', async () => {
  setToken('a')
  timeouts.put = 30
  let puts = 0
  handler = async (_url, options) => {
    if (options.method === 'PUT') {
      puts++
      return new Promise(() => {})
    }
    return ok({ account, preferences: prefs })
  }
  const coordinator = new Coordinator(
    'a',
    () => {},
    () => {},
  )
  await assert.rejects(
    coordinator.save({ sound: false }),
    /No se pudo confirmar/,
  )
  handler = standard
  await coordinator.save({ vibration: true })
  assert.equal(puts, 1)
  coordinator.dispose()
  timeouts.put = 10000
})
test('cuenta equivocada rechaza lectura antes de escribir', async () => {
  setToken('a')
  handler = standard
  const coordinator = new Coordinator(
    'otra',
    () => assert.fail(),
    () => {},
  )
  await assert.rejects(coordinator.save({ sound: false }), /Sesión cambiada/)
  coordinator.dispose()
})
test('GET que ignora cancelación termina y libera el bloqueo', async () => {
  setToken('a')
  timeouts.get = 25
  handler = () => new Promise(() => {})
  const coordinator = new Coordinator(
    'a',
    () => {},
    () => {},
  )
  await assert.rejects(coordinator.save({ sound: false }))
  handler = standard
  await coordinator.save({ sound: true })
  coordinator.dispose()
  timeouts.get = 10000
})
test('sin Web Locks no se envía escritura', async () => {
  setToken('a')
  let calls = 0
  handler = () => {
    calls++
    return standard()
  }
  const previous = globalThis.navigator
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {},
  })
  const coordinator = new Coordinator(
    'a',
    () => {},
    () => {},
  )
  await assert.rejects(coordinator.save({ sound: false }), /navegador/)
  assert.equal(calls, 0)
  coordinator.dispose()
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: previous,
  })
})
test('logout durante GET pendiente invalida la operación y evita PUT', async () => {
  setToken('a')
  let resolveGet
  let puts = 0
  handler = (_url, options) => {
    if (options.method === 'PUT') puts++
    return new Promise((resolve) => {
      resolveGet = resolve
    })
  }
  const coordinator = new Coordinator(
    'a',
    () => assert.fail(),
    () => {},
  )
  const saving = coordinator.save({ sound: false })
  await wait(0)
  coordinator.dispose()
  await assert.rejects(saving)
  resolveGet(ok({ account, preferences: prefs }))
  await wait(0)
  assert.equal(puts, 0)
})

test('invalidación de otra cuenta o mensaje malformado no consulta', async () => {
  setToken('a')
  let calls = 0
  handler = (...args) => {
    calls++
    return standard(...args)
  }
  const coordinator = new Coordinator(
    'a',
    () => {},
    () => {},
  )
  const sender = new BroadcastChannel('vecindapp.preferences.v1')
  sender.postMessage({
    version: 1,
    type: 'invalidate',
    accountId: 'b',
    id: '1',
  })
  sender.postMessage({
    version: 2,
    type: 'invalidate',
    accountId: 'a',
    id: '2',
  })
  await wait()
  assert.equal(calls, 0)
  sender.close()
  coordinator.dispose()
})

test('invalidación durante GET exige una lectura posterior', async () => {
  setToken('a')
  let resolveFirst
  let gets = 0
  let latest
  handler = (_url, options) => {
    if (options.method === 'GET' && ++gets === 1)
      return new Promise((resolve) => {
        resolveFirst = resolve
      })
    return standard(_url, options)
  }
  const coordinator = new Coordinator(
    'a',
    (v) => {
      latest = v
    },
    () => {},
  )
  const sender = new BroadcastChannel('vecindapp.preferences.v1')
  const message = { version: 1, type: 'invalidate', accountId: 'a', id: '1' }
  sender.postMessage(message)
  await wait(130)
  sender.postMessage(message)
  resolveFirst(ok({ account, preferences: { ...prefs, sound: false } }))
  await wait(180)
  assert.equal(gets, 2)
  assert.deepEqual(latest, prefs)
  sender.close()
  coordinator.dispose()
})

test('fallback storage emite solo metadatos y no deja valor persistido', async () => {
  setToken('a')
  handler = standard
  const Channel = globalThis.BroadcastChannel
  globalThis.BroadcastChannel = class {
    constructor() {
      throw new Error('unavailable')
    }
  }
  const originalStorage = globalThis.localStorage
  const writes = []
  globalThis.localStorage = {
    ...storage,
    setItem(key, value) {
      writes.push({ key, value })
      storage.setItem(key, value)
    },
  }
  const coordinator = new Coordinator(
    'a',
    () => {},
    () => assert.fail(),
  )
  await coordinator.save({ sound: false })
  assert.equal(values.has('vecindapp.preferences.invalidate.v1'), false)
  const message = JSON.parse(
    writes.find((entry) => entry.key === 'vecindapp.preferences.invalidate.v1')
      .value,
  )
  assert.deepEqual(Object.keys(message).sort(), [
    'accountId',
    'id',
    'type',
    'version',
  ])
  assert.equal(JSON.stringify(message).includes('Bearer'), false)
  assert.equal(JSON.stringify(message).includes('sound'), false)
  coordinator.dispose()
  globalThis.localStorage = originalStorage
  globalThis.BroadcastChannel = Channel
})

test('ambos transportes indisponibles informan sin bloquear la aplicación', () => {
  setToken('a')
  const Channel = globalThis.BroadcastChannel
  const original = globalThis.localStorage
  globalThis.BroadcastChannel = class {
    constructor() {
      throw new Error('no channel')
    }
  }
  globalThis.localStorage = {
    setItem() {
      throw new Error('no storage')
    },
  }
  let unavailable = 0
  const coordinator = new Coordinator(
    'a',
    () => {},
    () => {
      unavailable++
    },
  )
  assert.equal(unavailable, 1)
  coordinator.dispose()
  globalThis.BroadcastChannel = Channel
  globalThis.localStorage = original
})

test('PUT rechazado conserva el valor confirmado y no reintenta', async () => {
  setToken('a')
  let changed = 0
  let puts = 0
  handler = (_url, options) => {
    if (options.method === 'PUT') {
      puts++
      return Promise.resolve(
        new Response(
          JSON.stringify({ code: 'DENIED', message: 'No permitido' }),
          { status: 403 },
        ),
      )
    }
    return standard(_url, options)
  }
  const coordinator = new Coordinator(
    'a',
    () => {
      changed++
    },
    () => {},
  )
  await assert.rejects(coordinator.save({ sound: false }))
  await wait()
  assert.equal(changed, 0)
  assert.equal(puts, 1)
  coordinator.dispose()
})

test('cambio de sesión durante PUT no aplica respuesta tardía', async () => {
  setToken('a')
  let resolvePut
  let changed = 0
  handler = (_url, options) =>
    options.method === 'PUT'
      ? new Promise((resolve) => {
          resolvePut = resolve
        })
      : standard(_url, options)
  const coordinator = new Coordinator(
    'a',
    () => {
      changed++
    },
    () => {},
  )
  const saving = coordinator.save({ sound: false })
  await wait(0)
  setToken('b')
  resolvePut(ok({ preferences: { ...prefs, sound: false } }))
  await saving
  assert.equal(changed, 0)
  coordinator.dispose()
})

test('invalidación durante guardado provoca reconciliación posterior', async () => {
  setToken('a')
  let resolvePut
  let gets = 0
  let changed = 0
  handler = (_url, options) => {
    if (options.method === 'PUT')
      return new Promise((resolve) => {
        resolvePut = resolve
      })
    gets++
    return standard(_url, options)
  }
  const coordinator = new Coordinator(
    'a',
    () => {
      changed++
    },
    () => {},
  )
  const sender = new BroadcastChannel('vecindapp.preferences.v1')
  const saving = coordinator.save({ sound: false })
  await wait(0)
  sender.postMessage({
    version: 1,
    type: 'invalidate',
    accountId: 'a',
    id: 'save',
  })
  resolvePut(ok({ preferences: { ...prefs, sound: false } }))
  await saving
  await wait()
  assert.equal(gets, 2)
  assert.equal(changed, 2)
  sender.close()
  coordinator.dispose()
})

test('espera de lock cancelada por desmontaje, logout o cambio de cuenta no ejecuta callback tardío', async () => {
  for (const mode of ['desmontaje', 'logout', 'cuenta']) {
    setToken('original')
    let acquire
    let requests = 0
    handler = (...args) => {
      requests++
      return standard(...args)
    }
    const previous = globalThis.navigator
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        locks: {
          request(_key, _options, callback) {
            return new Promise((resolve, reject) => {
              acquire = () =>
                Promise.resolve()
                  .then(() => callback({}))
                  .then(resolve, reject)
            })
          },
        },
      },
    })
    const coordinator = new Coordinator(
      'a',
      () => assert.fail(),
      () => {},
    )
    const saving = coordinator.save({ sound: false })
    if (mode === 'cuenta') setToken('replacement')
    coordinator.dispose()
    await assert.rejects(saving)
    acquire()
    await wait(0)
    assert.equal(requests, 0, mode)
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: previous,
    })
  }
})

test('timeout de lock ignora callback tardío incluso si el simulador ignora abort', async () => {
  setToken('a')
  let acquire
  let calls = 0
  handler = () => {
    calls++
    return standard()
  }
  const previous = globalThis.navigator
  timeouts.lock = 20
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      locks: {
        request(_key, _options, callback) {
          return new Promise((resolve, reject) => {
            acquire = () =>
              Promise.resolve()
                .then(() => callback({}))
                .then(resolve, reject)
          })
        },
      },
    },
  })
  const coordinator = new Coordinator(
    'a',
    () => assert.fail(),
    () => {},
  )
  await assert.rejects(coordinator.save({ sound: false }))
  acquire()
  await wait(0)
  assert.equal(calls, 0)
  coordinator.dispose()
  timeouts.lock = 5000
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: previous,
  })
})

test('storage recibe invalidación válida, ignora borrados y mensajes inválidos, y limpia listener', async () => {
  setToken('a')
  const Channel = globalThis.BroadcastChannel
  globalThis.BroadcastChannel = class {
    constructor() {
      throw new Error('unavailable')
    }
  }
  let gets = 0
  let changed = 0
  let authorization
  handler = (url, options) => {
    gets++
    authorization = options.headers.Authorization
    return standard(url, options)
  }
  const before = listeners.get('storage')?.size ?? 0
  const coordinator = new Coordinator(
    'a',
    () => {
      changed++
    },
    () => assert.fail(),
  )
  const emit = (value) => {
    for (const fn of listeners.get('storage') ?? [])
      fn({ key: 'vecindapp.preferences.invalidate.v1', newValue: value })
  }
  emit('{broken')
  emit(
    JSON.stringify({ version: 1, type: 'invalidate', accountId: 'b', id: 'x' }),
  )
  emit(null)
  await wait()
  assert.equal(gets, 0)
  emit(
    JSON.stringify({
      version: 1,
      type: 'invalidate',
      accountId: 'a',
      id: 'ok',
    }),
  )
  emit(null)
  await wait()
  assert.equal(gets, 1)
  assert.equal(changed, 1)
  assert.equal(authorization, 'Bearer a')
  await wait()
  assert.equal(gets, 1)
  coordinator.dispose()
  assert.equal(listeners.get('storage')?.size ?? 0, before)
  globalThis.BroadcastChannel = Channel
})

test('visibilidad y conexión se agrupan; el fallo no crea reintentos indefinidos', async () => {
  setToken('a')
  let gets = 0
  let fail = true
  let changed = 0
  handler = (...args) => {
    gets++
    if (fail) return Promise.reject(new Error('offline'))
    return standard(...args)
  }
  const coordinator = new Coordinator(
    'a',
    () => {
      changed++
    },
    () => {},
  )
  const emit = (name) => {
    for (const fn of listeners.get(name) ?? []) fn({})
  }
  emit('online')
  emit('visibilitychange')
  emit('online')
  await wait()
  assert.equal(gets, 1)
  await wait()
  assert.equal(gets, 1)
  fail = false
  emit('visibilitychange')
  await wait()
  assert.equal(gets, 2)
  assert.equal(changed, 1)
  coordinator.dispose()
})

test('desmontaje durante reconciliación descarta respuesta tardía', async () => {
  setToken('a')
  let resolveGet
  let changed = 0
  handler = () =>
    new Promise((resolve) => {
      resolveGet = resolve
    })
  const coordinator = new Coordinator(
    'a',
    () => {
      changed++
    },
    () => {},
  )
  for (const fn of listeners.get('online') ?? []) fn({})
  await wait(130)
  coordinator.dispose()
  resolveGet(ok({ account, preferences: prefs }))
  await wait()
  assert.equal(changed, 0)
})

test('cambio de sesión durante espera descarta callback aun sin desmontaje', async () => {
  setToken('a')
  let acquire
  let calls = 0
  const previous = globalThis.navigator
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      locks: {
        request(_key, _options, callback) {
          return new Promise((resolve, reject) => {
            acquire = () =>
              Promise.resolve()
                .then(() => callback({}))
                .then(resolve, reject)
          })
        },
      },
    },
  })
  handler = () => {
    calls++
    return standard()
  }
  const coordinator = new Coordinator(
    'a',
    () => assert.fail(),
    () => {},
  )
  const saving = coordinator.save({ sound: false })
  setToken('b')
  acquire()
  await assert.rejects(saving)
  assert.equal(calls, 0)
  coordinator.dispose()
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: previous,
  })
})

test('GET anterior a PUT confirmado no restaura preferencias obsoletas', async () => {
  setToken('a')
  prefs = { hide_details: true, sound: true, vibration: true }
  let resolveOld
  let gets = 0
  const updates = []
  handler = (url, options) => {
    if (options.method === 'GET' && ++gets === 1)
      return new Promise((resolve) => {
        resolveOld = resolve
      })
    return standard(url, options)
  }
  const coordinator = new Coordinator(
    'a',
    (value) => updates.push(value),
    () => {},
  )
  for (const fn of listeners.get('online') ?? []) fn({})
  await wait(130)
  await coordinator.save({ sound: false })
  resolveOld(
    ok({
      account,
      preferences: { hide_details: true, sound: true, vibration: true },
    }),
  )
  await wait(180)
  assert.equal(
    updates.some((value) => value.sound),
    false,
  )
  assert.equal(updates.at(-1).sound, false)
  coordinator.dispose()
})

test('PUT incierto seguido de 401 tardío no cambia sesión ni repite escritura', async () => {
  setToken('a')
  timeouts.put = 20
  let resolvePut
  let puts = 0
  let gets = 0
  let changed = 0
  handler = (_url, options) => {
    if (options.method === 'PUT') {
      puts++
      return new Promise((resolve) => {
        resolvePut = resolve
      })
    }
    gets++
    return ok({ account, preferences: prefs })
  }
  const coordinator = new Coordinator(
    'a',
    () => {
      changed++
    },
    () => {},
  )
  await assert.rejects(
    coordinator.save({ sound: false }),
    /No se pudo confirmar/,
  )
  await wait()
  assert.equal(gets, 2)
  assert.equal(changed, 1)
  resolvePut(
    new Response(
      JSON.stringify({ code: 'UNAUTHENTICATED', message: 'expired' }),
      { status: 401 },
    ),
  )
  await wait(0)
  assert.equal(hasToken(), true)
  assert.equal(puts, 1)
  assert.equal(changed, 1)
  coordinator.dispose()
  timeouts.put = 10000
})
