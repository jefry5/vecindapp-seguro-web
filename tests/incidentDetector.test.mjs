import assert from 'node:assert/strict'
import { before, after, test } from 'node:test'
import { resolve } from 'node:path'
import { createServer } from 'vite'
import { webcrypto } from 'node:crypto'

const values = new Map()
const storage = {
  getItem: (key) => values.get(key) ?? null,
  setItem: (key, value) => values.set(key, value),
  removeItem: (key) => values.delete(key),
}
globalThis.window = {
  localStorage: storage,
  sessionStorage: storage,
  addEventListener() {},
}
if (!globalThis.crypto) globalThis.crypto = webcrypto
const locks = new Map()
const waiting = new Map()
function drain(name) {
  const queue = waiting.get(name) ?? []
  const held = locks.get(name) ?? []
  while (queue.length) {
    const next = queue[0]
    if (
      held.length &&
      (next.mode === 'exclusive' || held.includes('exclusive'))
    )
      break
    queue.shift()
    next.signal?.removeEventListener('abort', next.abort)
    held.push(next.mode)
    locks.set(name, held)
    const release = () => {
      held.splice(held.indexOf(next.mode), 1)
      if (!held.length) locks.delete(name)
      drain(name)
    }
    Promise.resolve()
      .then(() => next.callback({ name, mode: next.mode }))
      .then(
        (result) => {
          release()
          next.resolve(result)
        },
        (error) => {
          release()
          next.reject(error)
        },
      )
    if (next.mode === 'exclusive') break
  }
  if (!queue.length) waiting.delete(name)
}
Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  value: {
    locks: {
      request(name, options, callback) {
        if (typeof options === 'function') {
          callback = options
          options = {}
        }
        const mode = options.mode ?? 'exclusive'
        const held = locks.get(name) ?? []
        const queue = waiting.get(name) ?? []
        if (
          options.ifAvailable &&
          (queue.length ||
            (held.length &&
              (mode === 'exclusive' || held.includes('exclusive'))))
        )
          return Promise.resolve(callback(null))
        if (options.signal?.aborted)
          return Promise.reject(new DOMException('aborted', 'AbortError'))
        return new Promise((resolve, reject) => {
          const request = {
            mode,
            callback,
            resolve,
            reject,
            signal: options.signal,
            abort: () => {
              const index = queue.indexOf(request)
              if (index >= 0) queue.splice(index, 1)
              reject(new DOMException('aborted', 'AbortError'))
              drain(name)
            },
          }
          options.signal?.addEventListener('abort', request.abort, {
            once: true,
          })
          queue.push(request)
          waiting.set(name, queue)
          drain(name)
        })
      },
    },
  },
})
let server,
  Detector,
  Manager,
  subscribe,
  setSessionToken,
  clearSessionToken,
  handler,
  coordination
const notice = (id, fields = {}) => ({
  event_id: id,
  kind: 'authority',
  revision: 1,
  type: 'test',
  severity: 'high',
  review_status: 'pending',
  occurred_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  business: { id: 'b', name: 'Example' },
  acknowledged_at: null,
  ...fields,
})
const page = (items, next_cursor = null) => ({
  kind: 'authority',
  items: items.map((item) => (typeof item === 'string' ? notice(item) : item)),
  next_cursor,
})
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
  ;({ IncidentDetector: Detector } = await server.ssrLoadModule(
    '/src/features/avisos/incidentDetector.ts',
  ))
  ;({ NoticesManager: Manager } = await server.ssrLoadModule(
    '/src/features/avisos/noticesManager.ts',
  ))
  ;({ subscribeIncidentBatches: subscribe } = await server.ssrLoadModule(
    '/src/features/avisos/incidentBatches.ts',
  ))
  coordination = await server.ssrLoadModule(
    '/src/features/avisos/incidentCoordination.ts',
  )
  ;({ setSessionToken, clearSessionToken } = await server.ssrLoadModule(
    '/src/shared/api/httpClient.ts',
  ))
  globalThis.fetch = (url, options) => handler(new URL(url), options)
})
after(async () => server?.close())

