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
let server, dashboard
before(async () => {
  server = await createServer({
    configFile: false,
    envDir: false,
    server: { middlewareMode: true, ws: false },
    optimizeDeps: { noDiscovery: true },
    appType: 'custom',
    resolve: { alias: { '@': resolve('src') } },
  })
  dashboard = await server.ssrLoadModule(
    '/src/features/centro-operativo/useTablero.ts',
  )
})
after(async () => server?.close())
const item = {
  id: '1',
  version: 1,
  review_status: 'pending',
  type: 'unknown',
  severity: 'high',
  occurred_at: '2026-01-01',
  business: { id: 'b', name: 'Business' },
  camera: { id: 'c', name: 'Camera', zone: 'Zone' },
}
const page = (count) => ({
  items: [item],
  next_cursor: null,
  summary: { pending_count: count, scope: 'same_filters' },
})
const detail = (point, overrides = {}) => ({
  event: { ...item, business: { ...item.business, point }, ...overrides },
  activity: [],
})
test('aggregate count is independent of page size and supports zero', () => {
  assert.equal(dashboard.validatePage(page(50)), true)
  assert.equal(dashboard.validatePage(page(0)), true)
})
test('missing and invalid summary are rejected', () => {
  assert.equal(
    dashboard.validatePage({ ...page(1), summary: undefined }),
    false,
  )
  for (const value of [-1, NaN, 1.5, '2'])
    assert.equal(dashboard.validatePage(page(value)), false)
})
test('coordinates are classified without confusing missing and invalid', () => {
  assert.equal(dashboard.classifyGeo(item, detail(null)).kind, 'missing')
  for (const point of [
    { latitude: NaN, longitude: 0 },
    { latitude: 91, longitude: 0 },
    { latitude: 0, longitude: 181 },
  ])
    assert.equal(dashboard.classifyGeo(item, detail(point)).kind, 'invalid')
  assert.equal(
    dashboard.classifyGeo(item, detail({ latitude: -12, longitude: -77 })).kind,
    'point',
  )
})
test('state and version changes and mismatched business do not produce a marker', () => {
  assert.equal(
    dashboard.classifyGeo(item, detail(null, { review_status: 'confirmed' }))
      .kind,
    'changed',
  )
  assert.equal(
    dashboard.classifyGeo(item, detail(null, { version: 2 })).kind,
    'changed',
  )
  assert.equal(
    dashboard.classifyGeo(item, detail(null, { business: { id: 'other' } }))
      .kind,
    'failed',
  )
})
test('malformed details are failures rather than missing locations', () => {
  const point = { latitude: 0, longitude: 0 }
  for (const overrides of [
    { id: 'other' },
    { type: null },
    { severity: 'unknown' },
    { business: { id: 'b', point: null } },
  ])
    assert.equal(
      dashboard.classifyGeo(item, detail(point, overrides)).kind,
      'failed',
    )
  assert.equal(dashboard.classifyGeo(item, detail(null)).kind, 'missing')
})
test('valid coordinate boundaries are retained while non-finite values are rejected', () => {
  for (const point of [
    { latitude: -90, longitude: -180 },
    { latitude: 90, longitude: 180 },
  ]) {
    const result = dashboard.classifyGeo(item, detail(point))
    assert.equal(result.kind, 'point')
    assert.equal(result.point.latitude, point.latitude)
    assert.equal(result.point.longitude, point.longitude)
  }
  assert.equal(
    dashboard.classifyGeo(item, detail({ latitude: 0, longitude: Infinity }))
      .kind,
    'invalid',
  )
})
test('refresh and geographic limits are bounded', () => {
  assert.equal(dashboard.REFRESH_INTERVAL_MS, 30000)
  assert.equal(dashboard.GEO_TTL_MS, 300000)
  assert.equal(dashboard.GEO_CONCURRENCY, 4)
})

