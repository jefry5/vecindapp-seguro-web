# Decisiones técnicas (ME-17)

Decisiones reversibles tomadas al inicializar el repositorio, con su motivo.
Actualiza este archivo si alguna cambia.

## Versiones

Instaladas en octubre de 2026 (rangos en `package.json`, versiones exactas en
`package-lock.json`):

| Herramienta                 | Versión | Nota                                              |
| --------------------------- | ------- | ------------------------------------------------- |
| Node.js                     | 24 LTS  | `.nvmrc` = `24`; `engines.node` = `>=24.11.0`     |
| npm                         | 11.19.1 | `packageManager`; incluido con Node 24.22.0       |
| React / React DOM           | 19.3.1  |                                                   |
| React Router                | 8.4.0   | Modo declarativo (`BrowserRouter` + `Routes`)     |
| Vite                        | 8.3.4   | `@vitejs/plugin-react` 6.1.2                      |
| TypeScript                  | 6.0.3   | Ver nota sobre TypeScript 7                       |
| Tailwind CSS                | 4.3.3   | Plugin `@tailwindcss/vite`                        |
| ESLint                      | 10.13.0 | Flat config, `typescript-eslint` 8.71.2           |
| eslint-plugin-react-hooks   | 7.1.1   | Preset `flat.recommended`                         |
| eslint-plugin-react-refresh | 0.5.7   | Preset `vite()`                                   |
| Prettier                    | 3.9.10  | `prettier-plugin-tailwindcss` 0.8.1 ordena clases |

## Motivos

- **Node 24 LTS.** React Router 8 exige Node `>=22.22.0`. Node 24 es la línea
  LTS activa. `.npmrc` activa `engine-strict` para que `npm ci` falle con un
  mensaje claro si se usa una versión anterior.
- **TypeScript 6.0 y no 7.0.** `typescript-eslint` 8.71 solo admite
  TypeScript `<6.1.0`. La plantilla oficial de Vite también fija `~6.0`.
  Actualizar cuando `typescript-eslint` declare compatibilidad.
- **ESLint en lugar de oxlint.** La plantilla actual de `create-vite` trae
  oxlint; se sustituyó por ESLint por requisito del proyecto y por su
  integración con reglas con tipos y de hooks.
- **Lint con información de tipos.** `recommendedTypeChecked` con
  `projectService` detecta, por ejemplo, promesas sin manejar, relevante para
  no mostrar éxito antes de la respuesta del servidor.
- **`eslint-config-prettier`** desactiva las reglas de estilo de ESLint que
  chocarían con Prettier. El formato es responsabilidad exclusiva de Prettier.
- **Alias `@/` vía `resolve.tsconfigPaths`** (opción nativa de Vite 8): una
  sola fuente de verdad en `tsconfig.app.json`.
- **React Router en modo declarativo.** Es el mínimo necesario para una ruta.
  Si una actividad futura necesita loaders o acciones, se puede migrar a modo
  de datos (`createBrowserRouter`); esa decisión corresponde a esa actividad.
- **`VITE_API_BASE_URL` opcional en tipos.** Aún no se usa; se volverá
  obligatoria cuando exista el cliente HTTP. _(Superado en ME-66: hoy es
  obligatoria, ver `src/vite-env.d.ts`.)_

## Sesión con el backend (piloto)

- **Transporte: `Authorization: Bearer`.** El backend devuelve un token
  opaco en `session` al iniciar sesión (`POST /api/v1/access/sessions`) y
  lo exige como Bearer en las rutas protegidas; no emite cookies. La web se
  adapta a ese contrato sin cambiar el backend. Las peticiones salen con
  `credentials: 'omit'`.
- **Almacenamiento y recuperación.** Para conservar la sesión tras F5 se
  guarda el token en memoria y en `sessionStorage`; si se marca «Recordar
  sesión» se usa `localStorage` y una copia de referencia en `sessionStorage`
  para detectar una sustitución antes de recibir el evento. Ambas copias son
  accesibles a JavaScript. El registro usa `sessionStorage`.
  Las pestañas que conservaron la política anterior sin esa copia solicitan
  un nuevo inicio de sesión por seguridad.
  Si coexisten ambas sesiones, prevalece la política de la pestaña; tras
  cerrar se bloquea la recuperación automática hasta un nuevo acceso. En un
  cambio confirmado se intenta limpiar la copia persistente anterior sin
  revocar otras sesiones del servidor. No se
  guardan contraseñas, correo ni datos de cuenta. El token no se registra ni
  se pone en URLs o errores; solo se envía a `VITE_API_BASE_URL`.