test('línea base silenciosa, lectura independiente, revisiones y lotes sin repetición', async () => {
  setSessionToken('test-token')
  const batches = []
  const unsubscribe = subscribe((batch) => batches.push(batch))
  const detector = new Detector('account-a')
  handler = async (url) => {
    assert.equal(url.searchParams.has('unread'), false)
    return ok(page(['old']))
  }
  await detector.refresh()
  assert.equal(batches.length, 0)
  handler = async () =>
    ok(
      page([
        notice('new', {
          acknowledged_at: '2026-01-02T00:00:00Z',
          severity: 'low',
        }),
        notice('old', { revision: 9, review_status: 'confirmed' }),
      ]),
    )
  await detector.refresh()
  assert.deepEqual(
    batches.map((b) => b.eventIds),
    [['new']],
  )
  assert.equal(batches[0].count, 1)
  handler = async () =>
    ok(page([notice('new', { revision: 10, review_status: 'pending' }), 'old']))
  await detector.refresh()
  assert.equal(batches.length, 1)
  unsubscribe()
  unsubscribe()
  detector.dispose()
  clearSessionToken()
})

test('línea base vacía y recuperación de hueco con máximo tres páginas por ciclo', async () => {
  setSessionToken('test-token')
  const batches = []
  const unsubscribe = subscribe((b) => batches.push(b))
  const detector = new Detector('account-b')
  handler = async () => ok(page([]))
  await detector.refresh()
  let calls = 0
  handler = async (url) => {
    calls++
    const n = Number(url.searchParams.get('cursor') ?? 0)
    return ok(page([`event-${n}`], n < 4 ? String(n + 1) : null))
  }
  await detector.refresh()
  assert.equal(calls, 3)
  assert.equal(batches.length, 0)
  await detector.refresh()
  assert.equal(calls, 5)
  assert.deepEqual(batches[0].eventIds, [
    'event-0',
    'event-1',
    'event-2',
    'event-3',
    'event-4',
  ])
  detector.dispose()
  unsubscribe()
  clearSessionToken()
})

test('ancla ausente repetida recupera línea base silenciosa', async () => {
  setSessionToken('test-token')
  const batches = []
  const unsubscribe = subscribe((b) => batches.push(b))
  const detector = new Detector('account-c')
  handler = async () => ok(page(['old']))
  await detector.refresh()
  handler = async () => ok(page(['other']))
  await detector.refresh()
  await detector.refresh()
  await detector.refresh()
  assert.equal(batches.length, 0)
  handler = async () => ok(page(['new', 'other']))
  await detector.refresh()
  assert.deepEqual(batches[0].eventIds, ['new'])
  detector.dispose()
  unsubscribe()
  clearSessionToken()
})

test('dos pestañas comparten época y la segunda no reclama la misma identidad', async () => {
  setSessionToken('test-token')
  const batches = []
  const unsubscribe = subscribe((b) => batches.push(b))
  const a = new Detector('account-d')
  const b = new Detector('account-d')
  handler = async () => ok(page(['old']))
  await a.refresh()
  await b.refresh()
  handler = async () => ok(page(['new', 'old']))
  await Promise.all([a.refresh(), b.refresh()])
  await b.refresh()
  assert.deepEqual(
    batches.map((batch) => batch.eventIds),
    [['new']],
  )
  a.dispose()
  b.dispose()
  unsubscribe()
  clearSessionToken()
})

test('respuesta de sesión reemplazada no genera reclamación', async () => {
  setSessionToken('test-token')
  const batches = []
  const unsubscribe = subscribe((b) => batches.push(b))
  const detector = new Detector('account-e')
  handler = async () => ok(page(['old']))
  await detector.refresh()
  let finish
  handler = () =>
    new Promise((resolve) => {
      finish = resolve
    })
  const task = detector.refresh()
  await new Promise((resolve) => setTimeout(resolve, 0))
  setSessionToken('replacement')
  finish(ok(page(['new', 'old'])))
  await task
  assert.equal(batches.length, 0)
  detector.dispose()
  unsubscribe()
  clearSessionToken()
})

