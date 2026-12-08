import assert from 'node:assert/strict'
import { before, after, test } from 'node:test'
import { resolve } from 'node:path'
import { createServer } from 'vite'

const storage = { getItem: () => null, setItem() {}, removeItem() {} }
const events = { addEventListener() {}, removeEventListener() {} }
globalThis.window = {
  ...events,
  isSecureContext: true,
  localStorage: storage,
  sessionStorage: storage,
  focus() {},
}
globalThis.document = { ...events, visibilityState: 'hidden' }
let made = []
class FakeNotification {
  static permission = 'granted'
  constructor(title, options) {
    this.title = title
    this.options = options
    made.push(this)
  }
  close() {
    this.closed = true
  }
}
globalThis.Notification = FakeNotification
let server, Notifications, publish, setToken, revision
before(async () => {
  server = await createServer({
    configFile: false,
    envDir: false,
    server: { middlewareMode: true, ws: false },
    optimizeDeps: { noDiscovery: true },
    appType: 'custom',
    resolve: { alias: { '@': resolve('src') } },
  })
  ;({ IncidentNotifications: Notifications } = await server.ssrLoadModule(
    '/src/app/incidentNotifications.ts',
  ))
  ;({ publishIncidentBatch: publish } = await server.ssrLoadModule(
    '/src/features/avisos/incidentBatches.ts',
  ))
  ;({ setSessionToken: setToken, getSessionRevision: revision } =
    await server.ssrLoadModule('/src/shared/api/httpClient.ts'))
})
after(async () => server?.close())
const flush = () => new Promise((r) => setTimeout(r, 0))
const batch = () => ({
  accountId: 'account',
  sessionRevision: revision(),
  epochId: 'e',
  claimId: 'c',
  eventIds: ['sensitive', 'two'],
  count: 2,
})
const presence = {
  async check(_account, _remaining, valid, emit) {
    if (valid()) emit()
  },
}

test('lote futuro genérico, silencioso, con reemplazo y aislamiento de cuenta', async () => {
  setToken('test-token')
  made = []
  FakeNotification.permission = 'granted'
  document.visibilityState = 'hidden'
  let clicks = 0
  const consumer = new Notifications(
    'account',
    revision(),
    presence,
    'opaque',
    () => clicks++,
  )
  assert.equal(made.length, 0)
  publish(batch(), () => true)
  await flush()
  assert.equal(made.length, 1)
  assert.equal(made[0].options.silent, true)
  assert.equal(
    made[0].options.body,
    'Nueva incidencia detectada. Revisa el sistema para obtener más información.',
  )
  assert.equal(JSON.stringify(made[0].options).includes('sensitive'), false)
  const old = made[0]
  const oldClose = old.onclose
  publish(batch(), () => true)
  await flush()
  assert.equal(made.length, 2)
  assert.equal(old.closed, true)
  oldClose()
  made[1].onclick()
  assert.equal(clicks, 1)
  consumer.dispose()
})

test('prueba visible separada, permiso y sesión; sin apertura de Avisos', () => {
  setToken('another-token')
  made = []
  document.visibilityState = 'visible'
  FakeNotification.permission = 'granted'
  let clicks = 0
  const consumer = new Notifications(
    'account',
    revision(),
    presence,
    'opaque',
    () => clicks++,
  )
  assert.match(consumer.test(), /solicitó/)
  assert.match(made[0].options.body, /Prueba de notificación/)
  assert.match(made[0].options.tag, /test/)
  made[0].onclick()
  assert.equal(clicks, 0)
  FakeNotification.permission = 'denied'
  assert.match(consumer.test(), /Permite/)
  consumer.dispose()
  FakeNotification.permission = 'granted'
})

test('visibilidad, permiso, sesión y comprobación pendiente descartan lotes', async () => {
  setToken('third-token')
  made = []
  document.visibilityState = 'visible'
  let finish
  const slow = {
    check: () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  }
  const consumer = new Notifications(
    'account',
    revision(),
    slow,
    'opaque',
    () => {},
  )
  publish(batch(), () => true)
  assert.equal(made.length, 0)
  document.visibilityState = 'hidden'
  publish(batch(), () => true)
  publish(batch(), () => true)
  assert.equal(typeof finish, 'function')
  finish()
  await flush()
  assert.equal(made.length, 0)
  consumer.dispose()
})

test('un callback tardío tras cambio de sesión o desmontaje no emite', async () => {
  setToken('before')
  made = []
  document.visibilityState = 'hidden'
  let deliver
  const slow = {
    check(_account, _remaining, valid, emit) {
      return new Promise((resolve) => {
        deliver = () => {
          if (valid()) emit()
          resolve()
        }
      })
    },
  }
  const consumer = new Notifications(
    'account',
    revision(),
    slow,
    'opaque',
    () => {},
  )
  publish(batch(), () => true)
  setToken('replacement')
  deliver()
  await flush()
  assert.equal(made.length, 0)
  consumer.dispose()
})

