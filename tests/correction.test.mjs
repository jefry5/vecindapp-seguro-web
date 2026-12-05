import assert from 'node:assert/strict'
import { before, after, test } from 'node:test'
import { resolve } from 'node:path'
import { createServer } from 'vite'

const storage = { getItem: () => null, setItem() {}, removeItem() {} }
globalThis.window = {
  localStorage: storage,
  sessionStorage: storage,
  addEventListener() {},
}
let server, intents, api, http, calls, handler
const event = (review_status = 'confirmed', version = 3) => ({
  id: 'case/1',
  review_status,
  version,
})
const response = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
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
  intents = await server.ssrLoadModule(
    '/src/features/centro-operativo/correctionIntents.ts',
  )
  api = await server.ssrLoadModule('/src/features/centro-operativo/api.ts')
  http = await server.ssrLoadModule('/src/shared/api/httpClient.ts')
  http.setSessionToken('ficticio')
  globalThis.fetch = (url, options) => {
    calls.push({ url, options })
    return handler(url, options)
  }
})
after(async () => server?.close())

test('CP-CDEC01–03: solo estados decididos permiten corregir', () => {
  assert.equal(intents.canCorrect(event('confirmed')), true)
  assert.equal(intents.canCorrect(event('dismissed')), true)
  assert.equal(intents.canCorrect(event('pending')), false)
})

test('CP-CDEC04–07: motivo normalizado, vacío y longitud Unicode', () => {
  for (const value of ['', '  \n '])
    assert.throws(() => intents.createCorrectionIntent(event(), value, 7))
  assert.equal(
    intents.createCorrectionIntent(event(), '  revisión  ', 7).reason,
    'revisión',
  )
  assert.equal(intents.correctionReasonLength('😀'.repeat(1000)), 1000)
  assert.equal(
    intents.createCorrectionIntent(event(), '😀'.repeat(1000), 7).reason.length,
    2000,
  )
  assert.throws(() =>
    intents.createCorrectionIntent(event(), '😀'.repeat(1001), 7),
  )
})

test('CP-CDEC08–09,12–13: POST con cuerpo, clave y respuesta comprobada; reintento idéntico', async () => {
  calls = []
  handler = async () =>
    response({ event_id: 'case/1', review_status: 'pending', version: 4 })
  const intent = intents.createCorrectionIntent(
    event(),
    '  motivo  ',
    http.getSessionRevision(),
  )
  await api.correctDecision(intent)
  await api.correctDecision(intent)
  assert.equal(
    calls[0].url,
    'https://test.invalid/api/v1/events/case%2F1/corrections',
  )
  assert.equal(calls[0].options.method, 'POST')
  assert.equal(
    calls[0].options.headers['Idempotency-Key'],
    intent.idempotencyKey,
  )
  assert.deepEqual(JSON.parse(calls[0].options.body), {
    target_status: 'pending',
    reason: 'motivo',
    expected_version: 3,
  })
  assert.equal(calls[0].options.body, calls[1].options.body)
  assert.equal(
    calls[0].options.headers['Idempotency-Key'],
    calls[1].options.headers['Idempotency-Key'],
  )
  assert.notEqual(
    intents.createCorrectionIntent(event(), 'motivo', 7).idempotencyKey,
    intent.idempotencyKey,
  )
})

test('CP-CDEC10: rechaza respuestas inválidas o de otra incidencia', async () => {
  calls = []
  const intent = intents.createCorrectionIntent(event(), 'motivo', 7)
  for (const data of [
    null,
    {},
    { event_id: 'otra', review_status: 'pending', version: 4 },
    { event_id: 'case/1', review_status: 'confirmed', version: 4 },
    { event_id: 'case/1', review_status: 'pending', version: 5 },
  ]) {
    handler = async () => response(data)
    await assert.rejects(api.correctDecision(intent))
  }
})

test('CP-CDEC14–16,26–28: conserva errores estructurados del servidor', async () => {
  calls = []
  const intent = intents.createCorrectionIntent(event(), 'motivo', 7)
  for (const [status, code] of [
    [409, 'VERSION_CONFLICT'],
    [422, 'TRANSITION_NOT_ALLOWED'],
    [409, 'IDEMPOTENCY_CONFLICT'],
    [403, 'FORBIDDEN'],
    [404, 'NOT_FOUND'],
    [503, 'SERVICE_UNAVAILABLE'],
  ]) {
    handler = async () => response({ code, message: 'error simulado' }, status)
    await assert.rejects(
      api.correctDecision(intent),
      (error) =>
        error instanceof http.ApiError &&
        error.status === status &&
        error.code === code,
    )
  }
})

test('CP-CDEC24: error de red no se presenta como éxito', async () => {
  calls = []
  handler = async () => {
    throw new Error('red simulada')
  }
  await assert.rejects(
    api.correctDecision(intents.createCorrectionIntent(event(), 'motivo', 7)),
    http.NetworkError,
  )
})