test('fallo de red no crea línea base y siguiente consulta es silenciosa', async () => {
  setSessionToken('test-token')
  const batches = []
  const unsubscribe = subscribe((b) => batches.push(b))
  const detector = new Detector('account-f')
  handler = async () => {
    throw new Error('offline')
  }
  await detector.refresh()
  handler = async () => ok(page(['historical']))
  await detector.refresh()
  assert.equal(batches.length, 0)
  handler = async () => ok(page(['new', 'historical']))
  await detector.refresh()
  assert.deepEqual(batches[0].eventIds, ['new'])
  detector.dispose()
  unsubscribe()
  clearSessionToken()
})

test('fallo intermedio conserva progreso y deduplica filas entre páginas', async () => {
  setSessionToken('test-token')
  const batches = []
  const unsubscribe = subscribe((b) => batches.push(b))
  const detector = new Detector('account-g')
  handler = async () => ok(page(['old']))
  await detector.refresh()
  let fail = true
  handler = async (url) => {
    const cursor = url.searchParams.get('cursor')
    if (!cursor) return ok(page(['new', 'new'], 'p2'))
    if (fail) throw new Error('offline')
    return ok(page(['new', 'old']))
  }
  await detector.refresh()
  assert.equal(batches.length, 0)
  fail = false
  await detector.refresh()
  assert.deepEqual(batches[0].eventIds, ['new'])
  detector.dispose()
  unsubscribe()
  clearSessionToken()
})

test('al cerrar todos los participantes la siguiente época es silenciosa', async () => {
  setSessionToken('test-token')
  const batches = []
  const unsubscribe = subscribe((b) => batches.push(b))
  const first = new Detector('account-h')
  handler = async () => ok(page(['old']))
  await first.refresh()
  first.dispose()
  await new Promise((resolve) => setTimeout(resolve, 0))
  const next = new Detector('account-h')
  handler = async () => ok(page(['new', 'old']))
  await next.refresh()
  assert.equal(batches.length, 0)
  next.dispose()
  unsubscribe()
  clearSessionToken()
})

test('sin Web Locks no consulta ni produce lotes y expone indisponibilidad', async () => {
  setSessionToken('test-token')
  const statuses = []
  const detector = new Detector('account-i', (status) => statuses.push(status))
  const original = navigator.locks
  navigator.locks = undefined
  let calls = 0
  handler = async () => {
    calls++
    return ok(page([]))
  }
  await detector.refresh()
  assert.equal(calls, 0)
  assert.equal(statuses.at(-1), 'unavailable')
  navigator.locks = original
  detector.dispose()
  clearSessionToken()
})

test('una escritura fallida no reclama ni entrega y permite recuperar', async () => {
  setSessionToken('test-token')
  const batches = []
  const unsubscribe = subscribe((batch) => batches.push(batch))
  const detector = new Detector('account-j')
  handler = async () => ok(page(['old']))
  await detector.refresh()
  handler = async () => ok(page(['new', 'old']))
  const original = storage.setItem
  storage.setItem = () => {
    throw new Error('quota')
  }
  await detector.refresh()
  assert.equal(batches.length, 0)
  storage.setItem = original
  await detector.refresh()
  assert.deepEqual(batches[0].eventIds, ['new'])
  detector.dispose()
  unsubscribe()
  clearSessionToken()
})

test('cursor repetido se confirma y recupera sin emitir candidatos incompletos', async () => {
  setSessionToken('test-token')
  const batches = []
  const unsubscribe = subscribe((batch) => batches.push(batch))
  const detector = new Detector('account-k')
  handler = async () => ok(page(['old']))
  await detector.refresh()
  handler = async () => ok(page(['unconfirmed'], 'repeat'))
  await detector.refresh()
  await detector.refresh()
  assert.equal(batches.length, 0)
  handler = async () => ok(page(['baseline']))
  await detector.refresh()
  handler = async () => ok(page(['new', 'baseline']))
  await detector.refresh()
  assert.deepEqual(batches[0].eventIds, ['new'])
  detector.dispose()
  unsubscribe()
  clearSessionToken()
})

