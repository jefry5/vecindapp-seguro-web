import { getSessionRevision, hasSessionToken } from '@/shared/api/httpClient'
import {
  subscribeIncidentBatches,
  type NewIncidentBatch,
} from '@/features/avisos/incidentBatches'
import type { IncidentPresence } from './incidentPresence'

export function notificationPermission():
  NotificationPermission | 'unsupported' {
  return typeof Notification === 'undefined' || !window.isSecureContext
    ? 'unsupported'
    : Notification.permission
}

type Entry = {
  notification: Notification
  timer: ReturnType<typeof setTimeout>
  created: number
}

export class IncidentNotifications {
  private readonly account: string
  private readonly revision: number
  private readonly presence: IncidentPresence
  private readonly tag: string
  private readonly open: () => void
  private active = true
  private busy = false
  private generation = 0
  private operational: Entry | null = null
  private testEntry: Entry | null = null
  private readonly unsubscribe: () => void

  constructor(
    account: string,
    revision: number,
    presence: IncidentPresence,
    tag: string,
    open: () => void,
  ) {
    this.account = account
    this.revision = revision
    this.presence = presence
    this.tag = tag
    this.open = open
    this.unsubscribe = subscribeIncidentBatches((batch) => this.receive(batch))
    document.addEventListener('visibilitychange', this.reconcile)
    window.addEventListener('focus', this.reconcile)
    window.addEventListener('pageshow', this.reconcile)
  }
  private current(batch?: NewIncidentBatch): boolean {
    return (
      this.active &&
      hasSessionToken() &&
      getSessionRevision() === this.revision &&
      (!batch ||
        (batch.accountId === this.account &&
          batch.sessionRevision === this.revision))
    )
  }
  private close(entry: Entry | null): void {
    if (!entry) return
    clearTimeout(entry.timer)
    entry.notification.onclick = null
    entry.notification.onclose = null
    entry.notification.onerror = null
    try {
      entry.notification.close()
    } catch {
      /* Best effort. */
    }
  }
  private reconcile = () => {
    if (notificationPermission() !== 'granted' || !this.current()) {
      this.generation++
      this.close(this.operational)
      this.operational = null
      this.close(this.testEntry)
      this.testEntry = null
    } else {
      if (this.operational && Date.now() - this.operational.created >= 30000) {
        this.close(this.operational)
        this.operational = null
      }
      if (this.testEntry && Date.now() - this.testEntry.created >= 30000) {
        this.close(this.testEntry)
        this.testEntry = null
      }
    }
  }
  private receive(batch: NewIncidentBatch): void {
    const mono = performance.now()
    const wall = Date.now()
    if (
      this.busy ||
      !this.current(batch) ||
      notificationPermission() !== 'granted' ||
      document.visibilityState !== 'hidden'
    )
      return
    this.busy = true
    this.close(this.testEntry)
    this.testEntry = null
    const generation = this.generation
    const remaining = () => {
      const a = performance.now() - mono
      const b = Date.now() - wall
      if (
        !Number.isFinite(a) ||
        !Number.isFinite(b) ||
        a < 0 ||
        b < 0 ||
        Math.abs(a - b) > 1000
      )
        return 0
      return 3000 - Math.max(a, b)
    }
    const valid = () =>
      generation === this.generation &&
      this.current(batch) &&
      notificationPermission() === 'granted' &&
      document.visibilityState === 'hidden' &&
      remaining() > 0
    void this.presence
      .check(this.account, remaining, valid, () => {
        if (!valid()) return
        this.create(false)
      })
      .catch(() => undefined)
      .finally(() => {
        this.busy = false
      })
  }
  private create(test: boolean): boolean {
    if (!this.current() || notificationPermission() !== 'granted') return false
    try {
      const notification = new Notification('VecindApp Seguro', {
        body: test
          ? 'Prueba de notificación. Esta es una notificación de prueba de VecindApp Seguro.'
          : 'Nueva incidencia detectada. Revisa el sistema para obtener más información.',
        silent: true,
        tag: `vecindapp.${test ? 'test' : 'incident'}.${this.tag}`,
      })
      const previous = test ? this.testEntry : this.operational
      this.close(previous)
      const entry: Entry = {
        notification,
        created: Date.now(),
        timer: setTimeout(() => {
          if (test ? this.testEntry === entry : this.operational === entry) {
            this.close(entry)
            if (test) this.testEntry = null
            else this.operational = null
          }
        }, 30000),
      }
      if (test) this.testEntry = entry
      else this.operational = entry
      notification.onclose = () => {
        clearTimeout(entry.timer)
        if (test && this.testEntry === entry) this.testEntry = null
        if (!test && this.operational === entry) this.operational = null
      }
      notification.onerror = notification.onclose
      notification.onclick = () => {
        const age = Date.now() - entry.created
        if (
          !test &&
          this.operational === entry &&
          this.current() &&
          notificationPermission() === 'granted' &&
          Number.isFinite(age) &&
          age >= 0 &&
          age < 30000
        ) {
          try {
            window.focus()
            this.open()
          } catch {
            /* No navigation on failure. */
          }
        }
        this.close(entry)
        if (test && this.testEntry === entry) this.testEntry = null
        if (!test && this.operational === entry) this.operational = null
      }
      return true
    } catch {
      return false
    }
  }
  test(): string {
    this.reconcile()
    if (!this.current()) return 'La sesión ya no está disponible.'
    if (notificationPermission() === 'unsupported')
      return 'Las notificaciones no están disponibles en este entorno.'
    if (notificationPermission() !== 'granted')
      return 'Permite las notificaciones del navegador para realizar la prueba.'
    if (this.operational || this.busy)
      return 'Hay una alerta activa. Inténtalo de nuevo más tarde.'
    return this.create(true)
      ? 'Se solicitó una notificación de prueba.'
      : 'No se pudo crear la notificación de prueba.'
  }
  dispose(): void {
    if (!this.active) return
    this.active = false
    this.generation++
    this.unsubscribe()
    this.close(this.operational)
    this.operational = null
    this.close(this.testEntry)
    this.testEntry = null
    document.removeEventListener('visibilitychange', this.reconcile)
    window.removeEventListener('focus', this.reconcile)
    window.removeEventListener('pageshow', this.reconcile)
  }
}