function deferred() {
  let resolve, reject
  const promise = new Promise((yes, no) => {
    resolve = yes
    reject = no
  })
  return { promise, resolve, reject }
}
const flush = () => new Promise((resolve) => setImmediate(resolve))
function harness() {
  const lists = [],
    details = [],
    snapshots = []
  let now = 1,
    current = true
  const controller = dashboard.createTableroController({
    pool: dashboard.createGeoPool(),
    now: () => now,
    isCurrent: () => current,
    onExpired: () => {},
    publish: (state) => snapshots.push(state),
    list: (signal) => {
      const d = deferred()
      lists.push({ ...d, signal })
      return d.promise
    },
    detail: (id, signal) => {
      const d = deferred()
      details.push({ ...d, id, signal })
      return d.promise
    },
  })
  return {
    controller,
    lists,
    details,
    snapshots,
    setTime: (value) => {
      now = value
    },
    endSession: () => {
      current = false
    },
    latest: () => snapshots.at(-1),
  }
}
const listPage = (items, count = items.length) => ({
  items,
  next_cursor: null,
  summary: { pending_count: count, scope: 'same_filters' },
})
const makeItem = (id, version = 1) => ({ ...item, id, version })
const itemDetail = (event, point = { latitude: -12, longitude: -77 }) => ({
  event: { ...event, business: { ...event.business, point } },
  activity: [],
})

test('RT02: main requests advance independently and do not overlap', async () => {
  const h = harness(),
    one = makeItem('one')
  const first = h.controller.refresh(false)
  void h.controller.refresh(true)
  assert.equal(h.lists.length, 1)
  h.lists[0].resolve(listPage([one], 10))
  await first
  assert.equal(h.latest().page.summary.pending_count, 10)
  assert.equal(h.latest().geoLoading, true)
  const second = h.controller.refresh(false)
  assert.equal(h.lists.length, 2)
  h.lists[1].resolve(listPage([one], 20))
  await second
  assert.equal(h.latest().page.summary.pending_count, 20)
  assert.equal(h.details.length, 1)
  h.details[0].resolve(itemDetail(one))
  await flush()
  assert.equal(h.latest().geo.one.kind, 'point')
  h.controller.dispose()
})

test('RT02: global geographic limit persists across incompatible renewals until requests settle', async () => {
  const h = harness(),
    firstItems = Array.from({ length: 6 }, (_, i) => makeItem(String(i)))
  let request = h.controller.refresh(false)
  h.lists[0].resolve(listPage(firstItems))
  await request
  assert.equal(h.details.length, 4)
  const newer = firstItems.map((x) => makeItem(x.id, 2))
  request = h.controller.refresh(false)
  h.lists[1].resolve(listPage(newer))
  await request
  assert.equal(h.details.length, 4)
  assert.ok(h.details.every((x) => x.signal.aborted))
  h.details[0].resolve(itemDetail(firstItems[0]))
  await flush()
  assert.equal(h.details.length, 5)
  assert.equal(h.details[4].id, '0')
  assert.equal(h.latest().geo['0'], undefined)
  h.controller.dispose()
})

test('RT02: removed and changed incidents reject late results, while compatible work survives polling', async () => {
  const h = harness(),
    a = makeItem('a'),
    b = makeItem('b')
  let request = h.controller.refresh(false)
  h.lists[0].resolve(listPage([a, b]))
  await request
  for (let i = 0; i < 2; i++) {
    request = h.controller.refresh(false)
    h.lists[i + 1].resolve(listPage([a, b]))
    await request
  }
  assert.equal(h.details.length, 2)
  const b2 = makeItem('b', 2)
  request = h.controller.refresh(false)
  h.lists[3].resolve(listPage([b2]))
  await request
  h.details[0].resolve(itemDetail(a))
  h.details[1].resolve(itemDetail(b))
  await flush()
  assert.equal(h.latest().geo.a, undefined)
  assert.equal(h.latest().geo.b, undefined)
  assert.equal(h.details.length, 3)
  h.details[2].resolve(itemDetail(b2))
  await flush()
  assert.equal(h.latest().geo.b.kind, 'point')
  h.controller.dispose()
})