test('timeout libera detector y descarta respuesta tardía', async () => {
  setSessionToken('test-token')
  const batches = []
  const unsubscribe = subscribe((batch) => batches.push(batch))
  const detector = new Detector('account-timeout')
  handler = async () => ok(page(['old']))
  await detector.refresh()
  let finish
  handler = () =>
    new Promise((resolve) => {
      finish = resolve
    })
  const originalTimeout = globalThis.setTimeout
  globalThis.setTimeout = (callback, delay, ...args) =>
    originalTimeout(callback, delay === 15_000 ? 0 : delay, ...args)
  try {
    await detector.refresh()
  } finally {
    globalThis.setTimeout = originalTimeout
  }
  finish(ok(page(['late', 'old'])))
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(batches.length, 0)
  handler = async () => ok(page(['new', 'old']))
  await detector.refresh()
  assert.deepEqual(batches[0].eventIds, ['new'])
  detector.dispose()
  unsubscribe()
  clearSessionToken()
})

test('403 intermedio invalida candidatos cuya autorización ya no es segura', async () => {
  setSessionToken('test-token')
  const batches = []
  const unsubscribe = subscribe((batch) => batches.push(batch))
  const detector = new Detector('account-403')
  handler = async () => ok(page(['old']))
  await detector.refresh()
  handler = async (url) =>
    url.searchParams.has('cursor')
      ? new Response(
          JSON.stringify({ code: 'FORBIDDEN', message: 'forbidden' }),
          { status: 403 },
        )
      : ok(page(['candidate'], 'p2'))
  await detector.refresh()
  handler = async () => ok(page(['old']))
  await detector.refresh()
  assert.deepEqual(batches, [])
  detector.dispose()
  unsubscribe()
  clearSessionToken()
})

test('401 posterior al timeout no invalida la sesión vigente', async () => {
  setSessionToken('timeout-session')
  const detector = new Detector('account-timeout-401')
  handler = async () => ok(page(['old']))
  await detector.refresh()
  let finish
  let signal
  handler = (_url, options) => {
    signal = options.signal
    return new Promise((resolve) => {
      finish = resolve
    })
  }
  const originalTimeout = globalThis.setTimeout
  globalThis.setTimeout = (callback, delay, ...args) =>
    originalTimeout(callback, delay === 15_000 ? 0 : delay, ...args)
  try {
    await detector.refresh()
  } finally {
    globalThis.setTimeout = originalTimeout
  }
  assert.equal(signal.aborted, true)
  finish(
    new Response(JSON.stringify({ code: 'UNAUTHORIZED', message: 'expired' }), {
      status: 401,
    }),
  )
  await new Promise((resolve) => setImmediate(resolve))
  const http = await server.ssrLoadModule('/src/shared/api/httpClient.ts')
  try {
    assert.equal(http.hasSessionToken(), true)
  } finally {
    detector.dispose()
    clearSessionToken()
  }
})

test('tres instancias compiten por una época y una sola reclamación', async () => {
  setSessionToken('three-tabs')
  const seen = []
  const unsubscribe = subscribe((batch) => seen.push(batch))
  const instances = Array.from({ length: 3 }, () => new Detector('three-tabs'))
  handler = async () => ok(page(['anchor']))
  await Promise.all(instances.map((instance) => instance.refresh()))
  for (const instance of instances) await instance.refresh()
  assert.equal(
    [...values.keys()].filter((key) => key.includes('incidents.v1.three-tabs'))
      .length,
    1,
  )
  handler = async () => ok(page(['new', 'anchor']))
  await Promise.all(instances.map((instance) => instance.refresh()))
  for (const instance of instances) await instance.refresh()
  assert.deepEqual(
    seen.map((batch) => batch.eventIds),
    [['new']],
  )
  instances.forEach((instance) => {
    instance.dispose()
    instance.dispose()
  })
  unsubscribe()
  clearSessionToken()
})