test('CP-CDEC01–03: el panel presenta la acción solo en estados decididos', async () => {
  const React = await import('react')
  const { renderToStaticMarkup } = await import('react-dom/server')
  const { MemoryRouter } = await import('react-router')
  const { EvidencePanel } = await server.ssrLoadModule(
    '/src/features/centro-operativo/components/EvidencePanel.tsx',
  )
  const noop = () => {}
  const render = (status) =>
    renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(EvidencePanel, {
          event: {
            ...event(status),
            type: 'possible_robbery',
            business: { name: 'Ejemplo' },
            evidence: null,
            decision: null,
          },
          evidence: null,
          onRetryEvidence: noop,
          onRetryEvent: noop,
          onDecide: noop,
          deciding: false,
          onCorrect: noop,
          correcting: false,
          onRetryCorrection: noop,
          onRetryUncertain: noop,
          onCheckUncertain: noop,
          online: true,
          navigation: { previousHref: null, nextHref: null, label: 'Ejemplo' },
          filter: 'all',
          onFilterChange: noop,
        }),
      ),
    )
  assert.match(render('confirmed'), /Corregir decisión/)
  assert.match(render('dismissed'), /Corregir decisión/)
  assert.doesNotMatch(render('pending'), /Corregir decisión/)
})

test('CP-CDEC18: diálogo desactualizado no permite confirmar', async () => {
  const React = await import('react')
  const { renderToStaticMarkup } = await import('react-dom/server')
  const { CorrectionDialog } = await server.ssrLoadModule(
    '/src/features/centro-operativo/components/CorrectionDialog.tsx',
  )
  const html = renderToStaticMarkup(
    React.createElement(CorrectionDialog, {
      target: { eventId: 'x', version: 1 },
      status: 'confirmed',
      stale: true,
      processing: false,
      online: true,
      onClose() {},
      onConfirm() {},
    }),
  )
  assert.match(html, /La incidencia cambió/)
  assert.match(html, /disabled=""[^>]*>Devolver a pendiente/)
})

test('aislamiento HTTP: POST pendiente conserva la credencial capturada al cambiar sesión', async () => {
  calls = []
  http.setSessionToken('sesion-a-ficticia')
  let finish
  handler = () =>
    new Promise((resolve) => {
      finish = resolve
    })
  const revision = http.getSessionRevision()
  const intent = intents.createCorrectionIntent(event(), 'motivo', revision)
  const pending = api.correctDecision(intent)
  http.setSessionToken('sesion-b-ficticia')
  assert.notEqual(http.getSessionRevision(), revision)
  assert.equal(calls.length, 1)
  assert.equal(
    calls[0].options.headers.Authorization,
    'Bearer sesion-a-ficticia',
  )
  finish(response({ event_id: 'case/1', review_status: 'pending', version: 4 }))
  await pending
  assert.equal(calls.length, 1)
})

test('reintento simulado usa cuerpo y clave originales aunque la respuesta anterior se pierda', async () => {
  calls = []
  http.setSessionToken('sesion-a-ficticia')
  const intent = intents.createCorrectionIntent(
    event(),
    '  motivo original  ',
    http.getSessionRevision(),
  )
  let rejectFirst
  handler = () =>
    new Promise((resolve, reject) => {
      rejectFirst = reject
    })
  const first = api.correctDecision(intent)
  rejectFirst(new Error('respuesta perdida'))
  await assert.rejects(first, http.NetworkError)
  handler = async () =>
    response({ event_id: 'case/1', review_status: 'pending', version: 4 })
  await api.correctDecision(intent)
  assert.equal(calls[0].options.body, calls[1].options.body)
  assert.equal(
    calls[0].options.headers['Idempotency-Key'],
    calls[1].options.headers['Idempotency-Key'],
  )
  for (const changed of [
    intents.createCorrectionIntent(
      event('confirmed', 4),
      'motivo original',
      intent.sessionRevision,
    ),
    intents.createCorrectionIntent(
      event(),
      'otro motivo',
      intent.sessionRevision,
    ),
  ]) {
    assert.notEqual(changed.idempotencyKey, intent.idempotencyKey)
  }
})

test('diálogo en curso: cancelar y confirmar se renderizan deshabilitados', async () => {
  const React = await import('react')
  const { renderToStaticMarkup } = await import('react-dom/server')
  const { CorrectionDialog } = await server.ssrLoadModule(
    '/src/features/centro-operativo/components/CorrectionDialog.tsx',
  )
  const html = renderToStaticMarkup(
    React.createElement(CorrectionDialog, {
      target: { eventId: 'x', version: 3 },
      status: 'confirmed',
      stale: false,
      processing: true,
      online: true,
      onClose() {},
      onConfirm() {},
    }),
  )
  assert.match(html, /disabled=""[^>]*>Cancelar/)
  assert.match(html, /disabled=""[^>]*>Procesando/)
})

