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
let server, Manager, api, types
const notice = (id, acknowledged_at = null) => ({
  event_id: id,
  kind: 'authority',
  revision: 1,
  type: 'possible_robbery',
  severity: 'high',
  review_status: 'pending',
  occurred_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  business: { id: 'business', name: 'Example' },
  acknowledged_at,
})
const page = (items = [], next_cursor = null) => ({
  kind: 'authority',
  items,
  next_cursor,
})
const ok = (body) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
const deferred = () => {
  let resolve
  const promise = new Promise((r) => {
    resolve = r
  })
  return { promise, resolve }
}
let handler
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
  ;({ NoticesManager: Manager } = await server.ssrLoadModule(
    '/src/features/avisos/noticesManager.ts',
  ))
  api = await server.ssrLoadModule('/src/features/avisos/api.ts')
  types = await server.ssrLoadModule('/src/features/avisos/types.ts')
  globalThis.fetch = (url, options) => handler(new URL(url), options)
})
after(async () => server?.close())

test('valida los contratos de pagina y reconocimiento', async () => {
  assert.equal(types.isNoticePage(page([notice('1')])), true)
  for (const bad of [
    null,
    {},
    { ...page(), next_cursor: 5 },
    page([{ ...notice('1'), business: null }]),
    page([{ ...notice('1'), acknowledged_at: 'bad' }]),
    page([{ ...notice('1'), severity: 'bad' }]),
  ])
    assert.equal(types.isNoticePage(bad), false)
  handler = async () =>
    ok({ event_id: 'different', acknowledged_at: '2026-01-01T00:00:00Z' })
  await assert.rejects(api.acknowledgeNotice('1'))
  handler = async () => ok({ items: [] })
  await assert.rejects(api.listAuthorityNotices())
})

test('carga inicial, vacio, error y recuperacion', async () => {
  const manager = new Manager(() => {})
  handler = async () => ok(page())
  await manager.refresh(true)
  assert.equal(manager.state.loaded, true)
  assert.deepEqual(manager.state.items, [])
  assert.equal(manager.state.count, 0)
  handler = async () => {
    throw new Error('offline')
  }
  await manager.refresh(true)
  assert.equal(manager.state.count, 0)
  assert.equal(manager.state.countStale, true)
  assert.ok(manager.state.listError)
  handler = async () => ok(page([notice('1')]))
  await manager.refresh(true)
  assert.equal(manager.state.items[0].event_id, '1')
  assert.equal(manager.state.count, 1)
  assert.equal(manager.state.countStale, false)
  manager.dispose()
  const fresh = new Manager(() => {})
  handler = async () => {
    throw new Error('offline')
  }
  await fresh.refresh(true)
  assert.equal(fresh.state.loaded, false)
  assert.ok(fresh.state.listError)
  assert.equal(fresh.state.count, null)
  fresh.dispose()
})

test('contador enumera hasta 10, evita duplicados y detecta cursor repetido', async () => {
  const manager = new Manager(() => {})
  let calls = 0
  handler = async (url) => {
    calls++
    return ok(
      url.searchParams.has('cursor')
        ? page(
            [
              notice('2'),
              ...Array.from({ length: 8 }, (_, i) => notice(String(i + 3))),
            ],
            'more',
          )
        : page([notice('1'), notice('2')], 'next'),
    )
  }
  await manager.refresh()
  assert.equal(manager.state.count, 10)
  assert.equal(calls, 2)
  calls = 0
  handler = async () => {
    calls++
    return ok(page([notice('1')], 'same'))
  }
  await manager.refresh()
  assert.equal(manager.state.count, 10)
  assert.equal(manager.state.countStale, true)
  assert.equal(calls, 2)
  manager.dispose()
})

