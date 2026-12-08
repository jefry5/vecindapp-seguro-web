const PREFIX = 'vecindapp.notifications.v1.'
const MAX_PARTICIPANTS = 64
const MAX_MESSAGES = 256
const accountKey = (account: string) =>
  encodeURIComponent(account).replaceAll('.', '%2E')
const instanceId =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

type Message = {
  type: 'query' | 'answer' | 'change'
  account: string
  instance: string
  nonce: string
  visible?: boolean
}

function message(value: unknown): value is Message {
  if (!value || typeof value !== 'object') return false
  const v = value as Record<string, unknown>
  return (
    (v.type === 'query' || v.type === 'answer' || v.type === 'change') &&
    typeof v.account === 'string' &&
    v.account.length <= 2048 &&
    typeof v.instance === 'string' &&
    v.instance.length <= 64 &&
    typeof v.nonce === 'string' &&
    v.nonce.length <= 64 &&
    (v.type !== 'answer' || typeof v.visible === 'boolean')
  )
}

export class IncidentPresence {
  private readonly id = crypto.randomUUID()
  private readonly abort = new AbortController()
  private active = true
  private ready = false
  private suspended = false
  private generation = 0
  private account: string | null = null
  private channel: BroadcastChannel | null = null
  private releaseStart: (() => void) | null = null
  private releaseAccount: (() => void) | null = null
  private start: Promise<boolean>
  private onAnswer: ((value: Message) => void) | null = null
  private checkAbort: AbortController | null = null

  constructor() {
    this.start = this.initialize()
    document.addEventListener('visibilitychange', this.changed)
    window.addEventListener('pagehide', this.suspend)
    window.addEventListener('pageshow', this.restore)
    window.addEventListener('focus', this.recoverTransport)
    document.addEventListener('freeze', this.suspend)
    document.addEventListener('resume', this.restore)
  }

  private async hold(
    name: string,
    assign: (release: () => void) => void,
  ): Promise<boolean> {
    return new Promise((resolve) => {
      let settled = false
      const done = (value: boolean) => {
        if (!settled) {
          settled = true
          this.abort.signal.removeEventListener('abort', cancel)
          resolve(value)
        }
      }
      const cancel = () => done(false)
      this.abort.signal.addEventListener('abort', cancel, { once: true })
      if (this.abort.signal.aborted) {
        done(false)
        return
      }
      try {
        void navigator.locks
          .request(name, { signal: this.abort.signal }, async () => {
            if (!this.active || this.abort.signal.aborted) {
              done(false)
              return
            }
            await new Promise<void>((release) => {
              assign(release)
              done(true)
            })
          })
          .catch(() => done(false))
      } catch {
        done(false)
      }
    })
  }

  private async initialize(): Promise<boolean> {
    try {
      if (!window.isSecureContext || !navigator.locks?.request) return false
      return await this.hold(PREFIX + 'start.' + this.id, (release) => {
        this.releaseStart = release
      })
    } catch {
      return false
    }
  }

  async join(account: string): Promise<boolean> {
    if (!(await this.start) || !this.active) return false
    this.account = account
    const ok = await this.hold(
      this.participantPrefix(account) + this.id,
      (release) => {
        this.releaseAccount = release
      },
    )
    if (!ok || !this.active) return false
    if (!this.openChannel() || !navigator.locks?.query) return false
    this.ready = !this.suspended
    if (this.ready) this.releaseStartup()
    return this.ready
  }

  private releaseStartup(): void {
    this.releaseStart?.()
    this.releaseStart = null
  }

  private invalidate(): void {
    this.generation++
    this.checkAbort?.abort()
  }

  private transportFailed = () => {
    this.ready = false
    this.invalidate()
    const old = this.channel
    this.channel = null
    if (old) {
      old.onmessage = null
      old.onmessageerror = null
      try {
        old.close()
      } catch {
        /* Best effort. */
      }
    }
  }

  private openChannel(): boolean {
    if (this.channel) return true
    try {
      const channel = new BroadcastChannel(PREFIX + 'channel')
      this.channel = channel
      channel.onmessage = (event: MessageEvent<unknown>) => {
        if (this.channel === channel) this.receive(event.data)
      }
      channel.onmessageerror = () => {
        if (this.channel === channel) this.transportFailed()
      }
      return true
    } catch {
      return false
    }
  }

  private participantPrefix(account: string): string {
    return PREFIX + 'participant.' + accountKey(account) + '.'
  }

  private changed = () => {
    this.invalidate()
    if (
      !this.ready &&
      !this.suspended &&
      document.visibilityState === 'visible'
    ) {
      this.recoverTransport()
      return
    }
    if (this.ready && this.account) {
      try {
        this.channel?.postMessage({
          type: 'change',
          account: this.account,
          instance: this.id,
          nonce: '',
        })
      } catch {
        this.transportFailed()
      }
    }
  }
  private recoverTransport = () => {
    if (!this.ready && !this.suspended) this.restore()
  }
  private suspend = () => {
    this.suspended = true
    this.ready = false
    this.invalidate()
  }
  private restore = () => {
    this.suspended = false
    this.invalidate()
    const generation = this.generation
    this.ready = false
    if (
      !this.active ||
      !this.account ||
      !this.releaseAccount ||
      !navigator.locks?.query
    )
      return
    if (!this.openChannel()) return
    const name = this.participantPrefix(this.account) + this.id
    void Promise.resolve()
      .then(() => navigator.locks.query())
      .then((state) => {
        if (
          !this.active ||
          generation !== this.generation ||
          !state.held?.some((lock) => lock.name === name)
        )
          return
        this.ready = true
        this.releaseStartup()
        this.changed()
      })
      .catch(() => undefined)
  }
  private receive(value: unknown): void {
    if (
      !message(value) ||
      !this.active ||
      !this.account ||
      value.account !== this.account
    )
      return
    if (value.type === 'change') {
      this.invalidate()
      return
    }
    if (value.type === 'answer') {
      this.onAnswer?.(value)
      return
    }
    if (!this.ready || !this.channel) return
    try {
      this.channel.postMessage({
        type: 'answer',
        account: this.account,
        instance: this.id,
        nonce: value.nonce,
        visible: document.visibilityState !== 'hidden',
      })
    } catch {
      this.transportFailed()
    }
  }