test('RT02: manual refresh schedules a follow-up after compatible in-flight detail', async () => {
  const h = harness(),
    a = makeItem('a')
  let request = h.controller.refresh(false)
  h.lists[0].resolve(listPage([a]))
  await request
  request = h.controller.refresh(true)
  h.lists[1].resolve(listPage([a]))
  await request
  assert.equal(h.details.length, 1)
  h.details[0].resolve(itemDetail(a))
  await flush()
  assert.equal(h.details.length, 2)
  h.details[1].resolve(itemDetail(a))
  await flush()
  assert.equal(h.latest().geoLoading, false)
  h.controller.dispose()
})

test('RT02: cache expires after five minutes and a failed detail does not block main requests', async () => {
  const h = harness(),
    a = makeItem('a')
  let request = h.controller.refresh(false)
  h.lists[0].resolve(listPage([a]))
  await request
  h.details[0].resolve(itemDetail(a))
  await flush()
  h.setTime(300000)
  request = h.controller.refresh(false)
  h.lists[1].resolve(listPage([a]))
  await request
  assert.equal(h.details.length, 1)
  h.setTime(300001)
  request = h.controller.refresh(false)
  h.lists[2].resolve(listPage([a]))
  await request
  assert.equal(h.details.length, 2)
  h.details[1].reject(new Error('network'))
  await flush()
  assert.equal(h.latest().geo.a.kind, 'failed')
  request = h.controller.refresh(false)
  h.lists[3].resolve(listPage([a], 12))
  await request
  assert.equal(h.latest().page.summary.pending_count, 12)
  h.controller.dispose()
})

test('RT02: dispose cancels active work, prevents queued work and late publication', async () => {
  const h = harness(),
    items = Array.from({ length: 7 }, (_, i) => makeItem(String(i)))
  const request = h.controller.refresh(false)
  h.lists[0].resolve(listPage(items))
  await request
  const before = h.snapshots.length
  h.controller.dispose()
  assert.ok(h.details.every((x) => x.signal.aborted))
  h.details[0].resolve(itemDetail(items[0]))
  await flush()
  assert.equal(h.details.length, 4)
  assert.equal(h.snapshots.length, before)
})

test('RT02: session replacement rejects old main and geographic completions', async () => {
  const h = harness(),
    a = makeItem('a')
  let request = h.controller.refresh(false)
  h.lists[0].resolve(listPage([a]))
  await request
  request = h.controller.refresh(false)
  const before = h.snapshots.length
  h.endSession()
  h.details[0].resolve(itemDetail(a))
  h.lists[1].resolve(listPage([], 0))
  await request
  await flush()
  assert.equal(h.snapshots.length, before)
  h.controller.dispose()
})

test('RT02: shared pool retains slots across disposal until aborted operations settle', async () => {
  const pool = dashboard.createGeoPool(),
    started = [],
    pending = []
  for (let i = 0; i < 5; i++) {
    const controller = new AbortController(),
      operation = deferred()
    pending.push({ controller, operation })
    pool.schedule(controller.signal, async () => {
      started.push(i)
      await operation.promise
    })
  }
  assert.deepEqual(started, [0, 1, 2, 3])
  pending[0].controller.abort()
  assert.deepEqual(started, [0, 1, 2, 3])
  pending[0].operation.resolve()
  await flush()
  assert.deepEqual(started, [0, 1, 2, 3, 4])
  for (const job of pending) job.operation.resolve()
  await flush()
})

test('RT02: failed main refresh retains previous aggregate and successful timestamp', async () => {
  const h = harness(),
    a = makeItem('a')
  let request = h.controller.refresh(false)
  h.lists[0].resolve(listPage([a], 8))
  await request
  const updated = h.latest().updatedAt
  h.setTime(500)
  request = h.controller.refresh(false)
  h.lists[1].reject(new Error('network'))
  await request
  assert.equal(h.latest().page.summary.pending_count, 8)
  assert.equal(h.latest().updatedAt, updated)
  assert.ok(h.latest().error)
  h.controller.dispose()
})
