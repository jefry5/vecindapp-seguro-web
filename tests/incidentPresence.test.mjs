import assert from 'node:assert/strict'
import { before, after, test } from 'node:test'
import { resolve } from 'node:path'
import { createServer } from 'vite'

const callbacks = new Map()
const events = {
  addEventListener(type, fn) {
    if (!callbacks.has(type)) callbacks.set(type, new Set())
    callbacks.get(type).add(fn)
  },
  removeEventListener(type, fn) {
    callbacks.get(type)?.delete(fn)
  },
}
globalThis.window = { ...events, isSecureContext: true }
globalThis.document = { ...events, visibilityState: 'hidden' }
const held = new Set()
let extraHeld = [],
  pending = [],
  failQuery = false,
  incomplete = false,
  failChannel = false,
  occupied = false,
  queryHook = null,
  postHook = null
Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  value: {
    locks: {
      async request(name, _options, callback) {
        if (occupied && name.includes('.emit.')) return callback(null)
        held.add(name)
        try {
          return await callback({ name })
        } finally {
          held.delete(name)
        }
      },
      async query() {
        if (queryHook) return queryHook()
        if (failQuery) throw new Error('unavailable')
        if (incomplete) return { held: [...held].map((name) => ({ name })) }
        return {
          held: [...held, ...extraHeld].map((name) => ({ name })),
          pending: pending.map((name) => ({ name })),
        }
      },
    },
  },
})
class Channel {
  static channels = new Set()
  constructor() {
    if (failChannel) throw new Error('channel unavailable')
    Channel.channels.add(this)
  }
  postMessage(data) {
    postHook?.(this, data)
    for (const channel of Channel.channels)
      if (channel !== this) queueMicrotask(() => channel.onmessage?.({ data }))
  }
  close() {
    Channel.channels.delete(this)
  }
}
globalThis.BroadcastChannel = Channel
let server, Presence
before(async () => {
  server = await createServer({
    configFile: false,
    envDir: false,
    server: { middlewareMode: true, ws: false },
    optimizeDeps: { noDiscovery: true },
    appType: 'custom',
    resolve: { alias: { '@': resolve('src') } },
  })
  ;({ IncidentPresence: Presence } = await server.ssrLoadModule(
    '/src/app/incidentPresence.ts',
  ))
})
after(async () => server?.close())
const tick = () => new Promise((r) => setTimeout(r, 0))
async function attempt(instance) {
  let count = 0
  await instance.check(
    'account',
    () => 50,
    () => true,
    () => count++,
  )
  return count
}

test('presencia individual, arranque pendiente y recuperación al desaparecer', async () => {
  const first = new Presence()
  assert.equal(await first.join('account'), true)
  await tick()
  assert.equal(
    [...held].some((name) => name.includes('.start.')),
    false,
  )
  assert.equal(await attempt(first), 1)
  pending = ['vecindapp.notifications.v1.start.other']
  assert.equal(await attempt(first), 0)
  pending = []
  extraHeld = ['vecindapp.notifications.v1.participant.account.other']
  assert.equal(await attempt(first), 0)
  extraHeld = []
  assert.equal(await attempt(first), 1)
  first.dispose()
  await tick()
  assert.equal(held.size, 0)
})

test('participante visible impide emisión y cuenta distinta no interfiere', async () => {
  const a = new Presence()
  const b = new Presence()
  await a.join('account')
  await b.join('account')
  await tick()
  document.visibilityState = 'visible'
  assert.equal(await attempt(a), 0)
  document.visibilityState = 'hidden'
  assert.equal(await attempt(a), 1)
  b.dispose()
  a.dispose()
  await tick()
  const c = new Presence()
  const d = new Presence()
  await c.join('account')
  await d.join('different')
  await tick()
  assert.equal(await attempt(c), 1)
  c.dispose()
  d.dispose()
  await tick()
})

test('fallo de query y desmontaje invalidan intentos', async () => {
  const a = new Presence()
  await a.join('account')
  failQuery = true
  assert.equal(await attempt(a), 0)
  failQuery = false
  a.dispose()
  assert.equal(await attempt(a), 0)
  await tick()
})

test('canal no disponible conserva protección de arranque hasta recuperarse', async () => {
  failChannel = true
  const instance = new Presence()
  await instance.join('account')
  await tick()
  assert.equal(
    [...held].some((name) => name.includes('.start.')),
    true,
  )
  failChannel = false
  for (const callback of callbacks.get('pageshow') ?? []) callback()
  await tick()
  await tick()
  assert.equal(await attempt(instance), 1)
  instance.dispose()
  await tick()
})

