/**
 * Motivos de descarte mostrados en Figma web (639:2925 → "09 · Motivo de
 * descarte · Atraco", nodo 539:17746). El código enviado al servidor
 * (`code`) es una propuesta propia, no un catálogo ratificado por ME-68
 * (contratos-api.md línea 3816): debe confirmarse antes de considerar esta
 * integración completa.
 */
export const DISCARD_REASONS: { code: string; label: string }[] = [
  { code: 'no_risk_observed', label: 'No se observa una situación de riesgo' },
  {
    code: 'insufficient_evidence',
    label: 'La evidencia no permite confirmar el evento',
  },
]