test('paginacion, duplicados, error y reconciliacion de primera pagina', async () => {
  const manager = new Manager(() => {})
  let moreFails = true
  let updated = false
  handler = async (url) => {
    if (url.searchParams.has('unread')) return ok(page())
    if (url.searchParams.has('cursor')) {
      if (moreFails) throw new Error('offline')
      return ok(page([notice('2'), notice('3')]))
    }
    return ok(
      updated
        ? page([notice('new'), notice('1')], 'new-cursor')
        : page([notice('1'), notice('2')], 'old-cursor'),
    )
  }
  await manager.refresh(true)
  assert.equal(manager.state.cursor, 'old-cursor')
  await manager.loadMore()
  assert.equal(manager.state.items.length, 2)
  assert.ok(manager.state.moreError)
  moreFails = false
  await manager.loadMore()
  assert.deepEqual(
    manager.state.items.map((n) => n.event_id),
    ['1', '2', '3'],
  )
  assert.equal(manager.state.cursor, null)
  updated = true
  await manager.refresh(true)
  assert.deepEqual(
    manager.state.items.map((n) => n.event_id),
    ['new', '1', '2', '3'],
  )
  assert.equal(manager.state.cursor, null)
  manager.dispose()
})

test('reconocimiento no duplica, confirma y reconcilia; fallo conserva lectura', async () => {
  const manager = new Manager(() => {})
  const put = deferred()
  let puts = 0
  let read = false
  handler = async (url, options) => {
    if (options.method === 'PUT') {
      puts++
      return put.promise
    }
    if (url.searchParams.has('unread'))
      return ok(page(read ? [] : [notice('1')]))
    return ok(page([notice('1', read ? '2026-01-01T01:00:00Z' : null)]))
  }
  await manager.refresh(true)
  const item = manager.state.items[0]
  const a = manager.acknowledge(item)
  const b = manager.acknowledge(item)
  assert.equal(puts, 1)
  read = true
  put.resolve(ok({ event_id: '1', acknowledged_at: '2026-01-01T01:00:00Z' }))
  await Promise.all([a, b])
  assert.equal(manager.state.items[0].acknowledged_at, '2026-01-01T01:00:00Z')
  assert.equal(manager.state.count, 0)
  await manager.acknowledge(manager.state.items[0])
  assert.equal(puts, 1)
  manager.dispose()
  const failing = new Manager(() => {})
  handler = async (url, options) =>
    options.method === 'PUT'
      ? new Response('{}', { status: 503 })
      : ok(page([notice('2')]))
  await failing.refresh(true)
  await failing.acknowledge(failing.state.items[0])
  assert.equal(failing.state.items[0].acknowledged_at, null)
  assert.ok(failing.state.acknowledgmentError)
  failing.dispose()
})

test('no solapa sondeos y descarta respuestas al desmontar', async () => {
  const pending = deferred()
  let calls = 0
  let publications = 0
  const manager = new Manager(() => {
    publications++
  })
  handler = async () => {
    calls++
    return pending.promise
  }
  const one = manager.refresh()
  const two = manager.refresh()
  assert.equal(calls, 1)
  manager.dispose()
  const before = publications
  pending.resolve(ok(page([notice('old')])))
  await Promise.all([one, two])
  assert.equal(publications, before)
  const next = new Manager(() => {})
  handler = async () => ok(page([notice('new')]))
  await next.refresh(true)
  assert.equal(next.state.items[0].event_id, 'new')
  assert.equal(manager.state.count, null)
  next.dispose()
})

test('una respuesta anterior al reconocimiento no revierte la lectura', async () => {
  const manager = new Manager(() => {})
  const delayed = deferred()
  let delaying = false
  let read = false
  handler = async (url, options) => {
    if (options.method === 'PUT') {
      read = true
      return ok({ event_id: '1', acknowledged_at: '2026-01-01T01:00:00Z' })
    }
    if (delaying && !url.searchParams.has('unread')) {
      delaying = false
      return delayed.promise
    }
    return ok(
      url.searchParams.has('unread')
        ? page(read ? [] : [notice('1')])
        : page([notice('1', read ? '2026-01-01T01:00:00Z' : null)]),
    )
  }
  await manager.refresh(true)
  delaying = true
  const polling = manager.refresh(true)
  const ack = manager.acknowledge(manager.state.items[0])
  await Promise.resolve()
  delayed.resolve(ok(page([notice('1')])))
  await Promise.all([polling, ack])
  assert.equal(manager.state.items[0].acknowledged_at, '2026-01-01T01:00:00Z')
  assert.equal(manager.state.count, 0)
  manager.dispose()
})

