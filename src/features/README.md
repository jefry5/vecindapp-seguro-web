# features

Una carpeta por funcionalidad del producto (`src/features/<modulo>/`).

- `acceso/` (ME-66): login, registro con invitación/verificación y
  recuperación de contraseña. Integrado contra contratos-api.md rev. 1.3
  (`AUTH-*`) vía `src/shared/api`.
- `centro-operativo/` (ME-66): bandeja de incidencias, evidencia y
  decisión (confirmar/descartar). Integrado contra `EVT-*`/`REV-DECIDE`.
  Mapa, avisos/notificaciones, historial y cuenta quedan pendientes.

Detalle de lo entregado, lo pendiente y por qué:
[docs/entregas/ME-66.md](../../docs/entregas/ME-66.md).

Reglas y ejemplos en [docs/estructura.md](../../docs/estructura.md).
