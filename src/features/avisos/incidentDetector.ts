import { ApiError, getSessionRevision } from '@/shared/api/httpClient'
import { listAuthorityNotices } from './api'
import { publishIncidentBatch } from './incidentBatches'
import {
  IncidentCoordinator,
  MAX_CANDIDATES,
  MAX_CLAIMED,
  MAX_CURSORS,
  type DetectionState,
  type Scan,
} from './incidentCoordination'
import type { NoticePage } from './types'

const PAGE_BUDGET = 3
const REQUEST_TIMEOUT_MS = 15_000
const ANOMALY_LIMIT = 2
export type DetectorStatus =
  'starting' | 'available' | 'unavailable' | 'recovering'

export class IncidentDetector {
  private active = true
  private busy = false
  private coordinator: IncidentCoordinator | null = null
  private controller: AbortController | null = null
  private readonly revision = getSessionRevision()
  private readonly accountId: string
  private readonly status: (value: DetectorStatus) => void
  constructor(
    accountId: string,
    status: (value: DetectorStatus) => void = () => {},
  ) {
    this.accountId = accountId
    this.status = status
  }

  private current(): boolean {
    return this.active && getSessionRevision() === this.revision
  }

  private async page(cursor: string | null): Promise<NoticePage> {
    const controller = new AbortController()
    this.controller = controller
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      return await Promise.race([
        listAuthorityNotices({
          ...(cursor ? { cursor } : {}),
          signal: controller.signal,
        }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            controller.abort()
            reject(new Error('Tiempo de espera agotado'))
          }, REQUEST_TIMEOUT_MS)
        }),
      ])
    } finally {
      if (timer !== undefined) clearTimeout(timer)
      if (this.controller === controller) this.controller = null
    }
  }

  async refresh(): Promise<void> {
    if (!this.current() || this.busy) return
    this.busy = true
    try {
      if (!this.coordinator) {
        const coordinator = new IncidentCoordinator(this.accountId)
        if (!(await coordinator.join()) || !this.current()) {
          coordinator.dispose()
          if (this.current()) this.status('unavailable')
          return
        }
        this.coordinator = coordinator
      }
      const coordinator = this.coordinator
      const snapshot = await coordinator.update((state) => ({ result: state }))
      if (!snapshot || !this.current()) {
        if (this.current()) this.status('unavailable')
        return
      }
      this.status(
        snapshot.coverage === 'recovering' ? 'recovering' : 'available',
      )
      if (!snapshot.initialized) {
        const page = await this.page(null)
        if (!this.current()) return
        if (!page.items.length && page.next_cursor) return
        await coordinator.update((state) => ({
          ...(state.epoch === snapshot.epoch &&
          state.version === snapshot.version &&
          this.current()
            ? {
                state: {
                  ...state,
                  initialized: true,
                  anchor: page.items[0]?.event_id ?? null,
                  coverage: 'ok' as const,
                  anomalies: 0,
                },
              }
            : {}),
          result: true,
        }))
        if (!coordinator.available && this.current()) this.status('unavailable')
        return
      }

      const scan: Scan = snapshot.scan ?? {
        head: null,
        cursor: null,
        candidates: [],
        cursors: [],
      }
      let complete = false
      let anomaly = false
      let capacity = false
      let forbidden = false
      let progressed = false
      for (let index = 0; index < PAGE_BUDGET; index++) {
        let page: NoticePage
        try {
          page = await this.page(scan.cursor)
        } catch (error) {
          if (error instanceof ApiError && error.status === 403)
            forbidden = true
          if (
            error instanceof ApiError &&
            (error.status === 400 || error.status === 422) &&
            scan.cursor
          )
            anomaly = true
          break
        }
        if (!this.current()) return
        progressed = true
        const ids = page.items.map((item) => item.event_id)
        if (scan.head === null && ids.length) scan.head = ids[0] ?? null
        const anchorIndex =
          snapshot.anchor === null ? -1 : ids.indexOf(snapshot.anchor)
        const candidates = anchorIndex < 0 ? ids : ids.slice(0, anchorIndex)
        scan.candidates = [...new Set([...scan.candidates, ...candidates])]
        if (scan.candidates.length > MAX_CANDIDATES) {
          capacity = true
          break
        }
        if (
          anchorIndex >= 0 ||
          (snapshot.anchor === null && page.next_cursor === null)
        ) {
          complete = true
          break
        }
        if (page.next_cursor === null) {
          anomaly = true
          break
        }
        if (scan.cursors.includes(page.next_cursor)) {
          anomaly = true
          break
        }
        scan.cursors.push(page.next_cursor)
        if (scan.cursors.length > MAX_CURSORS) {
          capacity = true
          break
        }
        scan.cursor = page.next_cursor
      }
      if (!this.current()) return
      const result = await coordinator.update((state) => {
        if (
          !this.current() ||
          state.epoch !== snapshot.epoch ||
          state.version !== snapshot.version
        )
          return { result: null }
        if (forbidden) return { state: { ...state, scan: null }, result: null }
        if (capacity || anomaly) {
          const failures = capacity ? ANOMALY_LIMIT : state.anomalies + 1
          const recovery = failures >= ANOMALY_LIMIT
          return {
            state: {
              ...state,
              scan: null,
              anomalies: recovery ? 0 : failures,
              ...(recovery
                ? {
                    initialized: false,
                    anchor: null,
                    coverage: 'recovering' as const,
                  }
                : {}),
            },
            result: null,
          }
        }
        if (!complete)
          return {
            state: {
              ...state,
              scan,
              anomalies: progressed ? 0 : state.anomalies,
            },
            result: null,
          }
        const eventIds = scan.candidates.filter(
          (id) => !state.claimed.includes(id),
        )
        if (state.claimed.length + eventIds.length > MAX_CLAIMED) {
          return {
            state: {
              ...state,
              initialized: false,
              anchor: null,
              scan: null,
              claimed: [],
              coverage: 'recovering' as const,
            },
            result: null,
          }
        }
        const claimId = eventIds.length ? crypto.randomUUID() : ''
        const next: DetectionState = {
          ...state,
          anchor: scan.head ?? state.anchor,
          scan: null,
          anomalies: 0,
          claimed: [...state.claimed, ...eventIds],
        }
        return {
          state: next,
          result: eventIds.length
            ? {
                accountId: this.accountId,
                sessionRevision: this.revision,
                epochId: state.epoch,
                claimId,
                eventIds,
                count: eventIds.length,
              }
            : null,
        }
      })
      if (!coordinator.available && this.current()) this.status('unavailable')
      if (result && this.current())
        publishIncidentBatch(result, () => this.current())
    } catch {
      // La siguiente actualización conserva la referencia válida.
    } finally {
      this.busy = false
    }
  }

  dispose(): void {
    this.active = false
    this.controller?.abort()
    this.coordinator?.dispose()
    this.coordinator = null
  }
}