test('cuenta menos de diez solo al finalizar paginas y conserva cursor opaco', async () => {
  const manager = new Manager(() => {})
  let calls = 0
  handler = async (url) => {
    calls++
    assert.equal(url.searchParams.get('limit'), '10')
    assert.equal(url.searchParams.get('unread'), 'true')
    return ok(
      url.searchParams.has('cursor')
        ? page([notice('2'), notice('3')])
        : page([notice('1'), notice('2')], 'cursor opaco/+'),
    )
  }
  await manager.refresh()
  assert.equal(calls, 2)
  assert.equal(manager.state.count, 3)
  manager.dispose()
})

test('un cambio real de revision impide publicar respuestas de la sesion previa', async () => {
  const http = await server.ssrLoadModule('/src/shared/api/httpClient.ts')
  const pending = deferred()
  let published = 0
  const manager = new Manager(() => {
    published++
  })
  handler = async () => pending.promise
  const operation = manager.refresh()
  http.setSessionToken('fake-account-b')
  const afterSwitch = published
  pending.resolve(ok(page([notice('previous-account')])))
  await operation
  assert.equal(published, afterSwitch)
  assert.equal(manager.state.count, null)
  manager.dispose()
  http.clearSessionToken()
})

test('reconocimiento sin conexion no realiza ninguna solicitud', async () => {
  const manager = new Manager(() => {})
  let calls = 0
  handler = async () => {
    calls++
    return ok(page())
  }
  await manager.acknowledge(notice('1'), false)
  assert.equal(calls, 0)
  assert.ok(manager.state.acknowledgmentError)
  manager.dispose()
})

test('interfaz conserva controles de avisos y etiqueta accesible del limite', async () => {
  const React = await import('react')
  const { renderToStaticMarkup } = await import('react-dom/server')
  const { MemoryRouter } = await import('react-router')
  const { TopBar } = await server.ssrLoadModule('/src/app/TopBar.tsx')
  const { AvisosDialog } = await server.ssrLoadModule(
    '/src/features/avisos/AvisosDialog.tsx',
  )
  const noop = () => {}
  const top = renderToStaticMarkup(
    React.createElement(TopBar, {
      account: null,
      online: true,
      unreadCount: 10,
      noticesStale: false,
      onOpenAccount: noop,
      onOpenAvisos: noop,
      onLogout: noop,
      onOpenSidebar: noop,
    }),
  )
  assert.match(top, /9\+/)
  assert.match(top, /más de 9 avisos sin leer/)
  const state = {
    items: [notice('evt')],
    cursor: 'next',
    loaded: true,
    loading: false,
    loadingMore: false,
    listError: null,
    moreError: null,
    count: 1,
    countStale: false,
    countLoading: false,
    countError: null,
    acknowledgmentError: null,
    open: noop,
    loadMore: noop,
    acknowledge: noop,
  }
  const dialog = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      null,
      React.createElement(AvisosDialog, {
        notices: state,
        onClose: noop,
        onOpenPreferences: noop,
      }),
    ),
  )
  assert.match(dialog, /Cargar más/)
  assert.match(dialog, /Sin leer/)
  assert.match(dialog, /Preferencias de avisos/)
  assert.match(dialog, /Cerrar/)
})