test('resultado incierto debe mostrarse sin texto corrupto', async () => {
  const React = await import('react')
  const { renderToStaticMarkup } = await import('react-dom/server')
  const { MemoryRouter } = await import('react-router')
  const { EvidencePanel } = await server.ssrLoadModule(
    '/src/features/centro-operativo/components/EvidencePanel.tsx',
  )
  const noop = () => {}
  const html = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      null,
      React.createElement(EvidencePanel, {
        event: {
          ...event('pending', 4),
          type: 'possible_robbery',
          business: { name: 'Ejemplo' },
          evidence: null,
          decision: null,
        },
        evidence: null,
        onRetryEvidence: noop,
        onRetryEvent: noop,
        onDecide: noop,
        deciding: false,
        onCorrect: noop,
        correcting: false,
        onRetryCorrection: noop,
        onRetryUncertain: noop,
        onCheckUncertain: noop,
        uncertainCorrection: intents.createCorrectionIntent(
          event(),
          'motivo',
          1,
        ),
        online: true,
        navigation: { previousHref: null, nextHref: null, label: 'Ejemplo' },
        filter: 'all',
        onFilterChange: noop,
      }),
    ),
  )
  assert.match(html, /por sí solo no identifica quién la realizó/)
})

test('respuesta histórica validada seguida de lectura de detalle más reciente en clientes API', async () => {
  calls = []
  http.setSessionToken('sesion-a-ficticia')
  const intent = intents.createCorrectionIntent(
    event(),
    'motivo',
    http.getSessionRevision(),
  )
  handler = async (url) =>
    String(url).endsWith('/corrections')
      ? response({ event_id: 'case/1', review_status: 'pending', version: 4 })
      : response({
          event: event('dismissed', 5),
          activity: [
            { kind: 'correction_recorded' },
            { kind: 'decision_recorded' },
          ],
        })
  await api.correctDecision(intent)
  const fresh = await api.getEvent(intent.eventId)
  assert.equal(fresh.event.review_status, 'dismissed')
  assert.equal(fresh.event.version, 5)
  assert.equal(fresh.activity.length, 2)
  assert.deepEqual(
    calls.map((call) => call.options.method),
    ['POST', 'GET'],
  )
})

test('una respuesta tardía 401 del POST no elimina la sesión de reemplazo', async () => {
  calls = []
  http.setSessionToken('sesion-a-ficticia')
  const intent = intents.createCorrectionIntent(
    event(),
    'motivo',
    http.getSessionRevision(),
  )
  let finish
  handler = () =>
    new Promise((resolve) => {
      finish = resolve
    })
  const pending = api.correctDecision(intent)
  http.setSessionToken('sesion-b-ficticia')
  const revisionB = http.getSessionRevision()
  finish(response({ code: 'UNAUTHENTICATED', message: 'sesión simulada' }, 401))
  await assert.rejects(
    pending,
    (error) => error instanceof http.ApiError && error.status === 401,
  )
  assert.equal(http.getSessionRevision(), revisionB)
  assert.equal(http.hasSessionToken(), true)
})

test('REG-COR03 y 10: reconsultar el listado mediante el cliente no repite el POST', async () => {
  calls = []
  http.setSessionToken('sesion-a-ficticia')
  const intent = intents.createCorrectionIntent(
    event(),
    'motivo',
    http.getSessionRevision(),
  )
  let listCalls = 0
  handler = async (url, options) => {
    if (options.method === 'POST')
      return response({
        event_id: 'case/1',
        review_status: 'pending',
        version: 4,
      })
    if (new URL(url).pathname === '/api/v1/events') {
      listCalls += 1
      return listCalls === 1
        ? response({ code: 'SERVICE_UNAVAILABLE', message: 'simulado' }, 503)
        : response({ items: [], next_cursor: null })
    }
    return response({
      event: event('pending', 4),
      activity: [{ kind: 'correction_recorded' }],
    })
  }
  await api.correctDecision(intent)
  await api.getEvent(intent.eventId)
  await assert.rejects(api.listEvents())
  await api.listEvents()
  assert.deepEqual(
    calls.map((call) => call.options.method ?? 'GET'),
    ['POST', 'GET', 'GET', 'GET'],
  )
})

test('REG-COR04 y 05: fallos independientes de lecturas no invalidan respuesta confirmada del cliente', async () => {
  calls = []
  http.setSessionToken('sesion-a-ficticia')
  const intent = intents.createCorrectionIntent(
    event(),
    'motivo',
    http.getSessionRevision(),
  )
  handler = async (_url, options) =>
    options.method === 'POST'
      ? response({ event_id: 'case/1', review_status: 'pending', version: 4 })
      : response({ code: 'SERVICE_UNAVAILABLE', message: 'simulado' }, 503)
  await assert.doesNotReject(api.correctDecision(intent))
  await assert.rejects(api.getEvent(intent.eventId))
  await assert.rejects(api.listEvents())
  assert.equal(calls.filter((call) => call.options.method === 'POST').length, 1)
})
