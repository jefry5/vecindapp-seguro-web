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
globalThis.window = {
  localStorage: storage,
  sessionStorage: storage,
  addEventListener() {},
  removeEventListener() {},
}
let server, IncidentAudio, SOUND, publish, getRevision, setToken
let oscillators = []
let contexts = []
let resume = null
class Context {
  state = resume ? 'suspended' : 'running'
  currentTime = 0
  destination = {}
  constructor() {
    contexts.push(this)
  }
  resume() {
    return resume().then(() => {
      this.state = 'running'
    })
  }
  close() {
    this.state = 'closed'
    return Promise.resolve()
  }
  createGain() {
    return {
      gain: { setValueAtTime() {}, linearRampToValueAtTime() {} },
      connect() {},
      disconnect() {},
    }
  }
  createOscillator() {
    const osc = {
      frequency: { setValueAtTime() {} },
      connect() {},
      disconnect() {},
      start() {
        oscillators.push(this)
      },
      stop() {},
    }
    return osc
  }
}
globalThis.AudioContext = Context
before(async () => {
  server = await createServer({
    configFile: false,
    envDir: false,
    server: { middlewareMode: true, ws: false },
    optimizeDeps: { noDiscovery: true },
    appType: 'custom',
    resolve: { alias: { '@': resolve('src') } },
  })
  ;({ IncidentAudio, SOUND } = await server.ssrLoadModule(
    '/src/app/incidentAudio.ts',
  ))
  ;({ publishIncidentBatch: publish } = await server.ssrLoadModule(
    '/src/features/avisos/incidentBatches.ts',
  ))
  ;({ getSessionRevision: getRevision, setSessionToken: setToken } =
    await server.ssrLoadModule('/src/shared/api/httpClient.ts'))
})
after(async () => server?.close())
const flush = () => new Promise((r) => setTimeout(r, 0))
const batch = (revision, accountId = 'a') => ({
  accountId,
  sessionRevision: revision,
  epochId: 'e',
  claimId: 'c',
  eventIds: ['1', '2'],
  count: 2,
})

test('inicio silencioso, lote múltiple, cola acotada y limpieza', async () => {
  oscillators = []
  resume = null
  setToken('a')
  const rev = getRevision()
  const player = new IncidentAudio(
    'a',
    rev,
    () => true,
    () => {},
  )
  assert.equal(oscillators.length, 0)
  publish(batch(rev), () => true)
  publish(batch(rev), () => true)
  publish(batch(rev), () => true)
  assert.equal(oscillators.length, 1)
  oscillators[0].onended()
  await flush()
  assert.equal(oscillators.length, 2)
  oscillators[1].onended()
  await flush()
  assert.equal(oscillators.length, 2)
  player.dispose()
  publish(batch(rev), () => true)
  assert.equal(oscillators.length, 2)
})
test('preferencia desactivada, activación tardía y aislamiento', async () => {
  oscillators = []
  resume = null
  setToken('a')
  const rev = getRevision()
  let enabled = false
  const player = new IncidentAudio(
    'a',
    rev,
    () => enabled,
    () => {},
  )
  publish(batch(rev), () => true)
  enabled = true
  assert.equal(oscillators.length, 0)
  publish(batch(rev, 'b'), () => true)
  publish(batch(rev - 1), () => true)
  assert.equal(oscillators.length, 0)
  publish(batch(rev), () => true)
  assert.equal(oscillators.length, 1)
  enabled = false
  player.disableAutomatic()
  player.dispose()
})
test('prueba manual con sonido desactivado y prioridad operativa', async () => {
  oscillators = []
  resume = null
  setToken('a')
  const rev = getRevision()
  let enabled = false
  const player = new IncidentAudio(
    'a',
    rev,
    () => enabled,
    () => {},
  )
  const playing = player.test()
  assert.equal(oscillators.length, 1)
  enabled = true
  publish(batch(rev), () => true)
  assert.equal(oscillators.length, 2)
  await playing
  player.dispose()
})
test('reanudación tardía después de cancelar no reproduce audio', async () => {
  oscillators = []
  setToken('a')
  const rev = getRevision()
  let resolveResume
  resume = () =>
    new Promise((resolve) => {
      resolveResume = resolve
    })
  const player = new IncidentAudio(
    'a',
    rev,
    () => true,
    () => {},
  )
  publish(batch(rev), () => true)
  player.disableAutomatic()
  resolveResume()
  await flush()
  assert.equal(oscillators.length, 0)
  player.dispose()
  resume = null
})
test('reanudación bloqueada tiene límite y no reproduce al resolverse después', async () => {
  oscillators = []
  setToken('a')
  const rev = getRevision()
  let resolveResume
  const messages = []
  resume = () =>
    new Promise((resolve) => {
      resolveResume = resolve
    })
  SOUND.resumeTimeout = 20
  const player = new IncidentAudio(
    'a',
    rev,
    () => true,
    (message) => messages.push(message),
  )
  publish(batch(rev), () => true)
  await new Promise((r) => setTimeout(r, 35))
  assert.equal(messages.at(-1), 'blocked')
  resolveResume()
  await flush()
  assert.equal(oscillators.length, 0)
  player.dispose()
  SOUND.resumeTimeout = 1000
  resume = null
})
test('lote pendiente caducado se omite y la prueba no interrumpe alerta', async () => {
  oscillators = []
  resume = null
  setToken('a')
  const rev = getRevision()
  const messages = []
  const player = new IncidentAudio(
    'a',
    rev,
    () => true,
    (message) => messages.push(message),
  )
  publish(batch(rev), () => true)
  publish(batch(rev), () => true)
  await player.test()
  assert.equal(messages.at(-1), 'busy')
  SOUND.expiry = 0
  oscillators[0].onended()
  await flush()
  assert.equal(oscillators.length, 1)
  player.dispose()
  SOUND.expiry = 3000
})

