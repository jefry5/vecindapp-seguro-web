import { getSessionRevision } from '@/shared/api/httpClient'
import {
  subscribeIncidentBatches,
  type NewIncidentBatch,
} from '@/features/avisos/incidentBatches'

export const SOUND = {
  frequencies: [660, 880] as const,
  toneSeconds: 0.32,
  totalSeconds: 0.65,
  gain: 0.12,
  ramp: 0.025,
  resumeTimeout: 1000,
  playbackTimeout: 2000,
  expiry: 3000,
}
type Kind = 'automatic' | 'test'
export type AudioMessage = 'blocked' | 'error' | 'busy' | null

export class IncidentAudio {
  private readonly accountId: string
  private readonly revision: number
  private readonly enabled: () => boolean
  private readonly message: (value: AudioMessage) => void
  private context: AudioContext | null = null
  private active = true
  private kind: Kind | null = null
  private generation = 0
  private stopNodes: (() => void) | null = null
  private cancelResume: (() => void) | null = null
  private pending: { batch: NewIncidentBatch; at: number } | null = null
  private unsubscribe: () => void
  constructor(
    accountId: string,
    revision: number,
    enabled: () => boolean,
    message: (value: AudioMessage) => void,
  ) {
    this.accountId = accountId
    this.revision = revision
    this.enabled = enabled
    this.message = message
    this.unsubscribe = subscribeIncidentBatches((batch) => this.receive(batch))
  }
  private current(batch?: NewIncidentBatch): boolean {
    return (
      this.active &&
      this.revision === getSessionRevision() &&
      (!batch ||
        (batch.accountId === this.accountId &&
          batch.sessionRevision === this.revision))
    )
  }
  private receive(batch: NewIncidentBatch): void {
    if (!this.current(batch) || !this.enabled()) return
    if (this.kind === 'test') this.cancel()
    if (this.kind) {
      if (!this.pending) this.pending = { batch, at: Date.now() }
      return
    }
    void this.play('automatic', batch)
  }
  async test(): Promise<void> {
    if (!this.current()) return
    if (this.kind) {
      this.message('busy')
      return
    }
    await this.play('test')
  }
  prepare(): void {
    if (!this.current()) return
    try {
      if (!this.context || this.context.state === 'closed')
        this.context = new AudioContext()
      if (this.context.state !== 'running')
        void this.context.resume().catch(() => undefined)
    } catch {
      // El siguiente intento de reproducción informará si sigue fallando.
    }
  }
  private cancel(): void {
    ++this.generation
    this.cancelResume?.()
    this.cancelResume = null
    this.stopNodes?.()
    this.stopNodes = null
    this.kind = null
  }
  disableAutomatic(): void {
    this.pending = null
    if (this.kind === 'automatic') this.cancel()
  }
  private async play(kind: Kind, batch?: NewIncidentBatch): Promise<void> {
    if (!this.current(batch) || (kind === 'automatic' && !this.enabled()))
      return
    this.kind = kind
    const generation = ++this.generation
    let timer: ReturnType<typeof setTimeout> | undefined
    let cancelResume: (() => void) | null = null
    try {
      if (!this.context || this.context.state === 'closed')
        this.context = new AudioContext()
      const context = this.context
      if (context.state !== 'running') {
        await Promise.race([
          context.resume(),
          new Promise<never>((_, reject) => {
            cancelResume = () =>
              reject(new DOMException('Cancelado', 'AbortError'))
            this.cancelResume = cancelResume
            timer = setTimeout(
              () =>
                reject(new DOMException('Audio bloqueado', 'NotAllowedError')),
              SOUND.resumeTimeout,
            )
          }),
        ])
      }
      if (
        !this.current(batch) ||
        generation !== this.generation ||
        (kind === 'automatic' && !this.enabled())
      )
        return
      if (context.state !== 'running')
        throw new DOMException('Audio bloqueado', 'NotAllowedError')
      this.message(null)
      await new Promise<void>((resolve) => {
        const gain = context.createGain()
        gain.connect(context.destination)
        const now = context.currentTime
        gain.gain.setValueAtTime(0, now)
        gain.gain.linearRampToValueAtTime(SOUND.gain, now + SOUND.ramp)
        gain.gain.setValueAtTime(
          SOUND.gain,
          now + SOUND.totalSeconds - SOUND.ramp,
        )
        gain.gain.linearRampToValueAtTime(0, now + SOUND.totalSeconds)
        const oscillator = context.createOscillator()
        oscillator.type = 'sine'
        oscillator.frequency.setValueAtTime(SOUND.frequencies[0], now)
        oscillator.frequency.setValueAtTime(
          SOUND.frequencies[1],
          now + SOUND.toneSeconds,
        )
        oscillator.connect(gain)
        let finished = false
        const watchdog = setTimeout(() => {
          if (generation === this.generation) this.message('error')
          try {
            oscillator.stop()
          } catch {
            /* Already stopped. */
          }
          finish()
        }, SOUND.playbackTimeout)
        const finish = () => {
          if (finished) return
          finished = true
          clearTimeout(watchdog)
          oscillator.disconnect()
          gain.disconnect()
          resolve()
        }
        oscillator.onended = finish
        this.stopNodes = () => {
          try {
            oscillator.stop()
          } catch {
            /* Already stopped. */
          }
          finish()
        }
        oscillator.start(now)
        oscillator.stop(now + SOUND.totalSeconds)
      })
    } catch (error) {
      if (generation === this.generation) this.stopNodes?.()
      if (this.current() && generation === this.generation)
        this.message(
          error instanceof DOMException && error.name === 'NotAllowedError'
            ? 'blocked'
            : 'error',
        )
    } finally {
      if (timer) clearTimeout(timer)
      if (this.cancelResume === cancelResume) this.cancelResume = null
      if (generation === this.generation) {
        this.kind = null
        this.stopNodes = null
        const pending = this.pending
        this.pending = null
        if (
          pending &&
          Date.now() - pending.at < SOUND.expiry &&
          this.current(pending.batch) &&
          this.enabled()
        )
          void this.play('automatic', pending.batch)
      }
    }
  }
  dispose(): void {
    this.active = false
    this.pending = null
    this.unsubscribe()
    this.cancel()
    if (this.context && this.context.state !== 'closed') {
      try {
        void this.context.close().catch(() => undefined)
      } catch {
        /* Audio cleanup must not prevent session cleanup. */
      }
    }
    this.context = null
  }
}
