import { ApiError, getSessionRevision } from '@/shared/api/httpClient'
import { getCurrentAccount, updatePreferences } from '@/shared/api/session'
import type { Preferences } from '@/shared/api/types'

export const PREFERENCE_TIMEOUTS = { lock: 5000, get: 10000, put: 10000 }
const STORAGE_KEY = 'vecindapp.preferences.invalidate.v1'
type Message = { version: 1; type: 'invalidate'; accountId: string; id: string }

function validMessage(value: unknown): value is Message {
  if (!value || typeof value !== 'object') return false
  const v = value as Record<string, unknown>
  return (
    v.version === 1 &&
    v.type === 'invalidate' &&
    typeof v.accountId === 'string' &&
    typeof v.id === 'string' &&
    v.id.length > 0
  )
}

export class PreferencesCoordinator {
  private readonly accountId: string
  private readonly onChange: (preferences: Preferences) => void
  private readonly onUnavailable: () => void
  private active = true
  private readonly revision = getSessionRevision()
  private readonly abort = new AbortController()
  private channel: BroadcastChannel | null = null
  private storage = false
  private saving = false
  private dirty = false
  private reading = false
  private putPending = false
  private generation = 0
  private timer: ReturnType<typeof setTimeout> | undefined

  constructor(
    accountId: string,
    onChange: (preferences: Preferences) => void,
    onUnavailable: () => void,
  ) {
    this.accountId = accountId
    this.onChange = onChange
    this.onUnavailable = onUnavailable
    try {
      this.channel = new BroadcastChannel('vecindapp.preferences.v1')
      this.channel.onmessage = (event: MessageEvent<unknown>) =>
        this.receive(event.data)
    } catch {
      try {
        const key = `${STORAGE_KEY}.probe.${crypto.randomUUID()}`
        localStorage.setItem(key, '1')
        localStorage.removeItem(key)
        this.storage = true
        window.addEventListener('storage', this.onStorage)
      } catch {
        this.onUnavailable()
      }
    }
    document.addEventListener('visibilitychange', this.onVisibility)
    window.addEventListener('online', this.onOnline)
  }

