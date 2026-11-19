import { createIdempotencyKey } from '@/shared/api/httpClient'
import type { DiscardReason } from './eventCatalog'
import type { EventDetail } from './types'

// Una intención es una decisión concreta sobre una versión de una incidencia.
// El backend repite la respuesta guardada si recibe la misma clave con el mismo
// cuerpo y responde IDEMPOTENCY_CONFLICT si el cuerpo cambia, así que la clave
// pertenece a la intención, no a cada intento. Solo vive en memoria.
export type DecisionIntent = {
  eventId: string
  expectedVersion: number
  outcome: 'confirmed' | 'dismissed'
  reason: DiscardReason | null
  observation: string | null
  idempotencyKey: string
}

export type DecisionIntents = Map<string, DecisionIntent>

/** Devuelve la intención ya registrada con este contenido, o crea una con clave nueva. */
export function intentFor(
  intents: DecisionIntents,
  request: Omit<DecisionIntent, 'idempotencyKey'>,
): DecisionIntent {
  const identity = JSON.stringify([
    request.eventId,
    request.expectedVersion,
    request.outcome,
    request.reason,
    request.observation,
  ])
  const existing = intents.get(identity)
  if (existing) return existing
  const intent = { ...request, idempotencyKey: createIdempotencyKey() }
  intents.set(identity, intent)
  return intent
}

/** Tras una respuesta definitiva, ninguna intención de esa incidencia sigue disponible. */
export function forgetIntents(intents: DecisionIntents, eventId: string): void {
  for (const [identity, intent] of intents) {
    if (intent.eventId === eventId) intents.delete(identity)
  }
}

/**
 * Solo la auditoría de FastAPI permite reconocer una decisión como propia: el
 * estado por sí solo no dice quién decidió ni si fue esta misma intención.
 */
export function isDecisionOfIntent(
  event: EventDetail,
  intent: DecisionIntent,
  accountId: string | undefined,
): boolean {
  const decision = event.decision
  return (
    decision !== null &&
    accountId !== undefined &&
    decision.actor_id === accountId &&
    decision.outcome === intent.outcome &&
    decision.reason === intent.reason &&
    decision.observation === intent.observation &&
    event.version === intent.expectedVersion + 1
  )
}