test('validación de estado impone fronteras de candidatos, cursores, reclamaciones y esquema', () => {
  const { freshState, validState, MAX_CANDIDATES, MAX_CURSORS, MAX_CLAIMED } =
    coordination
  const base = { ...freshState(), initialized: true, anchor: 'anchor' }
  const ids = (n) => Array.from({ length: n }, (_, i) => `id-${i}`)
  for (const [field, max] of [
    ['candidates', MAX_CANDIDATES],
    ['cursors', MAX_CURSORS],
  ]) {
    for (const count of [max - 1, max, max + 1]) {
      const scan = {
        head: 'new',
        cursor: 'cursor',
        candidates: [],
        cursors: [],
        [field]: ids(count),
      }
      assert.equal(validState({ ...base, scan }), count <= max)
    }
  }
  for (const count of [MAX_CLAIMED - 1, MAX_CLAIMED, MAX_CLAIMED + 1])
    assert.equal(
      validState({ ...base, claimed: ids(count) }),
      count <= MAX_CLAIMED,
    )
  assert.equal(validState({ ...base, schema: 2 }), false)
  assert.equal(validState({ ...base, anomalies: 3 }), false)
  assert.equal(validState(null), false)
})

test('consumidores aislados, limpieza idempotente y ausencia de reproducción histórica', async () => {
  setSessionToken('subscribers')
  const detector = new Detector('subscribers')
  handler = async () => ok(page(['old']))
  await detector.refresh()
  handler = async () => ok(page(['new', 'old']))
  await detector.refresh()
  const received = []
  const removeBad = subscribe(() => {
    throw new Error('consumer')
  })
  const removeGood = subscribe((batch) => received.push(batch))
  assert.equal(received.length, 0)
  handler = async () => ok(page(['another', 'new', 'old']))
  await detector.refresh()
  assert.deepEqual(received[0].eventIds, ['another'])
  assert.equal(received[0].count, 1)
  removeBad()
  removeBad()
  removeGood()
  removeGood()
  detector.dispose()
  clearSessionToken()
})

test('red del detector retenida no bloquea contador, listado, paginación ni reconocimiento', async () => {
  setSessionToken('independent')
  const detector = new Detector('independent')
  const manager = new Manager(() => {})
  handler = async () => ok(page(['old']))
  await detector.refresh()
  let finish
  let held = false
  handler = (url, options) => {
    if (!held && !url.searchParams.has('unread') && options.method === 'GET') {
      held = true
      return new Promise((resolve) => {
        finish = resolve
      })
    }
    if (options.method === 'PUT')
      return ok({ event_id: 'old', acknowledged_at: '2026-01-02T00:00:00Z' })
    if (url.searchParams.has('unread')) return ok(page(['old']))
    return ok(
      url.searchParams.has('cursor') ? page(['older']) : page(['old'], 'more'),
    )
  }
  const pending = detector.refresh()
  while (!held) await new Promise((resolve) => setImmediate(resolve))
  await manager.refresh(true)
  assert.equal(manager.state.count, 1)
  assert.equal(manager.state.items[0].event_id, 'old')
  await manager.loadMore()
  assert.ok(manager.state.items.some((item) => item.event_id === 'older'))
  await manager.acknowledge(notice('old'), true)
  assert.ok(
    manager.state.items.find((item) => item.event_id === 'old').acknowledged_at,
  )
  finish(ok(page(['old'])))
  await pending
  manager.dispose()
  detector.dispose()
  clearSessionToken()
})

test('5xx en página intermedia conserva progreso y reintenta sin recuperación silenciosa', async () => {
  setSessionToken('server-error')
  const seen = []
  const unsubscribe = subscribe((batch) => seen.push(batch))
  const detector = new Detector('server-error')
  handler = async () => ok(page(['old']))
  await detector.refresh()
  let fail = true
  handler = async (url) =>
    !url.searchParams.has('cursor')
      ? ok(page(['new'], 'next'))
      : fail
        ? new Response('{}', { status: 503 })
        : ok(page(['old']))
  await detector.refresh()
  assert.equal(seen.length, 0)
  fail = false
  await detector.refresh()
  assert.deepEqual(seen[0].eventIds, ['new'])
  detector.dispose()
  unsubscribe()
  clearSessionToken()
})