test('desactivación cancela sonido y cola; remontaje no duplica consumidores', async () => {
  oscillators = []
  resume = null
  setToken('a')
  const rev = getRevision()
  let enabled = true
  const old = new IncidentAudio(
    'a',
    rev,
    () => enabled,
    () => {},
  )
  old.dispose()
  const player = new IncidentAudio(
    'a',
    rev,
    () => enabled,
    () => {},
  )
  publish(batch(rev), () => true)
  publish(batch(rev), () => true)
  assert.equal(oscillators.length, 1)
  enabled = false
  player.disableAutomatic()
  await flush()
  assert.equal(oscillators.length, 1)
  enabled = true
  publish(batch(rev), () => true)
  assert.equal(oscillators.length, 2)
  player.dispose()
})

test('preparación por interacción no suena y habilita solo lotes posteriores', async () => {
  oscillators = []
  setToken('a')
  const rev = getRevision()
  let attempts = 0
  resume = () => {
    attempts++
    return attempts === 1
      ? Promise.reject(new DOMException('blocked', 'NotAllowedError'))
      : Promise.resolve()
  }
  const messages = []
  const player = new IncidentAudio(
    'a',
    rev,
    () => true,
    (message) => messages.push(message),
  )
  publish(batch(rev), () => true)
  await flush()
  assert.equal(messages.at(-1), 'blocked')
  assert.equal(oscillators.length, 0)
  player.prepare()
  await flush()
  assert.equal(oscillators.length, 0)
  publish(batch(rev), () => true)
  assert.equal(oscillators.length, 1)
  player.dispose()
  resume = null
})

test('preparación no crea efectos sin lote y no actúa tras desmontaje', () => {
  oscillators = []
  resume = null
  setToken('a')
  const rev = getRevision()
  const player = new IncidentAudio(
    'a',
    rev,
    () => true,
    () => {},
  )
  player.prepare()
  assert.equal(oscillators.length, 0)
  player.dispose()
  player.prepare()
  assert.equal(oscillators.length, 0)
})

test('desmontar cancela inmediatamente la espera de resume sin depender del navegador', async () => {
  oscillators = []
  setToken('a')
  const rev = getRevision()
  resume = () => new Promise(() => {})
  const player = new IncidentAudio(
    'a',
    rev,
    () => true,
    () => {},
  )
  const playing = player.test()
  player.dispose()
  const result = await Promise.race([
    playing.then(() => 'done'),
    new Promise((resolve) => setTimeout(() => resolve('timeout'), 50)),
  ])
  assert.equal(result, 'done')
  assert.equal(oscillators.length, 0)
  resume = null
})

test('desmontaje cierra contexto y elimina consumidor del lote', () => {
  oscillators = []
  contexts = []
  resume = null
  setToken('a')
  const rev = getRevision()
  const player = new IncidentAudio(
    'a',
    rev,
    () => true,
    () => {},
  )
  player.prepare()
  assert.equal(contexts.length, 1)
  player.dispose()
  assert.equal(contexts[0].state, 'closed')
  publish(batch(rev), () => true)
  assert.equal(oscillators.length, 0)
})