test('indicador visual sigue la lectura confirmada y conserva el estado ante fallo', async () => {
  const React = await import('react')
  const { renderToStaticMarkup } = await import('react-dom/server')
  const { MemoryRouter } = await import('react-router')
  const { AvisosDialog } = await server.ssrLoadModule(
    '/src/features/avisos/AvisosDialog.tsx',
  )
  const manager = new Manager(() => {})
  const noop = () => {}
  manager.state.items = [notice('evt')]
  manager.state.loaded = true
  const render = () =>
    renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(AvisosDialog, {
          notices: {
            ...manager.state,
            open: noop,
            close: noop,
            loadMore: noop,
            retryList: noop,
            resetPagination: noop,
            acknowledge: noop,
          },
          onClose: noop,
          onOpenPreferences: noop,
        }),
      ),
    )
  const unread = () => {
    const html = render()
    assert.match(html, /bg-brand-50/)
    assert.match(html, /rounded-full bg-brand-600/)
    assert.match(html, /class="text-xs text-neutral-500">Sin leer<\/span>/)
    assert.doesNotMatch(html, /class="sr-only">Sin leer/)
    assert.match(html, /aria-hidden="true" class="absolute/)
  }
  unread()
  handler = async (_url, options) =>
    options.method === 'PUT' ? new Response('{}', { status: 503 }) : ok(page())
  await manager.acknowledge(manager.state.items[0])
  unread()
  const pending = deferred()
  handler = async (_url, options) =>
    options.method === 'PUT' ? pending.promise : ok(page())
  const acknowledgment = manager.acknowledge(manager.state.items[0])
  unread()
  pending.resolve(
    ok({ event_id: 'evt', acknowledged_at: '2026-01-01T01:00:00Z' }),
  )
  await acknowledgment
  const html = render()
  assert.match(html, /bg-white/)
  assert.doesNotMatch(html, /bg-brand-50|rounded-full bg-brand-600/)
  assert.match(html, /class="text-xs text-neutral-500">Leído<\/span>/)
  assert.doesNotMatch(html, /class="sr-only">Leído/)
  assert.match(html, /aria-hidden="true" class="absolute/)
  manager.dispose()
})

test('recupera desplazamiento de cabecera y lectura de otra sesion', async () => {
  const manager = new Manager(() => {})
  let phase = 0
  handler = async (url) => {
    if (url.searchParams.has('unread')) return ok(page())
    if (url.pathname.endsWith('/older'))
      return ok({
        kind: 'authority',
        notice: notice('older', '2026-01-01T01:00:00Z'),
      })
    if (url.searchParams.get('cursor') === 'old')
      return ok(page([notice('older')]))
    if (phase && url.searchParams.get('cursor') === 'head')
      return ok(page([notice('new2'), notice('first')], 'gap'))
    return ok(
      phase ? page([notice('new1')], 'head') : page([notice('first')], 'old'),
    )
  }
  await manager.refresh(true)
  await manager.loadMore()
  phase = 1
  await manager.refresh(true, true)
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(
    manager.state.items.map((n) => n.event_id),
    ['new1', 'new2', 'first', 'older'],
  )
  assert.equal(manager.state.items[3].acknowledged_at, '2026-01-01T01:00:00Z')
  assert.equal(manager.state.cursor, null)
  manager.dispose()
})

test('cambio de sesion entre paginas no envia solicitudes con credenciales nuevas', async () => {
  const http = await server.ssrLoadModule('/src/shared/api/httpClient.ts')
  http.setSessionToken('fake-a')
  const pending = deferred()
  const used = []
  handler = async (_url, options) => {
    used.push(options.headers.Authorization)
    return pending.promise
  }
  const manager = new Manager(() => {})
  const operation = manager.refreshCount()
  http.setSessionToken('fake-b')
  pending.resolve(ok(page([notice('a')], 'next')))
  await operation
  assert.deepEqual(used, ['Bearer fake-a'])
  manager.dispose()
  http.clearSessionToken()
})

test('cambio de sesion en cabecera y carga adicional no encadena solicitudes', async () => {
  const http = await server.ssrLoadModule('/src/shared/api/httpClient.ts')
  for (const mode of ['head', 'more']) {
    http.setSessionToken('fake-a')
    const pending = deferred()
    const used = []
    let defer = false
    handler = async (url, options) => {
      used.push(options.headers.Authorization)
      if (
        defer &&
        (mode === 'more'
          ? url.searchParams.has('cursor')
          : !url.searchParams.has('unread'))
      )
        return pending.promise
      return ok(
        url.searchParams.has('unread')
          ? page()
          : page([notice('old')], 'old-cursor'),
      )
    }
    const manager = new Manager(() => {})
    await manager.refresh(true)
    used.length = 0
    defer = true
    const op = mode === 'more' ? manager.loadMore() : manager.refreshList()
    http.setSessionToken('fake-b')
    pending.resolve(ok(page([notice('new')], 'next')))
    await op
    await new Promise((resolve) => setImmediate(resolve))
    assert.deepEqual(used, ['Bearer fake-a'])
    manager.dispose()
    http.clearSessionToken()
  }
})