test('páginas válidas sin terminar interrumpen la secuencia de anomalías', async () => {
  setSessionToken('anomalies')
  const detector = new Detector('anomalies')
  handler = async () => ok(page(['old']))
  await detector.refresh()
  handler = async () => ok(page(['missing']))
  await detector.refresh()
  let key = 'vecindapp.incidents.v1.anomalies'
  assert.equal(JSON.parse(values.get(key)).anomalies, 1)
  handler = async (url) => {
    const n = Number(url.searchParams.get('cursor') ?? 0)
    return ok(page([`new-${n}`], n < 3 ? String(n + 1) : null))
  }
  await detector.refresh()
  assert.equal(JSON.parse(values.get(key)).anomalies, 0)
  await detector.refresh()
  assert.equal(JSON.parse(values.get(key)).initialized, true)
  assert.equal(JSON.parse(values.get(key)).anomalies, 1)
  detector.dispose()
  clearSessionToken()
})

test('historial lleno provoca línea base silenciosa y no acepta exploración antigua', async () => {
  setSessionToken('capacity')
  const seen = []
  const unsub = subscribe((batch) => seen.push(batch))
  const a = new Detector('capacity')
  const b = new Detector('capacity')
  handler = async () => ok(page(['old']))
  await a.refresh()
  await b.refresh()
  const key = 'vecindapp.incidents.v1.capacity'
  const state = JSON.parse(values.get(key))
  state.claimed = Array.from({ length: 1000 }, (_, i) => `prior-${i}`)
  values.set(key, JSON.stringify(state))
  let finish
  let held = false
  handler = () => {
    if (!held) {
      held = true
      return new Promise((resolve) => {
        finish = resolve
      })
    }
    return Promise.resolve(ok(page(['new', 'old'])))
  }
  const stale = a.refresh()
  while (!held) await new Promise((resolve) => setImmediate(resolve))
  await b.refresh()
  assert.equal(JSON.parse(values.get(key)).coverage, 'recovering')
  finish(ok(page(['new', 'old'])))
  await stale
  assert.equal(seen.length, 0)
  handler = async () => ok(page(['new', 'old']))
  await b.refresh()
  assert.equal(seen.length, 0)
  handler = async () => ok(page(['later', 'new']))
  await b.refresh()
  assert.deepEqual(seen[0].eventIds, ['later'])
  a.dispose()
  b.dispose()
  unsub()
  clearSessionToken()
})

test('reclamación incierta no se vuelve a entregar al cerrar el emisor', async () => {
  setSessionToken('uncertain')
  const a = new Detector('uncertain')
  const b = new Detector('uncertain')
  handler = async () => ok(page(['old']))
  await a.refresh()
  await b.refresh()
  const seen = []
  const first = subscribe(() => a.dispose())
  const second = subscribe((batch) => seen.push(batch))
  handler = async () => ok(page(['new', 'old']))
  await a.refresh()
  await b.refresh()
  assert.equal(seen.length, 0)
  first()
  second()
  a.dispose()
  b.dispose()
  clearSessionToken()
})

test('cierre durante espera de presencia cancela y libera el bloqueo de inicialización', async () => {
  const { IncidentCoordinator } = coordination
  const name = 'vecindapp.incidents.v1.waiting.presence'
  let release
  const blocker = navigator.locks.request(
    name,
    () =>
      new Promise((resolve) => {
        release = resolve
      }),
  )
  while (!release) await new Promise((resolve) => setImmediate(resolve))
  const instance = new IncidentCoordinator('waiting')
  const joining = instance.join()
  await new Promise((resolve) => setImmediate(resolve))
  instance.dispose()
  instance.dispose()
  assert.equal(await joining, false)
  release()
  await blocker
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(locks.has(name), false)
  assert.equal(locks.has('vecindapp.incidents.v1.waiting.init'), false)
})