- **Riesgo aceptado.** Ambos almacenes son accesibles a JavaScript y un XSS
  puede extraer el token; `localStorage` amplía el tiempo de exposición. No
  ofrecen las garantías HttpOnly. Se minimizan los datos guardados, se valida
  la ruta de las peticiones y se evita insertar HTML no confiable. Estas
  medidas no eliminan el riesgo; conviene revisar scripts, dependencias y CSP.
- **Validación y límites.** Al restaurar se consulta AUTH-ME antes de montar
  las rutas privadas. El backend decide vigencia y revocación; no se fija un
  vencimiento local. Algunos navegadores restauran pestañas y `sessionStorage`.
  Si el almacenamiento falla, se informa y se usa solo memoria. El cierre
  local no garantiza revocación en el servidor si falla la conexión.
- **Sustitución y pestañas.** Hay una sesión persistente por origen y perfil
  del navegador. Un login persistente válido sustituye el token anterior; un
  login fallido conserva la sesión previa.
  Una pestaña que usa una sesión persistente que cambia o se elimina vuelve
  al acceso, sin adoptar automáticamente otra cuenta. Las pestañas con sesión
  temporal independiente no se cierran. La marca de bloqueo no contiene
  tokens; si no puede escribirse o eliminarse una copia, se informa que la
  recuperación posterior no puede garantizarse. El navegador puede borrar
  o restaurar su almacenamiento y no hay garantía cuando este está bloqueado.
  La pestaña que inicia el nuevo acceso lo recupera después de recargar. Los
  intentos obsoletos y cambios detectados durante el acceso no sobrescriben
  la sesión más reciente; en ese caso puede quedar solo en memoria y se
  informa. `localStorage` no permite una comparación y escritura atómicas
  entre pestañas, por lo que no garantiza un orden absoluto de accesos
  simultáneos. El backend valida y revoca cada sesión; no se revocan sesiones
  de otros navegadores o dispositivos.
- **Ciclo de vida.** Un 401 en una petición autenticada borra el token y
  la pantalla vuelve a `/iniciar-sesion` (`onSessionExpired`). Un 403 no
  cierra la sesión. El logout (`DELETE /api/v1/access/sessions/current`)
  borra el token local aunque la revocación falle.
- **Rol.** La web es para cuentas `autoridad`: si inicia sesión otro rol,
  se revoca la sesión y se muestra un aviso. Es una guarda de navegación;
  la autorización real la hace el backend.
- **Evolución prevista: cookie HttpOnly.** Coordinada con el backend
  (`Set-Cookie` HttpOnly/Secure/SameSite y protección CSRF), quitaría el
  token del alcance de JavaScript y resolvería la recarga. Requiere cambios
  en la API; no se adelanta desde la web.

## Registro de operadores (piloto)

- **Invitación obligatoria.** `/registro` valida el código con
  `POST /api/v1/invitations/validate` (no consume usos) y, con el
  `invitation_token` firmado que devuelve (vale 30 min), registra con
  `POST /api/v1/accounts/authority`. El servidor vuelve a comprobar la
  invitación (vigencia, usos, correo o dominio permitido) y fija el rol
  `autoridad`, la institución y las regiones; el cliente no envía ninguno.
- **El registro abre sesión.** El backend responde `account`, `session` y
  `next_action`. La web guarda `session` en memoria y `sessionStorage`
  y navega a `/tablero`, donde `OperatorShell` confirma sesión
  y rol con `GET /api/v1/me`.
- **Teléfono obligatorio.** `RegisterAuthorityIn` lo exige (1-32
  caracteres), así que el formulario lo pide aunque Figma no lo dibuje.
  El DNI se sigue pidiendo; el backend lo valida (8 dígitos) pero no lo
  guarda.