test('sesiones diferentes de la misma cuenta descartan el reconocimiento pendiente', async () => {
  const http = await server.ssrLoadModule('/src/shared/api/httpClient.ts')
  http.setSessionToken('fake-same-account-a')
  const pending = deferred()
  const used = []
  handler = async (_url, options) => {
    used.push(options.headers.Authorization)
    return pending.promise
  }
  let publications = 0
  const manager = new Manager(() => publications++)
  const operation = manager.acknowledge(notice('one'))
  http.setSessionToken('fake-same-account-b')
  const mark = publications
  pending.resolve(
    ok({ event_id: 'one', acknowledged_at: '2026-01-01T00:00:00Z' }),
  )
  await operation
  assert.equal(publications, mark)
  assert.deepEqual(used, ['Bearer fake-same-account-a'])
  manager.dispose()
  http.clearSessionToken()
})

test('sondeo cerrado mantiene una solicitud para distintos tamanos de lista', async () => {
  for (const size of [0, 20, 50, 100, 200]) {
    const manager = new Manager(() => {})
    const requests = []
    manager.state.items = Array.from({ length: size }, (_, i) =>
      notice(String(i)),
    )
    manager.state.loaded = size > 0
    handler = async (url) => {
      requests.push(url)
      return ok(page())
    }
    await manager.refresh()
    assert.equal(requests.length, 1)
    assert.equal(requests[0].searchParams.get('unread'), 'true')
    manager.dispose()
  }
})

test('sondeo abierto acota cabecera y detalle y progresa en historial', async () => {
  const manager = new Manager(() => {})
  manager.setOpen(true)
  manager.state.loaded = true
  manager.state.items = Array.from({ length: 200 }, (_, i) => notice(String(i)))
  const requests = []
  handler = async (url) => {
    requests.push(url)
    if (url.searchParams.has('unread')) return ok(page())
    if (url.pathname.endsWith('/notices'))
      return ok(page(manager.state.items.slice(0, 20), 'cursor'))
    const id = url.pathname.split('/').pop()
    return ok({ kind: 'authority', notice: notice(id) })
  }
  for (let i = 0; i < 2; i++) {
    await manager.refresh()
    await new Promise((resolve) => setImmediate(resolve))
  }
  assert.equal(requests.length, 6)
  const details = requests
    .filter((url) => !url.pathname.endsWith('/notices'))
    .map((url) => url.pathname)
  assert.equal(details.length, 2)
  assert.notEqual(details[0], details[1])
  manager.dispose()
})

test('cabecera con muchos avisos nuevos avanza como maximo una pagina adicional por ciclo', async () => {
  const manager = new Manager(() => {})
  manager.setOpen(true)
  manager.state.loaded = true
  manager.state.items = [notice('old')]
  let listCalls = 0
  handler = async (url) => {
    if (url.searchParams.has('unread')) return ok(page())
    if (!url.pathname.endsWith('/notices'))
      return ok({ kind: 'authority', notice: notice('old') })
    listCalls++
    return url.searchParams.has('cursor')
      ? ok(page([notice('gap')], 'next-gap'))
      : ok(page([notice('new')], 'first-gap'))
  }
  await manager.refresh()
  assert.equal(listCalls, 2)
  assert.equal(manager.state.gapPending, true)
  assert.ok(manager.state.items.some((n) => n.event_id === 'old'))
  manager.dispose()
})

test('lectura confirma contador mientras el listado sigue pendiente', async () => {
  const manager = new Manager(() => {})
  const pending = deferred()
  let unread = true
  let countCalls = 0
  handler = async (url, options) => {
    if (options.method === 'PUT') {
      unread = false
      return ok({ event_id: 'one', acknowledged_at: '2026-01-01T01:00:00Z' })
    }
    if (url.searchParams.has('unread')) {
      countCalls++
      return ok(page(unread ? [notice('one')] : []))
    }
    return pending.promise
  }
  const list = manager.refreshList()
  await manager.acknowledge(notice('one'))
  assert.equal(manager.state.count, 0)
  assert.equal(countCalls, 1)
  assert.equal(manager.state.loading, true)
  pending.resolve(ok(page()))
  await list
  manager.dispose()
})