test('error del constructor no impide otro consumidor y no reproduce lotes', async () => {
  setToken('failure')
  made = []
  document.visibilityState = 'hidden'
  const Original = globalThis.Notification
  globalThis.Notification = class extends Original {
    constructor() {
      super('failed', {})
      throw new Error('failure')
    }
  }
  let delivered = 0
  const consumer = new Notifications(
    'account',
    revision(),
    presence,
    'opaque',
    () => {},
  )
  // The batch publisher must continue even if the notification constructor fails.
  const { subscribeIncidentBatches } = await server.ssrLoadModule(
    '/src/features/avisos/incidentBatches.ts',
  )
  const unsubscribe = subscribeIncidentBatches(() => delivered++)
  publish(batch(), () => true)
  await flush()
  assert.equal(delivered, 1)
  unsubscribe()
  consumer.dispose()
  globalThis.Notification = Original
})

test('una alerta operativa cierra la prueba y su tag es distinto', async () => {
  setToken('priority')
  made = []
  document.visibilityState = 'visible'
  const consumer = new Notifications(
    'account',
    revision(),
    presence,
    'opaque',
    () => {},
  )
  consumer.test()
  const sample = made[0]
  document.visibilityState = 'hidden'
  publish(batch(), () => true)
  await flush()
  assert.equal(sample.closed, true)
  assert.notEqual(sample.options.tag, made[1].options.tag)
  assert.match(consumer.test(), /alerta activa/)
  consumer.dispose()
})

test('clic vencido no abre Avisos aunque el temporizador no se haya ejecutado', async () => {
  setToken('expired-click')
  made = []
  document.visibilityState = 'hidden'
  let clicks = 0
  const consumer = new Notifications(
    'account',
    revision(),
    presence,
    'opaque',
    () => clicks++,
  )
  publish(batch(), () => true)
  await flush()
  const now = Date.now
  try {
    Date.now = () => now() + 31000
    made[0].onclick()
    assert.equal(clicks, 0)
  } finally {
    Date.now = now
    consumer.dispose()
  }
})

test('lote caducado o reloj alterado no llega al constructor', async () => {
  setToken('clock')
  made = []
  document.visibilityState = 'hidden'
  let deliver
  const slow = {
    check(_account, _remaining, valid, emit) {
      return new Promise((resolve) => {
        deliver = () => {
          if (valid()) emit()
          resolve()
        }
      })
    },
  }
  const consumer = new Notifications(
    'account',
    revision(),
    slow,
    'opaque',
    () => {},
  )
  const now = Date.now
  try {
    publish(batch(), () => true)
    Date.now = () => now() + 4000
    deliver()
    await flush()
    Date.now = now
    publish(batch(), () => true)
    Date.now = () => now() - 10000
    deliver()
    await flush()
    assert.equal(made.length, 0)
  } finally {
    Date.now = now
    consumer.dispose()
  }
})

test('callback de error y clic de notificación sustituida no afectan la actual', async () => {
  setToken('stale')
  made = []
  document.visibilityState = 'hidden'
  let clicks = 0
  const consumer = new Notifications(
    'account',
    revision(),
    presence,
    'opaque',
    () => clicks++,
  )
  publish(batch(), () => true)
  await flush()
  const staleError = made[0].onerror
  const staleClick = made[0].onclick
  publish(batch(), () => true)
  await flush()
  staleError()
  staleClick()
  assert.equal(clicks, 0)
  made[1].onclick()
  assert.equal(clicks, 1)
  consumer.dispose()
})

test('dispose cierra prueba activa y clic tardío no abre Avisos', () => {
  setToken('dispose')
  made = []
  document.visibilityState = 'visible'
  let clicks = 0
  const consumer = new Notifications(
    'account',
    revision(),
    presence,
    'opaque',
    () => clicks++,
  )
  consumer.test()
  const click = made[0].onclick
  assert.equal(made[0].options.silent, true)
  assert.equal('vibrate' in made[0].options, false)
  assert.equal('icon' in made[0].options, false)
  consumer.dispose()
  assert.equal(made[0].closed, true)
  click()
  assert.equal(clicks, 0)
})

test('el presupuesto empieza al recibir el lote antes de cerrar una prueba anterior', async () => {
  setToken('receipt-clock')
  made = []
  document.visibilityState = 'visible'
  const consumer = new Notifications(
    'account',
    revision(),
    presence,
    'opaque',
    () => {},
  )
  consumer.test()
  const now = Date.now
  try {
    made[0].close = () => {
      Date.now = () => now() + 4000
    }
    document.visibilityState = 'hidden'
    publish(batch(), () => true)
    await flush()
    assert.equal(made.length, 1)
  } finally {
    Date.now = now
    consumer.dispose()
  }
})
