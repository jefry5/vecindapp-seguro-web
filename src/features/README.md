# features

Una carpeta por funcionalidad del producto (`src/features/<modulo>/`).

- `acceso/` (ME-66): login, registro con invitación/verificación y
  recuperación de contraseña. Integrado contra contratos-api.md rev. 1.3
  (`AUTH-*`) vía `src/shared/api`.
- `centro-operativo/` (ME-66): bandeja de incidencias/historial, evidencia
  y decisión (confirmar/descartar). Integrado contra `EVT-*`/`REV-DECIDE`.
  Mapa y sincronización en vivo quedan pendientes (proveedor/transporte
  sin ratificar en el contrato).
- `cuenta/` (ME-66): diálogos "Mi cuenta", preferencias de avisos, ayuda y
  estado de conexión, abiertos desde `src/app/OperatorShell`.
- `avisos/` (ME-66): panel de avisos de la autoridad (`NTF-LIST`), abierto
  desde la cabecera. `NTF-ACK`/`SUBSCRIBE` no están conectados a la UI.

Detalle de lo entregado, lo pendiente y por qué:
[docs/entregas/ME-66.md](../../docs/entregas/ME-66.md).

Reglas y ejemplos en [docs/estructura.md](../../docs/estructura.md).