  private current(): boolean {
    return this.active && this.revision === getSessionRevision()
  }
  private onStorage = (event: StorageEvent) => {
    if (event.key !== STORAGE_KEY || !event.newValue) return
    try {
      this.receive(JSON.parse(event.newValue) as unknown)
    } catch {
      /* Invalid message. */
    }
  }
  private onVisibility = () => {
    if (document.visibilityState === 'visible') this.invalidate()
  }
  private onOnline = () => this.invalidate()
  private receive(value: unknown): void {
    if (validMessage(value) && value.accountId === this.accountId)
      this.invalidate()
  }
  private broadcast(): void {
    if (!this.current()) return
    const message: Message = {
      version: 1,
      type: 'invalidate',
      accountId: this.accountId,
      id: crypto.randomUUID(),
    }
    try {
      if (this.channel) this.channel.postMessage(message)
      else if (this.storage) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(message))
        localStorage.removeItem(STORAGE_KEY)
      }
    } catch {
      this.onUnavailable()
    }
  }
  private invalidate(): void {
    if (!this.current()) return
    this.dirty = true
    if (this.saving || this.reading || this.timer) return
    this.timer = setTimeout(() => {
      this.timer = undefined
      void this.reconcile()
    }, 100)
  }
  private async timed<T>(
    ms: number,
    operation: (signal: AbortSignal) => Promise<T>,
  ): Promise<T> {
    const controller = new AbortController()
    const cancel = () => controller.abort()
    this.abort.signal.addEventListener('abort', cancel, { once: true })
    let timer: ReturnType<typeof setTimeout> | undefined
    let onAbort: (() => void) | undefined
    try {
      return await Promise.race([
        operation(controller.signal),
        new Promise<never>((_, reject) => {
          onAbort = () => reject(new DOMException('Cancelado', 'AbortError'))
          controller.signal.addEventListener('abort', onAbort, { once: true })
          timer = setTimeout(() => {
            controller.abort()
            reject(new Error('Tiempo agotado'))
          }, ms)
          if (controller.signal.aborted) onAbort()
        }),
      ])
    } finally {
      if (timer) clearTimeout(timer)
      if (onAbort) controller.signal.removeEventListener('abort', onAbort)
      this.abort.signal.removeEventListener('abort', cancel)
    }
  }
  private async read(): Promise<Preferences> {
    const result = await this.timed(PREFERENCE_TIMEOUTS.get, (signal) =>
      getCurrentAccount(signal),
    )
    if (!this.current() || result.account.id !== this.accountId)
      throw new Error('Sesión cambiada')
    return result.preferences
  }
  private async reconcile(): Promise<void> {
    if (!this.current() || this.saving || this.reading || !this.dirty) return
    this.reading = true
    this.dirty = false
    const generation = ++this.generation
    try {
      const value = await this.read()
      if (
        this.current() &&
        !this.saving &&
        !this.dirty &&
        generation === this.generation
      )
        this.onChange(value)
      else if (this.current()) this.dirty = true
    } catch {
      /* Retry on the next invalidation, visibility or connection event. */
    } finally {
      this.reading = false
      if (this.dirty) this.invalidate()
    }
  }
  async save(intent: Partial<Preferences>): Promise<void> {
    if (!this.current()) throw new Error('Sesión no disponible')
    if (!navigator.locks)
      throw new Error(
        'No se pudieron guardar las preferencias en este navegador.',
      )
    if (this.saving) throw new Error('Ya se está guardando un cambio.')
    this.saving = true
    ++this.generation
    const waiting = new AbortController()
    const cancel = () => waiting.abort()
    this.abort.signal.addEventListener('abort', cancel, { once: true })
    const timer = setTimeout(cancel, PREFERENCE_TIMEOUTS.lock)
    let rejectWait: (() => void) | undefined
    try {
      const request = navigator.locks.request(
        `vecindapp.preferences.v1.${encodeURIComponent(this.accountId)}`,
        { signal: waiting.signal },
        async () => {
          clearTimeout(timer)
          if (waiting.signal.aborted || !this.current())
            throw new DOMException('Solicitud cancelada', 'AbortError')
          const previous = await this.read()
          if (!this.current()) throw new Error('Sesión cambiada')
          let result: Preferences
          try {
            this.putPending = true
            result = await this.timed(PREFERENCE_TIMEOUTS.put, (signal) =>
              updatePreferences({ ...previous, ...intent }, signal),
            )
          } catch (error) {
            if (!(
              error instanceof ApiError &&
              error.status >= 400 &&
              error.status < 500 &&
              error.status !== 408
            )) {
              this.broadcast()
              this.dirty = true
              throw new Error(
                'No se pudo confirmar el cambio. Comprueba tus preferencias e inténtalo de nuevo si es necesario.',
                { cause: error },
              )
            }
            throw error
          } finally {
            this.putPending = false
          }
          if (!this.current()) return
          this.onChange(result)
          this.broadcast()
        },
      )
      await Promise.race([
        request,
        new Promise<never>((_, reject) => {
          rejectWait = () =>
            reject(new DOMException('Solicitud cancelada', 'AbortError'))
          waiting.signal.addEventListener('abort', rejectWait, { once: true })
          if (waiting.signal.aborted) rejectWait()
        }),
      ])
    } finally {
      clearTimeout(timer)
      if (rejectWait) waiting.signal.removeEventListener('abort', rejectWait)
      this.abort.signal.removeEventListener('abort', cancel)
      this.saving = false
      if (this.dirty) this.invalidate()
    }
  }
  dispose(): void {
    if (this.putPending) this.broadcast()
    this.active = false
    this.abort.abort()
    if (this.timer) clearTimeout(this.timer)
    this.channel?.close()
    window.removeEventListener('storage', this.onStorage)
    window.removeEventListener('online', this.onOnline)
    document.removeEventListener('visibilitychange', this.onVisibility)
  }
}