test('contador anterior a la lectura se descarta y se reconsulta sin solaparse', async () => {
  const manager = new Manager(() => {})
  const old = deferred()
  let calls = 0
  handler = async (url, options) => {
    if (options.method === 'PUT')
      return ok({ event_id: 'one', acknowledged_at: '2026-01-01T01:00:00Z' })
    calls++
    return calls === 1 ? old.promise : ok(page())
  }
  const first = manager.refreshCount()
  const ack = manager.acknowledge(notice('one'))
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(calls, 1)
  old.resolve(ok(page([notice('one')])))
  await Promise.all([first, ack])
  assert.equal(calls, 2)
  assert.equal(manager.state.count, 0)
  manager.dispose()
})

test('detecta ciclos de cursores, conserva filas y permite reiniciar', async () => {
  for (const chain of [
    ['A', 'A'],
    ['A', 'B', 'A'],
    ['A', 'B', 'C', 'B'],
  ]) {
    const manager = new Manager(() => {})
    manager.state.cursor = 'A'
    manager.state.loaded = true
    const next = new Map(
      chain.slice(0, -1).map((value, i) => [value, chain[i + 1]]),
    )
    handler = async (url) =>
      ok(
        page(
          [notice(url.searchParams.get('cursor'))],
          next.get(url.searchParams.get('cursor')) ?? null,
        ),
      )
    for (let i = 0; i < chain.length - 1; i++) await manager.loadMore()
    assert.equal(manager.state.paginationBroken, true)
    assert.ok(manager.state.items.length > 0)
    const before = manager.state.items.length
    await manager.loadMore()
    assert.equal(manager.state.items.length, before)
    manager.resetPagination()
    assert.equal(manager.state.paginationBroken, false)
    manager.dispose()
  }
})

test('reintento de pagina fallida no se confunde con ciclo', async () => {
  const manager = new Manager(() => {})
  manager.state.cursor = 'A'
  let calls = 0
  handler = async () => {
    calls++
    if (calls === 1) throw new Error('offline')
    return ok(page([notice('one')]))
  }
  await manager.loadMore()
  assert.ok(manager.state.moreError)
  await manager.loadMore()
  assert.equal(manager.state.paginationBroken, false)
  assert.equal(manager.state.cursor, null)
  assert.equal(manager.state.items.length, 1)
  manager.dispose()
})

test('cerrar dialogo cancela listado pero no reconocimiento en curso', async () => {
  const manager = new Manager(() => {})
  manager.setOpen(true)
  const list = deferred()
  const ack = deferred()
  let listSignal
  let ackSignal
  handler = async (url, options) => {
    if (options.method === 'PUT') {
      ackSignal = options.signal
      return ack.promise
    }
    if (url.searchParams.has('unread')) return ok(page())
    listSignal = options.signal
    return list.promise
  }
  const loading = manager.refreshList()
  const reading = manager.acknowledge(notice('one'))
  manager.setOpen(false)
  assert.equal(listSignal.aborted, true)
  assert.equal(ackSignal.aborted, false)
  list.resolve(ok(page()))
  ack.resolve(ok({ event_id: 'one', acknowledged_at: '2026-01-01T01:00:00Z' }))
  await Promise.all([loading, reading])
  assert.equal(manager.state.count, 0)
  manager.dispose()
})

test('cambio de cuenta durante recuperacion de hueco no consulta otra pagina', async () => {
  const http = await server.ssrLoadModule('/src/shared/api/httpClient.ts')
  http.setSessionToken('fake-a')
  const pending = deferred()
  const used = []
  let gapStarted = false
  handler = async (url, options) => {
    used.push(options.headers.Authorization)
    if (url.searchParams.has('cursor')) {
      gapStarted = true
      return pending.promise
    }
    return ok(page([notice('new')], 'A'))
  }
  const manager = new Manager(() => {})
  manager.state.loaded = true
  manager.state.items = [notice('old')]
  const operation = manager.refreshList()
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(gapStarted, true)
  http.setSessionToken('fake-b')
  pending.resolve(ok(page([notice('middle')], 'B')))
  await operation
  assert.deepEqual(used, ['Bearer fake-a', 'Bearer fake-a'])
  manager.dispose()
  http.clearSessionToken()
})