  async check(
    account: string,
    remaining: () => number,
    valid: () => boolean,
    emit: () => void,
  ): Promise<void> {
    if (
      !this.ready ||
      !this.active ||
      this.account !== account ||
      !this.channel
    )
      return
    const generation = this.generation
    const checkAbort = new AbortController()
    this.checkAbort = checkAbort
    let checking = true
    const current = () =>
      checking &&
      this.active &&
      this.ready &&
      generation === this.generation &&
      valid() &&
      remaining() > 0
    const timed = async <T>(
      promise: Promise<T>,
      ms: number,
    ): Promise<T | null> => {
      let timer: ReturnType<typeof setTimeout> | undefined
      let cancel: (() => void) | undefined
      try {
        return await Promise.race([
          promise,
          new Promise<null>((resolve) => {
            cancel = () => resolve(null)
            this.abort.signal.addEventListener('abort', cancel, { once: true })
            checkAbort.signal.addEventListener('abort', cancel, { once: true })
            if (this.abort.signal.aborted) cancel()
            if (checkAbort.signal.aborted) cancel()
            timer = setTimeout(
              () => resolve(null),
              Math.max(0, Math.min(ms, remaining())),
            )
          }),
        ])
      } catch {
        return null
      } finally {
        if (timer !== undefined) clearTimeout(timer)
        if (cancel) this.abort.signal.removeEventListener('abort', cancel)
        if (cancel) checkAbort.signal.removeEventListener('abort', cancel)
      }
    }
    const snapshot = async () => {
      const state = await timed(navigator.locks.query(), 400)
      if (!state || !current()) return null
      if (!Array.isArray(state.held) || !Array.isArray(state.pending))
        return null
      const held = state.held
      const pending = state.pending
      if (
        [...held, ...pending].some(
          (lock) => !lock || typeof lock.name !== 'string',
        )
      )
        return null
      const pp = this.participantPrefix(account)
      if (
        [...held, ...pending].some((lock) =>
          lock.name?.startsWith(PREFIX + 'start.'),
        ) ||
        pending.some((lock) => lock.name?.startsWith(pp))
      )
        return null
      const ids = held
        .filter((lock) => lock.name?.startsWith(pp))
        .map((lock) => lock.name?.slice(pp.length) ?? '')
        .sort()
      if (
        !ids.includes(this.id) ||
        ids.length > MAX_PARTICIPANTS ||
        new Set(ids).size !== ids.length ||
        ids.some((id) => !instanceId.test(id))
      )
        return null
      return ids
    }
    try {
      await timed(
        navigator.locks.request(
          PREFIX + 'emit.' + accountKey(account),
          { ifAvailable: true },
          async (lock) => {
            if (!lock || !current()) return
            const first = await snapshot()
            if (!first || !current()) return
            const required = new Set(first.filter((id) => id !== this.id))
            const needed = new Set(required)
            const nonce = crypto.randomUUID()
            let messages = 0
            let handler: ((value: Message) => void) | null = null
            const responses = new Promise<boolean>((resolve) => {
              handler = (value) => {
                if (++messages > MAX_MESSAGES) {
                  this.invalidate()
                  resolve(false)
                  return
                }
                if (value.nonce !== nonce || !required.has(value.instance))
                  return
                if (value.visible !== false) {
                  this.invalidate()
                  resolve(false)
                  return
                }
                needed.delete(value.instance)
                if (!needed.size) resolve(true)
              }
              this.onAnswer = handler
              if (!needed.size) resolve(true)
              else {
                try {
                  this.channel?.postMessage({
                    type: 'query',
                    account,
                    instance: this.id,
                    nonce,
                  })
                } catch {
                  this.transportFailed()
                  resolve(false)
                }
              }
            })
            const answered = await timed(responses, 1200)
            if (!answered || !current()) return
            const second = await snapshot()
            if (!second || first.join('|') !== second.join('|') || !current())
              return
            emit()
          },
        ),
        Math.max(0, remaining()),
      )
    } catch {
      /* Coordination failure only disables this notification. */
    } finally {
      checking = false
      this.onAnswer = null
      if (this.checkAbort === checkAbort) this.checkAbort = null
    }
  }

  dispose(): void {
    if (!this.active) return
    this.active = false
    this.ready = false
    this.generation++
    this.checkAbort?.abort()
    this.abort.abort()
    this.releaseStart?.()
    this.releaseAccount?.()
    this.channel?.close()
    this.channel = null
    this.onAnswer = null
    document.removeEventListener('visibilitychange', this.changed)
    window.removeEventListener('pagehide', this.suspend)
    window.removeEventListener('pageshow', this.restore)
    window.removeEventListener('focus', this.recoverTransport)
    document.removeEventListener('freeze', this.suspend)
    document.removeEventListener('resume', this.restore)
  }
}
