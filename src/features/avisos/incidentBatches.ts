export type NewIncidentBatch = {
  accountId: string
  sessionRevision: number
  epochId: string
  claimId: string
  eventIds: readonly string[]
  count: number
}

type Listener = (batch: NewIncidentBatch) => void
const listeners = new Set<Listener>()

export function subscribeIncidentBatches(listener: Listener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function publishIncidentBatch(
  batch: NewIncidentBatch,
  isCurrent: () => boolean,
): void {
  for (const listener of listeners) {
    if (!isCurrent()) break
    try {
      listener(batch)
    } catch {
      /* Un consumidor no afecta a los demás. */
    }
  }
}
