import {
  acknowledgeNotice,
  getAuthorityNotice,
  listAuthorityNotices,
} from './api'
import type { Notice } from './types'
import {
  describeApiError,
  getSessionRevision,
  subscribeSession,
} from '@/shared/api/httpClient'

export type NoticesState = {
  items: Notice[]
  cursor: string | null
  loaded: boolean
  loading: boolean
  loadingMore: boolean
  listError: string | null
  moreError: string | null
  count: number | null
  countStale: boolean
  countError: string | null
  countLoading: boolean
  acknowledgmentError: string | null
  listStale: boolean
  gapPending: boolean
  paginationBroken: boolean
}
const initial = (): NoticesState => ({
  items: [],
  cursor: null,
  loaded: false,
  loading: false,
  loadingMore: false,
  listError: null,
  moreError: null,
  count: null,
  countStale: false,
  countError: null,
  countLoading: false,
  acknowledgmentError: null,
  listStale: false,
  gapPending: false,
  paginationBroken: false,
})
type Gap = {
  start: string
  paused: boolean
  cursor: string
  seen: Set<string>
  items: Notice[]
  anchors: Set<string>
}

// Los limites incluyen solicitudes totales, no solo solicitudes simultaneas.
// Por actualizacion: una primera pagina, una pagina para cerrar huecos y un detalle antiguo.
export class NoticesManager {
  state = initial()
  private active = true
  private revision = getSessionRevision()
  private unsubscribe: () => void
  private controllers = new Set<AbortController>()
  private listControllers = new Set<AbortController>()
  private visible = false
  private countTask: Promise<void> | null = null
  private countAgain = false
  private countGeneration = 0
  private listTask: Promise<void> | null = null
  private listController: AbortController | null = null
  private moreController: AbortController | null = null
  private detailController: AbortController | null = null
  private detailPending = false
  private detailIndex = 0
  private paginationSeen = new Set<string>()
  private headCursor: string | null = null
  private gaps: Gap[] = []
  private acknowledgments = new Set<string>()
  private confirmed = new Map<string, string>()
  private publish: (state: NoticesState) => void
  constructor(publish: (state: NoticesState) => void) {
    this.publish = publish
    this.unsubscribe = subscribeSession(() => {
      if (!this.current()) this.dispose()
    })
  }
  private current(c?: AbortController) {
    return (
      this.active &&
      this.revision === getSessionRevision() &&
      !c?.signal.aborted
    )
  }
  private check(c: AbortController) {
    if (!this.current(c)) throw new DOMException('Cancelado', 'AbortError')
  }
  private set(patch: Partial<NoticesState>) {
    if (this.current()) {
      this.state = { ...this.state, ...patch }
      this.publish(this.state)
    }
  }
  private controller(list = false) {
    const c = new AbortController()
    this.controllers.add(c)
    if (list) this.listControllers.add(c)
    return c
  }
  private release(c: AbortController) {
    this.controllers.delete(c)
    this.listControllers.delete(c)
  }
  dispose() {
    if (!this.active) return
    this.active = false
    this.unsubscribe()
    for (const c of this.controllers) c.abort()
  }
  setOpen(open: boolean) {
    if (!this.current()) return
    this.visible = open
    if (!open) {
      for (const c of this.listControllers) c.abort()
      this.listTask = null
      this.listController = null
      this.moreController = null
      this.detailController = null
      this.detailPending = false
      this.set({
        loading: false,
        loadingMore: false,
        listStale: this.state.loaded,
      })
    }
  }
  private errorMessage(error: unknown): string {
    return error instanceof Error &&
      error.message.startsWith('El servidor devolvió un cursor repetido')
      ? error.message
      : describeApiError(error)
  }
  private preserve(item: Notice): Notice {
    const read = this.confirmed.get(item.event_id)
    return read && !item.acknowledged_at
      ? { ...item, acknowledged_at: read }
      : item
  }
  private merge(...groups: Notice[][]) {
    const seen = new Set<string>()
    return groups
      .flat()
      .filter((n) => {
        if (seen.has(n.event_id)) return false
        seen.add(n.event_id)
        return true
      })
      .map((n) => this.preserve(n))
  }
  private async requestCount(c: AbortController, generation: number) {
    const ids = new Set<string>()
    const seen = new Set<string>()
    let cursor: string | undefined
    do {
      this.check(c)
      const page = await listAuthorityNotices({
        unread: true,
        limit: 10,
        cursor,
        signal: c.signal,
      })
      this.check(c)
      for (const item of page.items) ids.add(item.event_id)
      if (ids.size >= 10 || page.next_cursor === null) {
        if (generation === this.countGeneration)
          this.set({
            count: Math.min(ids.size, 10),
            countStale: false,
            countError: null,
          })
        return
      }
      if (seen.has(page.next_cursor))
        throw new Error('El servidor devolvió un cursor repetido.')
      seen.add(page.next_cursor)
      cursor = page.next_cursor
    } while (this.current(c))
  }
  refreshCount(force = false): Promise<void> {
    if (!this.current()) return Promise.resolve()
    if (this.countTask) {
      if (force) this.countAgain = true
      return this.countTask
    }
    const c = this.controller()
    this.set({ countLoading: true })
    const task = (async () => {
      do {
        this.countAgain = false
        const generation = this.countGeneration
        try {
          await this.requestCount(c, generation)
        } catch (error) {
          if (this.current(c) && generation === this.countGeneration)
            this.set({ countStale: true, countError: this.errorMessage(error) })
        }
        if (!this.current(c)) return
      } while (this.countAgain)
    })().finally(() => {
      this.release(c)
      if (this.countTask === task) {
        this.countTask = null
        this.set({ countLoading: false })
      }
    })
    this.countTask = task
    return task
  }
  private reconcileOne(head: Notice[], previous: Notice[]) {
    if (!this.current() || this.detailPending) return
    const headIds = new Set(head.map((n) => n.event_id))
    const targets = previous.filter((n) => !headIds.has(n.event_id))
    if (!targets.length) {
      this.detailIndex = 0
      if (this.gaps.length === 0) this.set({ listStale: false })
      return
    }
    const item = targets[this.detailIndex % targets.length]
    if (!item) return
    this.detailIndex = (this.detailIndex + 1) % targets.length
    const c = this.controller(true)
    this.detailController = c
    this.detailPending = true
    void (async () => {
      try {
        this.check(c)
        const fresh = await getAuthorityNotice(item.event_id, c.signal)
        this.check(c)
        if (fresh.event_id !== item.event_id)
          throw new Error('Detalle de aviso no válido.')
        this.set({
          items: this.state.items.map((n) =>
            n === item ? this.preserve(fresh) : n,
          ),
          listStale: true,
        })
      } catch (error) {
        if (this.current(c))
          this.set({ listStale: true, listError: this.errorMessage(error) })
      } finally {
        this.release(c)
        if (this.detailController === c) {
          this.detailController = null
          this.detailPending = false
        }
      }
    })()
  }
  private async updateList(c: AbortController) {
    const old = this.state.items
    const wasLoaded = this.state.loaded
    const oldIds = new Set(old.map((n) => n.event_id))
    this.set({ loading: true, listError: null })
    this.check(c)
    const page = await listAuthorityNotices({ signal: c.signal })
    this.check(c)
    let refreshedHead = page.items
    this.headCursor = page.next_cursor
    if (!wasLoaded || old.length === 0) {
      this.paginationSeen.clear()
      this.gaps = []
      this.set({
        items: this.merge(page.items),
        cursor: page.next_cursor,
        loaded: true,
        gapPending: false,
        paginationBroken: false,
        moreError: null,
      })
    } else {
      if (!page.items.some((n) => oldIds.has(n.event_id)) && page.next_cursor) {
        this.gaps.unshift({
          start: page.next_cursor,
          paused: false,
          cursor: page.next_cursor,
          seen: new Set(),
          items: [],
          anchors: oldIds,
        })
      }
      // Las filas de cabecera se publican antes de cualquier otra consulta.
      this.set({
        items: this.merge(page.items, this.state.items),
        loaded: true,
        listStale: true,
        gapPending: this.gaps.length > 0,
      })
      const gap = this.gaps[0]
      if (gap) {
        if (gap.paused) {
          this.set({
            listError:
              'La recuperación de avisos se detuvo por un cursor repetido. Reintenta la actualización.',
          })
          return
        }
        if (gap.seen.has(gap.cursor)) {
          gap.seen.clear()
          gap.cursor = gap.start
          gap.paused = true
          throw new Error(
            'El servidor devolvió un cursor repetido al actualizar avisos.',
          )
        }
        const cursor = gap.cursor
        this.check(c)
        const next = await listAuthorityNotices({ cursor, signal: c.signal })
        this.check(c)
        gap.seen.add(cursor)
        if (next.next_cursor && gap.seen.has(next.next_cursor)) {
          gap.seen.clear()
          gap.cursor = gap.start
          gap.paused = true
          throw new Error(
            'El servidor devolvió un cursor repetido al actualizar avisos.',
          )
        }
        gap.items = this.merge(gap.items, next.items)
        refreshedHead = this.merge(page.items, gap.items)
        const complete =
          next.items.some((n) => gap.anchors.has(n.event_id)) ||
          next.next_cursor === null
        if (complete) this.gaps.shift()
        else if (next.next_cursor) gap.cursor = next.next_cursor
        const current = this.state.items
        const present = new Set(current.map((n) => n.event_id))
        const additions = gap.items.filter((n) => !present.has(n.event_id))
        const position = current.findIndex((n) => gap.anchors.has(n.event_id))
        const index = position < 0 ? current.length : position
        this.set({
          items: this.merge(
            current.slice(0, index),
            additions,
            current.slice(index),
          ),
          gapPending: this.gaps.length > 0,
        })
      }
    }
    this.check(c)
    this.reconcileOne(refreshedHead, old)
  }
  refreshList(): Promise<void> {
    if (!this.current()) return Promise.resolve()
    if (this.listTask) return this.listTask
    const c = this.controller(true)
    this.listController = c
    const task = this.updateList(c)
      .catch((error) => {
        if (this.current(c))
          this.set({ listError: this.errorMessage(error), listStale: true })
      })
      .finally(() => {
        this.release(c)
        if (this.listController === c) {
          this.listController = null
          this.listTask = null
          this.set({ loading: false })
        }
      })
    this.listTask = task
    return task
  }
  refresh(includeList = this.visible): Promise<void> {
    if (!this.current()) return Promise.resolve()
    return Promise.all([
      this.refreshCount(),
      ...(includeList ? [this.refreshList()] : []),
    ]).then(() => undefined)
  }
  retryList(): Promise<void> {
    if (!this.current()) return Promise.resolve()
    const gap = this.gaps[0]
    if (gap) gap.paused = false
    return this.refreshList()
  }
  resetPagination() {
    if (!this.current()) return
    this.paginationSeen.clear()
    this.set({
      cursor: this.headCursor,
      moreError: null,
      paginationBroken: false,
    })
  }
  async loadMore() {
    if (
      !this.current() ||
      this.moreController ||
      !this.state.cursor ||
      this.state.gapPending ||
      this.state.paginationBroken
    )
      return
    const cursor = this.state.cursor
    const c = this.controller(true)
    this.moreController = c
    this.set({ loadingMore: true, moreError: null })
    try {
      if (this.paginationSeen.has(cursor))
        throw new Error('El servidor devolvió un cursor repetido.')
      this.check(c)
      const page = await listAuthorityNotices({ cursor, signal: c.signal })
      this.check(c)
      this.paginationSeen.add(cursor)
      if (page.next_cursor && this.paginationSeen.has(page.next_cursor)) {
        this.set({
          items: this.merge(this.state.items, page.items),
          paginationBroken: true,
          moreError:
            'La paginación devolvió un cursor repetido. Reinicia el recorrido.',
        })
        return
      }
      this.set({
        items: this.merge(this.state.items, page.items),
        cursor: page.next_cursor,
      })
    } catch (error) {
      if (this.current(c)) this.set({ moreError: describeApiError(error) })
    } finally {
      this.release(c)
      if (this.moreController === c) {
        this.moreController = null
        this.set({ loadingMore: false })
      }
    }
  }
  async acknowledge(item: Notice, online = true) {
    if (
      !this.current() ||
      item.acknowledged_at ||
      this.confirmed.has(item.event_id) ||
      this.acknowledgments.has(item.event_id)
    )
      return
    if (!online) {
      this.set({
        acknowledgmentError:
          'No hay conexión. Vuelve a seleccionar el aviso cuando recuperes la conexión para registrar la lectura.',
      })
      return
    }
    this.acknowledgments.add(item.event_id)
    const c = this.controller()
    this.set({ acknowledgmentError: null })
    try {
      this.check(c)
      const result = await acknowledgeNotice(item.event_id, c.signal)
      this.check(c)
      this.confirmed.set(item.event_id, result.acknowledged_at)
      this.countGeneration++
      this.set({
        items: this.state.items.map((n) =>
          n.event_id === item.event_id
            ? { ...n, acknowledged_at: result.acknowledged_at }
            : n,
        ),
        countStale: true,
      })
      await this.refreshCount(true)
    } catch (error) {
      if (this.current(c))
        this.set({
          acknowledgmentError: `No se pudo registrar la lectura. Vuelve a seleccionar el aviso para reintentar. ${describeApiError(error)}`,
        })
    } finally {
      this.release(c)
      this.acknowledgments.delete(item.event_id)
    }
  }
}