test('cambio de cuenta aborta detalle pendiente e impide nuevos lotes', async () => {
  const http = await server.ssrLoadModule('/src/shared/api/httpClient.ts')
  http.setSessionToken('fake-a')
  const pending = deferred()
  const used = []
  let detailSignal
  handler = async (url, options) => {
    used.push(options.headers.Authorization)
    if (!url.pathname.endsWith('/notices')) {
      detailSignal = options.signal
      return pending.promise
    }
    return ok(page([notice('first')]))
  }
  const manager = new Manager(() => {})
  manager.state.loaded = true
  manager.state.items = [notice('first'), notice('old'), notice('older')]
  await manager.refreshList()
  assert.equal(detailSignal.aborted, false)
  http.setSessionToken('fake-b')
  assert.equal(detailSignal.aborted, true)
  pending.resolve(ok({ kind: 'authority', notice: notice('old') }))
  await new Promise((resolve) => setImmediate(resolve))
  assert.ok(used.every((value) => value === 'Bearer fake-a'))
  assert.equal(used.length, 2)
  manager.dispose()
  http.clearSessionToken()
})

test('fallo individual no invalida cabecera y detalle restante puede cancelarse', async () => {
  const pending = deferred()
  let detailSignal
  let fail = true
  const manager = new Manager(() => {})
  manager.setOpen(true)
  manager.state.loaded = true
  manager.state.items = [notice('first'), notice('old')]
  handler = async (url, options) => {
    if (url.pathname.endsWith('/notices')) return ok(page([notice('first')]))
    if (fail) {
      fail = false
      throw new Error('offline')
    }
    detailSignal = options.signal
    return pending.promise
  }
  await manager.refreshList()
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(manager.state.items[0].event_id, 'first')
  assert.ok(manager.state.listError)
  await manager.refreshList()
  assert.ok(detailSignal)
  manager.dispose()
  assert.equal(detailSignal.aborted, true)
  pending.resolve(ok({ kind: 'authority', notice: notice('old') }))
  await new Promise((resolve) => setImmediate(resolve))
})

test('varias reconciliaciones de contador se agrupan y se recupera tras error', async () => {
  const pending = deferred()
  let calls = 0
  const manager = new Manager(() => {})
  manager.state.count = 4
  handler = async () => {
    calls++
    if (calls === 1) return pending.promise
    return ok(page())
  }
  const first = manager.refreshCount()
  const second = manager.refreshCount()
  const third = manager.refreshCount()
  assert.equal(calls, 1)
  pending.resolve(new Response('{}', { status: 503 }))
  await Promise.all([first, second, third])
  assert.equal(manager.state.count, 4)
  assert.equal(manager.state.countStale, true)
  await manager.refreshCount()
  assert.equal(manager.state.count, 0)
  assert.equal(manager.state.countStale, false)
  manager.dispose()
})

test('paginacion concurrente con cabecera conserva filas y elimina duplicados', async () => {
  const pending = deferred()
  const manager = new Manager(() => {})
  manager.state.loaded = true
  manager.state.items = [notice('old')]
  manager.state.cursor = 'A'
  handler = async (url) =>
    url.searchParams.has('cursor')
      ? pending.promise
      : ok(page([notice('new'), notice('old')], 'A'))
  const more = manager.loadMore()
  await manager.refreshList()
  pending.resolve(ok(page([notice('old'), notice('older')])))
  await more
  assert.deepEqual(
    manager.state.items.map((n) => n.event_id),
    ['new', 'old', 'older'],
  )
  manager.dispose()
})

test('ciclos de cabecera se detienen y permiten reintento controlado', async () => {
  const manager = new Manager(() => {})
  manager.state.loaded = true
  manager.state.items = [notice('old')]
  let broken = true
  let calls = 0
  handler = async (url) => {
    calls++
    if (!url.searchParams.has('cursor')) return ok(page([notice('new')], 'A'))
    return ok(
      broken
        ? page([notice('middle')], 'A')
        : page([notice('middle'), notice('old')]),
    )
  }
  await manager.refreshList()
  assert.ok(manager.state.listError)
  assert.equal(calls, 2)
  assert.ok(manager.state.items.some((n) => n.event_id === 'old'))
  broken = false
  await manager.retryList()
  assert.equal(manager.state.gapPending, false)
  assert.ok(manager.state.items.some((n) => n.event_id === 'middle'))
  manager.dispose()
})