test('una instantánea sin pending no demuestra ausencia de solicitudes', async () => {
  const instance = new Presence()
  await instance.join('account')
  await tick()
  incomplete = true
  assert.equal(await attempt(instance), 0)
  incomplete = false
  instance.dispose()
  await tick()
})

test('messageerror invalida canal, conserva participación y recupera sin duplicar listeners', async () => {
  const instance = new Presence()
  await instance.join('account')
  await tick()
  const old = [...Channel.channels].at(-1)
  const late = old.onmessage
  old.onmessageerror()
  assert.equal(Channel.channels.has(old), false)
  assert.equal(await attempt(instance), 0)
  assert.equal(
    [...held].some((name) => name.includes('.participant.account.')),
    true,
  )
  for (const callback of callbacks.get('pageshow') ?? []) callback()
  await tick()
  await tick()
  assert.equal(Channel.channels.size, 1)
  late({
    data: { type: 'change', account: 'account', instance: 'old', nonce: '' },
  })
  assert.equal(await attempt(instance), 1)
  instance.dispose()
  await tick()
  assert.equal(Channel.channels.size, 0)
})

test('arranque adquirido, participante pendiente y límite de participantes bloquean el intento', async () => {
  const instance = new Presence()
  await instance.join('account')
  await tick()
  extraHeld = ['vecindapp.notifications.v1.start.other']
  assert.equal(await attempt(instance), 0)
  extraHeld = []
  pending = ['vecindapp.notifications.v1.participant.account.other']
  assert.equal(await attempt(instance), 0)
  pending = []
  extraHeld = Array.from(
    { length: 65 },
    () =>
      'vecindapp.notifications.v1.participant.account.' + crypto.randomUUID(),
  )
  assert.equal(await attempt(instance), 0)
  extraHeld = []
  instance.dispose()
  await tick()
})

test('desmontar cancela una consulta sin esperar la respuesta de otra instancia', async () => {
  const instance = new Presence()
  await instance.join('account')
  await tick()
  extraHeld = [
    'vecindapp.notifications.v1.participant.account.' + crypto.randomUUID(),
  ]
  let emitted = 0
  const checking = instance.check(
    'account',
    () => 3000,
    () => true,
    () => emitted++,
  )
  await tick()
  instance.dispose()
  await checking
  assert.equal(emitted, 0)
  extraHeld = []
  await tick()
  assert.equal(held.size, 0)
})

test('emisor ocupado y consultas tardías no producen emisión', async () => {
  const instance = new Presence()
  await instance.join('account')
  await tick()
  occupied = true
  assert.equal(await attempt(instance), 0)
  occupied = false
  let resolveLate
  queryHook = () =>
    new Promise((resolve) => {
      resolveLate = resolve
    })
  assert.equal(await attempt(instance), 0)
  resolveLate({ held: [...held].map((name) => ({ name })), pending: [] })
  await tick()
  queryHook = null
  assert.equal(await attempt(instance), 1)
  instance.dispose()
  await tick()
})

test('respuesta contradictoria no queda ignorada tras una respuesta oculta', async () => {
  const instance = new Presence()
  await instance.join('account')
  await tick()
  const first = crypto.randomUUID()
  const second = crypto.randomUUID()
  extraHeld = [first, second].map(
    (id) => 'vecindapp.notifications.v1.participant.account.' + id,
  )
  postHook = (channel, query) => {
    if (query.type !== 'query') return
    const answer = (id, visible) =>
      channel.onmessage({
        data: {
          type: 'answer',
          account: 'account',
          instance: id,
          nonce: query.nonce,
          visible,
        },
      })
    answer(first, false)
    answer(first, true)
    answer(second, false)
  }
  assert.equal(await attempt(instance), 0)
  postHook = null
  extraHeld = []
  instance.dispose()
  await tick()
})

test('nueva instancia entre instantáneas invalida la consulta', async () => {
  const instance = new Presence()
  await instance.join('account')
  await tick()
  let count = 0
  queryHook = () => {
    count++
    const locks = [...held]
    if (count === 2)
      locks.push(
        'vecindapp.notifications.v1.participant.account.' + crypto.randomUUID(),
      )
    return Promise.resolve({
      held: locks.map((name) => ({ name })),
      pending: [],
    })
  }
  assert.equal(await attempt(instance), 0)
  queryHook = null
  instance.dispose()
  await tick()
})