test('estado ausente, corrupto o incompatible inicia recuperación silenciosa bajo bloqueo', async () => {
  const instance = new coordination.IncidentCoordinator('corrupt')
  assert.equal(await instance.join(), true)
  const key = 'vecindapp.incidents.v1.corrupt'
  for (const value of [
    null,
    '{',
    JSON.stringify({ schema: 999 }),
    'x'.repeat(coordination.MAX_STATE_BYTES + 1),
  ]) {
    if (value === null) values.delete(key)
    else values.set(key, value)
    assert.equal(await instance.update((state) => ({ result: state })), null)
    const recovered = JSON.parse(values.get(key))
    assert.equal(recovered.initialized, false)
    assert.equal(recovered.coverage, 'recovering')
  }
  instance.dispose()
})

test('más de 500 candidatos cancela lote y recupera con primera página silenciosa', async () => {
  setSessionToken('candidate-capacity')
  const seen = []
  const unsubscribe = subscribe((batch) => seen.push(batch))
  const detector = new Detector('candidate-capacity')
  handler = async () => ok(page(['old']))
  await detector.refresh()
  handler = async () =>
    ok(
      page(
        Array.from({ length: 501 }, (_, i) => `candidate-${i}`),
        'next',
      ),
    )
  await detector.refresh()
  assert.equal(seen.length, 0)
  const state = JSON.parse(
    values.get('vecindapp.incidents.v1.candidate-capacity'),
  )
  assert.equal(state.coverage, 'recovering')
  handler = async () => ok(page(['baseline']))
  await detector.refresh()
  assert.equal(seen.length, 0)
  handler = async () => ok(page(['after', 'baseline']))
  await detector.refresh()
  assert.deepEqual(seen[0].eventIds, ['after'])
  detector.dispose()
  unsubscribe()
  clearSessionToken()
})

test('candidatos parcialmente solapados se filtran por identidad reclamada', async () => {
  setSessionToken('overlap')
  const batches = []
  const stop = subscribe((batch) => batches.push(batch))
  const detector = new Detector('overlap')
  handler = async () => ok(page(['old']))
  await detector.refresh()
  const key = 'vecindapp.incidents.v1.overlap'
  const state = JSON.parse(values.get(key))
  state.claimed = ['already']
  values.set(key, JSON.stringify(state))
  handler = async () => ok(page(['new', 'already', 'old']))
  await detector.refresh()
  assert.deepEqual(batches[0].eventIds, ['new'])
  detector.dispose()
  stop()
  clearSessionToken()
})

test('dos cuentas mantienen épocas, referencias y reclamaciones independientes', async () => {
  setSessionToken('separate')
  const batches = []
  const stop = subscribe((batch) => batches.push(batch))
  const a = new Detector('separate-a')
  const b = new Detector('separate-b')
  handler = async () => ok(page(['anchor-a']))
  await a.refresh()
  handler = async () => ok(page(['anchor-b']))
  await b.refresh()
  handler = async () => ok(page(['new-a', 'anchor-a']))
  await a.refresh()
  handler = async () => ok(page(['new-b', 'anchor-b']))
  await b.refresh()
  assert.deepEqual(
    batches.map((batch) => [batch.accountId, batch.eventIds]),
    [
      ['separate-a', ['new-a']],
      ['separate-b', ['new-b']],
    ],
  )
  const stateA = JSON.parse(values.get('vecindapp.incidents.v1.separate-a'))
  const stateB = JSON.parse(values.get('vecindapp.incidents.v1.separate-b'))
  assert.notEqual(stateA.epoch, stateB.epoch)
  assert.equal(stateA.anchor, 'new-a')
  assert.equal(stateB.anchor, 'new-b')
  a.dispose()
  b.dispose()
  stop()
  clearSessionToken()
})