- **Sin verificación de correo.** El backend todavía no implementa
  AUTH-REGISTER-AUTHORITY-WEB, AUTH-VERIFY ni AUTH-RESEND: la cuenta nace
  activa con `email_verified_at` nulo. Por eso no se muestra el paso de
  código de 6 dígitos de Figma (605:2455) ni hay cliente para esos
  endpoints. Se recomienda emitir invitaciones con correo o dominio
  permitido mientras falte la verificación.
- **Sin `Idempotency-Key`.** Si la red falla tras un alta ya guardada, el
  reintento responde `EMAIL_EXISTS` y la web pide iniciar sesión.

## Reintentos de decisiones (piloto)

- **Clave por intención.** La `Idempotency-Key` pertenece a una decisión
  concreta: incidencia, versión, resultado, motivo y observación. Solo vive en
  memoria y se pierde al recargar o cerrar sesión. Lo que el backend garantiza
  (`services/idempotency.py`): misma clave y mismo cuerpo repiten la respuesta
  guardada durante 24 h; con otro cuerpo responde `IDEMPOTENCY_CONFLICT`; un
  comando fallido no deja clave registrada.
- **Resultado desconocido.** Sin respuesta, un 5xx o una respuesta inutilizable
  no prueban que la decisión no se guardara. La incidencia queda bloqueada para
  cualquier otra decisión. El operador puede "Comprobar estado" (solo `GET`) o
  "Comprobar y reintentar" (la misma intención). No hay reintentos automáticos.
- **Siempre se consulta antes.** Solo se reenvía si `GET` muestra la incidencia
  pendiente y en la misma versión. Si ya está decidida o cambió de versión, la
  intención queda resuelta: el backend ya no puede aplicarla.
- **Sin abandono.** Un `GET` pendiente no demuestra que el POST perdido no vaya a
  llegar, y FastAPI no ofrece cancelarlo. Por eso no se puede elegir otra
  decisión mientras siga incierta. La incidencia solo se libera si la intención
  original recibe una respuesta definitiva o el estado del servidor cambia.
- **Recarga.** Recargar o cerrar sesión pierde la intención y su clave. No cancela
  el POST anterior, y después la web no puede saber que hubo uno incierto: solo
  muestra lo que devuelva `GET`. No se guarda nada en el navegador.
- **Autoría.** Una decisión solo se presenta como propia si `decision.actor_id`
  y su contenido coinciden. Dos envíos simultáneos con la misma clave acaban en
  `EVENT_ALREADY_DECIDED`, no en una repetición, así que un 409 tampoco prueba
  que decidiera otra persona.

## Evidencias de video (piloto)

- **Formato de los clips.** El modelo los escribe con `cv2.VideoWriter` y fourcc
  `mp4v` (MPEG-4 Part 2) y los sube a Cloudinary sin transformar. Chrome no
  reproduce ese códec: un clip sintético generado con la misma llamada falla con
  `MEDIA_ERR_SRC_NOT_SUPPORTED`. La conversión (por ejemplo a H.264) corresponde
  al backend o al modelo; la web no construye URLs alternativas.
- **Lo que hace la web.** Valida la URL y el tipo antes de crear el reproductor,
  muestra "Cargando video…" y un mensaje con "Reintentar" si el navegador no
  puede reproducirlo, y suelta la fuente al cambiar de incidencia. Un archivo
  inaccesible y un códec no soportado dan el mismo error estándar, así que el
  mensaje no los distingue.

## Pendientes conocidos

- **Lint de accesibilidad.** `eslint-plugin-jsx-a11y` 6.10.2 no admite
  ESLint 10. Se añadirá cuando publique compatibilidad. Mientras tanto, la
  accesibilidad se revisa manualmente (skill `revisar-calidad`).
- **Pruebas.** `node --test tests/session.test.mjs` comprueba sesiones con
  respuestas simuladas. No hay framework de pruebas de componentes. Se incorporará (previsiblemente
  Vitest + Testing Library) cuando existan comportamientos reales que verificar.
- **CI.** No hay integración continua configurada.
- **Favicon y metadatos de marca.** Se eliminaron los del generador; se
  añadirán con la identidad visual.
