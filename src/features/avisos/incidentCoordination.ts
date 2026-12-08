// Datos operativos mínimos: nunca se guardan credenciales ni cuerpos de avisos.
export const MAX_CANDIDATES = 500
export const MAX_CURSORS = 128
export const MAX_CLAIMED = 1000
export const MAX_STATE_BYTES = 128_000

export type Scan = {
  head: string | null
  cursor: string | null
  candidates: string[]
  cursors: string[]
}
export type DetectionState = {
  schema: 1
  epoch: string
  version: number
  initialized: boolean
  anchor: string | null
  scan: Scan | null
  claimed: string[]
  anomalies: number
  coverage: 'ok' | 'recovering'
}

const validString = (v: unknown): v is string =>
  typeof v === 'string' && v.length > 0 && v.length <= 2048
const strings = (v: unknown, max: number): v is string[] =>
  Array.isArray(v) &&
  v.length <= max &&
  v.every(validString) &&
  new Set(v).size === v.length
const object = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
export function validState(v: unknown): v is DetectionState {
  if (
    !object(v) ||
    v.schema !== 1 ||
    !validString(v.epoch) ||
    !Number.isSafeInteger(v.version) ||
    Number(v.version) < 0 ||
    typeof v.initialized !== 'boolean' ||
    !(v.anchor === null || validString(v.anchor)) ||
    !strings(v.claimed, MAX_CLAIMED) ||
    !Number.isInteger(v.anomalies) ||
    Number(v.anomalies) < 0 ||
    Number(v.anomalies) > 2 ||
    !(v.coverage === 'ok' || v.coverage === 'recovering')
  )
    return false
  if (!v.initialized && (v.anchor !== null || v.scan !== null)) return false
  if (v.scan === null) return true
  return (
    object(v.scan) &&
    (v.scan.head === null || validString(v.scan.head)) &&
    (v.scan.cursor === null || validString(v.scan.cursor)) &&
    strings(v.scan.candidates, MAX_CANDIDATES) &&
    strings(v.scan.cursors, MAX_CURSORS)
  )
}

export function freshState(): DetectionState {
  return {
    schema: 1,
    epoch: crypto.randomUUID(),
    version: 0,
    initialized: false,
    anchor: null,
    scan: null,
    claimed: [],
    anomalies: 0,
    coverage: 'ok',
  }
}

export class IncidentCoordinator {
  private active = true
  private joined = false
  available = true
  private releasePresence: (() => void) | null = null
  private pending = new AbortController()
  private readonly key: string
  private readonly lock: string
  constructor(accountId: string) {
    this.key = `vecindapp.incidents.v1.${encodeURIComponent(accountId)}`
    this.lock = this.key
  }

  async join(): Promise<boolean> {
    if (!this.active || !navigator.locks) return false
    try {
      return await navigator.locks.request(
        `${this.lock}.init`,
        { ifAvailable: true },
        async (init) => {
          if (!init || !this.active) return false
          const first = await navigator.locks.request(
            `${this.lock}.presence`,
            { ifAvailable: true },
            (presence) => Boolean(presence),
          )
          if (!this.active) return false
          let entered: (ok: boolean) => void = () => {}
          const ready = new Promise<boolean>((resolve) => {
            entered = resolve
          })
          const holding = navigator.locks.request(
            `${this.lock}.presence`,
            { mode: 'shared', signal: this.pending.signal },
            async () => {
              if (!this.active) {
                entered(false)
                return
              }
              await new Promise<void>((resolve) => {
                this.releasePresence = resolve
                entered(true)
              })
            },
          )
          void holding.catch(() => entered(false))
          if (!(await ready) || !this.active) return false
          if (first) this.write(freshState())
          else if (!this.read()) {
            this.release()
            return false
          }
          this.joined = true
          return true
        },
      )
    } catch {
      this.release()
      return false
    }
  }

  private read(): DetectionState | null {
    const raw = window.localStorage.getItem(this.key)
    if (!raw || raw.length > MAX_STATE_BYTES) return null
    try {
      const value: unknown = JSON.parse(raw)
      return validState(value) ? value : null
    } catch {
      return null
    }
  }
  private write(state: DetectionState): void {
    const raw = JSON.stringify(state)
    if (!validState(state) || raw.length > MAX_STATE_BYTES)
      throw new Error('Estado de detección fuera de límites')
    window.localStorage.setItem(this.key, raw)
  }
  async update<T>(
    fn: (state: DetectionState) => { state?: DetectionState; result: T },
  ): Promise<T | null> {
    if (!this.active || !this.joined) return null
    try {
      return await navigator.locks.request(
        `${this.lock}.state`,
        { ifAvailable: true },
        (lock) => {
          if (!lock || !this.active) return null
          const state = this.read()
          if (!state) {
            this.write({ ...freshState(), coverage: 'recovering' })
            return null
          }
          const next = fn(state)
          if (!this.active) return null
          if (next.state) {
            const updated = { ...next.state, version: state.version + 1 }
            if (JSON.stringify(updated).length > MAX_STATE_BYTES) {
              this.write({
                ...state,
                version: state.version + 1,
                initialized: false,
                anchor: null,
                scan: null,
                coverage: 'recovering',
              })
              return null
            }
            this.write(updated)
          }
          this.available = true
          return next.result
        },
      )
    } catch {
      this.available = false
      return null
    }
  }
  release(): void {
    this.joined = false
    this.pending.abort()
    this.releasePresence?.()
    this.releasePresence = null
  }
  dispose(): void {
    this.active = false
    this.release()
  }
}