test('apertura, cierre y reconexion conservan contador y reactivan listado solo abierto', async () => {
  const manager = new Manager(() => {})
  let count = 0
  let list = 0
  handler = async (url) => {
    if (url.searchParams.has('unread')) {
      count++
      return ok(page([notice('one')]))
    }
    list++
    return ok(page([notice('one')]))
  }
  await manager.refresh()
  manager.setOpen(true)
  await manager.refresh()
  assert.equal(manager.state.count, 1)
  manager.setOpen(false)
  await manager.refresh()
  assert.equal(manager.state.count, 1)
  assert.equal(count, 3)
  assert.equal(list, 1)
  manager.setOpen(true)
  await manager.refresh()
  assert.equal(count, 4)
  assert.equal(list, 2)
  manager.dispose()
})

test('dos desplazamientos de cabecera conservan ambos huecos hasta recuperarlos', async () => {
  const manager = new Manager(() => {})
  manager.state.loaded = true
  manager.state.items = [notice('old')]
  let round = 0
  handler = async (url) => {
    const cursor = url.searchParams.get('cursor')
    if (!cursor)
      return round === 0
        ? ok(page([notice('new-a')], 'A'))
        : ok(page([notice('new-b')], 'B'))
    if (cursor === 'A')
      return ok(page([notice('mid-a')], round === 0 ? 'A2' : null))
    if (cursor === 'A2') return ok(page([notice('old')]))
    if (cursor === 'B') return ok(page([notice('mid-b'), notice('new-a')]))
    throw new Error('unexpected')
  }
  await manager.refreshList()
  assert.equal(manager.state.gapPending, true)
  round = 1
  await manager.refreshList()
  assert.equal(manager.state.gapPending, true)
  await manager.refreshList()
  assert.equal(manager.state.gapPending, false)
  assert.deepEqual(
    manager.state.items.map((n) => n.event_id),
    ['new-b', 'mid-b', 'new-a', 'mid-a', 'old'],
  )
  manager.dispose()
})

test('detalle antiguo tardio no reemplaza datos actualizados de la cabecera', async () => {
  const manager = new Manager(() => {})
  manager.state.loaded = true
  manager.state.items = [notice('first'), notice('old')]
  const pending = deferred()
  let phase = 0
  handler = async (url) => {
    if (!url.pathname.endsWith('/notices')) return pending.promise
    return ok(
      phase === 0
        ? page([notice('first')])
        : page([{ ...notice('old'), revision: 2 }, notice('first')]),
    )
  }
  await manager.refreshList()
  phase = 1
  await manager.refreshList()
  pending.resolve(ok({ kind: 'authority', notice: notice('old') }))
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(
    manager.state.items.find((n) => n.event_id === 'old').revision,
    2,
  )
  manager.dispose()
})

test('reconciliacion de contador encolada no sobrevive a cambio de sesion', async () => {
  const http = await server.ssrLoadModule('/src/shared/api/httpClient.ts')
  http.setSessionToken('fake-a')
  const pending = deferred()
  const credentials = []
  let put = false
  handler = async (_url, options) => {
    credentials.push(options.headers.Authorization)
    if (options.method === 'PUT') {
      put = true
      return ok({ event_id: 'one', acknowledged_at: '2026-01-01T01:00:00Z' })
    }
    return pending.promise
  }
  const manager = new Manager(() => {})
  const count = manager.refreshCount()
  const ack = manager.acknowledge(notice('one'))
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(put, true)
  http.setSessionToken('fake-b')
  pending.resolve(ok(page([notice('one')])))
  await Promise.all([count, ack])
  assert.equal(credentials.length, 2)
  assert.ok(credentials.every((c) => c === 'Bearer fake-a'))
  manager.dispose()
  http.clearSessionToken()
})