test('fallo de envío cancela la consulta y foco reconstruye el transporte', async () => {
  const instance = new Presence()
  await instance.join('account')
  await tick()
  extraHeld = [
    'vecindapp.notifications.v1.participant.account.' + crypto.randomUUID(),
  ]
  postHook = (_channel, msg) => {
    if (msg.type === 'query') throw new Error('failed')
  }
  assert.equal(await attempt(instance), 0)
  assert.equal(Channel.channels.size, 0)
  extraHeld = []
  postHook = null
  for (const callback of callbacks.get('focus') ?? []) callback()
  await tick()
  await tick()
  assert.equal(await attempt(instance), 1)
  instance.dispose()
  await tick()
})

test('segunda instantánea tardía descarta y una respuesta posterior no emite', async () => {
  const instance = new Presence()
  await instance.join('account')
  await tick()
  let count = 0
  let late
  queryHook = () => {
    count++
    if (count === 2)
      return new Promise((resolve) => {
        late = resolve
      })
    return Promise.resolve({
      held: [...held].map((name) => ({ name })),
      pending: [],
    })
  }
  assert.equal(await attempt(instance), 0)
  late({ held: [...held].map((name) => ({ name })), pending: [] })
  await tick()
  queryHook = null
  assert.equal(await attempt(instance), 1)
  instance.dispose()
  await tick()
})

test('ignora mensajes malformados, cuenta o nonce incorrecto y duplicados sin completar otros participantes', async () => {
  const instance = new Presence()
  await instance.join('account')
  await tick()
  const a = crypto.randomUUID()
  const b = crypto.randomUUID()
  extraHeld = [a, b].map(
    (id) => 'vecindapp.notifications.v1.participant.account.' + id,
  )
  postHook = (channel, query) => {
    if (query.type !== 'query') return
    const answer = (instance, account, nonce, visible) =>
      channel.onmessage({
        data: { type: 'answer', account, instance, nonce, visible },
      })
    channel.onmessage({ data: null })
    answer(a, 'other', query.nonce, false)
    answer(a, 'account', 'wrong', false)
    answer(crypto.randomUUID(), 'account', query.nonce, false)
    answer(a, 'account', query.nonce, false)
    answer(a, 'account', query.nonce, false)
    answer(b, 'account', query.nonce, true)
  }
  assert.equal(await attempt(instance), 0)
  postHook = null
  extraHeld = []
  instance.dispose()
  await tick()
})

test('exceso de mensajes válidos invalida incluso si llega después una respuesta oculta', async () => {
  const instance = new Presence()
  await instance.join('account')
  await tick()
  const other = crypto.randomUUID()
  extraHeld = ['vecindapp.notifications.v1.participant.account.' + other]
  postHook = (channel, query) => {
    if (query.type !== 'query') return
    for (let i = 0; i < 257; i++)
      channel.onmessage({
        data: {
          type: 'answer',
          account: 'account',
          instance: other,
          nonce: 'wrong',
          visible: false,
        },
      })
    channel.onmessage({
      data: {
        type: 'answer',
        account: 'account',
        instance: other,
        nonce: query.nonce,
        visible: false,
      },
    })
  }
  assert.equal(await attempt(instance), 0)
  postHook = null
  extraHeld = []
  instance.dispose()
  await tick()
})

test('sin respuesta no emite y una invalidación durante la consulta cancela', async () => {
  const instance = new Presence()
  await instance.join('account')
  await tick()
  const other = crypto.randomUUID()
  extraHeld = ['vecindapp.notifications.v1.participant.account.' + other]
  assert.equal(await attempt(instance), 0)
  postHook = (channel, query) => {
    if (query.type === 'query')
      channel.onmessage({
        data: {
          type: 'change',
          account: 'account',
          instance: other,
          nonce: '',
        },
      })
  }
  assert.equal(await attempt(instance), 0)
  postHook = null
  extraHeld = []
  instance.dispose()
  await tick()
})

test('cancelar arranque pendiente resuelve join y una adquisición tardía no conserva bloqueo', async () => {
  const original = navigator.locks.request
  let late
  navigator.locks.request = (_name, _options, callback) =>
    new Promise((resolve) => {
      late = () => Promise.resolve(callback({})).then(resolve)
    })
  const instance = new Presence()
  const joining = instance.join('account')
  instance.dispose()
  assert.equal(await joining, false)
  await late()
  await tick()
  navigator.locks.request = original
  assert.equal(Channel.channels.size, 0)
  assert.equal(held.size, 0)
})