test('inserciones delante de una exploración pendiente se detectan en el ciclo posterior', async () => {
  setSessionToken('insertions')
  const batches = []
  const stop = subscribe((batch) => batches.push(batch))
  const detector = new Detector('insertions')
  handler = async () => ok(page(['old']))
  await detector.refresh()
  handler = async (url) => {
    const cursor = url.searchParams.get('cursor')
    if (!cursor) return ok(page(['first'], '1'))
    if (cursor === '1') return ok(page(['middle-1'], '2'))
    if (cursor === '2') return ok(page(['middle-2'], '3'))
    return ok(page(['old']))
  }
  await detector.refresh()
  assert.equal(batches.length, 0)
  const pending = JSON.parse(values.get('vecindapp.incidents.v1.insertions'))
  assert.equal(pending.anchor, 'old')
  assert.equal(pending.scan.head, 'first')
  await detector.refresh()
  assert.deepEqual(batches[0].eventIds, ['first', 'middle-1', 'middle-2'])
  handler = async () => ok(page(['later', 'first']))
  await detector.refresh()
  assert.deepEqual(batches[1].eventIds, ['later'])
  detector.dispose()
  stop()
  clearSessionToken()
})

test('más de diez incidencias con ancla en primera página y después en cuarta página', async () => {
  setSessionToken('many')
  const batches = []
  const stop = subscribe((batch) => batches.push(batch))
  const detector = new Detector('many')
  handler = async () => ok(page(['old']))
  await detector.refresh()
  const first = Array.from({ length: 11 }, (_, i) => `first-${i}`)
  handler = async () => ok(page([...first, 'old']))
  await detector.refresh()
  assert.equal(batches[0].count, 11)
  const more = Array.from({ length: 16 }, (_, i) => `more-${i}`)
  handler = async (url) => {
    const n = Number(url.searchParams.get('cursor') ?? 0)
    return ok(
      page(
        [...more.slice(n * 4, n * 4 + 4), ...(n === 3 ? ['first-0'] : [])],
        n < 3 ? String(n + 1) : null,
      ),
    )
  }
  await detector.refresh()
  assert.equal(batches.length, 1)
  await detector.refresh()
  assert.equal(batches[1].count, 16)
  detector.dispose()
  stop()
  clearSessionToken()
})

test('incidencia descartada con revisión nueva no genera lote', async () => {
  setSessionToken('dismissed')
  const batches = []
  const stop = subscribe((batch) => batches.push(batch))
  const detector = new Detector('dismissed')
  handler = async () => ok(page(['old']))
  await detector.refresh()
  handler = async () =>
    ok(page([notice('old', { revision: 2, review_status: 'dismissed' })]))
  await detector.refresh()
  assert.equal(batches.length, 0)
  detector.dispose()
  stop()
  clearSessionToken()
})

test('contador retenido no impide que detector procese nueva incidencia', async () => {
  setSessionToken('inverse')
  const batches = []
  const stop = subscribe((batch) => batches.push(batch))
  const detector = new Detector('inverse')
  const manager = new Manager(() => {})
  handler = async () => ok(page(['old']))
  await detector.refresh()
  let finish
  handler = (url) =>
    url.searchParams.has('unread')
      ? new Promise((resolve) => {
          finish = resolve
        })
      : Promise.resolve(ok(page(['new', 'old'])))
  const pending = manager.refreshCount()
  while (!finish) await new Promise((resolve) => setImmediate(resolve))
  await detector.refresh()
  assert.deepEqual(batches[0].eventIds, ['new'])
  finish(ok(page([])))
  await pending
  manager.dispose()
  detector.dispose()
  stop()
  clearSessionToken()
})

test('cambio de cuenta durante paginación impide escritura y entrega tardías', async () => {
  setSessionToken('page-session')
  const batches = []
  const stop = subscribe((batch) => batches.push(batch))
  const detector = new Detector('page-session')
  handler = async () => ok(page(['old']))
  await detector.refresh()
  const key = 'vecindapp.incidents.v1.page-session'
  const before = values.get(key)
  let finish
  handler = (url) =>
    url.searchParams.has('cursor')
      ? new Promise((resolve) => {
          finish = resolve
        })
      : Promise.resolve(ok(page(['new'], 'next')))
  const pending = detector.refresh()
  while (!finish) await new Promise((resolve) => setImmediate(resolve))
  setSessionToken('other-account')
  finish(ok(page(['old'])))
  await pending
  assert.equal(values.get(key), before)
  assert.deepEqual(batches, [])
  detector.dispose()
  stop()
  clearSessionToken()
})
