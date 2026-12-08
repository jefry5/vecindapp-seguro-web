# Etapa 3B — Sonidos y preferencias

La etapa añade un efecto breve por lote futuro de incidencias detectado por 3A, siempre sujeto a la preferencia confirmada y a las restricciones del navegador. No agrega detección, notificaciones nativas ni funcionamiento con todas las pestañas cerradas.

## Decisiones

- D3B-01 y 02: Web Audio, dos tonos originales ascendentes de 660 y 880 Hz, duración total 0,65 s, cambio a los 0,32 s, ganancia 0,12 y envolvente de 25 ms. Valores iniciales sujetos a validación auditiva.
- D3B-03: un efecto activo y un lote pendiente como máximo; caducidad del pendiente de 3 s. Los lotes adicionales se omiten.
- D3B-04: prueba manual y mensajes contextuales de bloqueo, error u ocupación.
- D3B-05: Web Locks por cuenta, BroadcastChannel para invalidaciones y lectura autenticada. Si falta BroadcastChannel se intenta `storage` con metadatos temporales; sin ambos se conserva reconciliación por visibilidad y conexión.
- D3B-06: mejor esfuerzo sin transferir lotes a otras pestañas ni cambiar 3A.
- D3B-07 y 08: el diálogo existente ofrece prueba incluso con sonido automático desactivado.
- D3B-09: una alerta interrumpe la prueba; una prueba no interrumpe un efecto activo y comunica que el motor está ocupado.
- D3B-10: Chrome y Edge en Windows son los objetivos de validación manual.

## Arquitectura

`OperatorSession` crea y limpia `IncidentAudio` y `PreferencesCoordinator` para la cuenta validada. `IncidentAudio` se suscribe a `subscribeIncidentBatches`, comprueba cuenta y revisión local, y nunca consulta el contador ni reproduce lotes históricos. Desactivar sonido confirmado detiene audio automático y vacía el pendiente; la prueba manual sigue permitida. El cierre de sesión detiene ambos componentes antes de esperar la revocación remota.

El contexto de audio se reutiliza y se cierra al desmontar. La reanudación tiene un límite de 1 s y el efecto un límite de 2 s; las generaciones impiden que una reanudación tardía produzca audio obsoleto. El navegador puede rechazar o suspender audio y la reproducción es de mejor esfuerzo: iniciar audio no garantiza audibilidad física. No se reintentan automáticamente efectos bloqueados ni se transfieren lotes a otra pestaña.

El servidor conserva la única preferencia persistida. La escritura captura intención explícita, adquiere un lock exclusivo por cuenta, relee `GET /api/v1/me`, aplica el campo y envía el objeto completo mediante `PUT /api/v1/me/preferences`. El lock espera como máximo 5 s; GET y PUT tienen límite de 10 s incluso si la promesa no respeta la cancelación. El navegador suspendido puede retrasar la ejecución de temporizadores. Sin Web Locks no se escribe. Se difunde solo una invalidación sin tokens y cada pestaña relee con su propia sesión; se agrupan invalidaciones y se reconcilia al recuperar visibilidad o conexión. Las respuestas obsoletas y sesiones cambiadas se descartan.

Un PUT cuya respuesta se pierde, vence o no se puede validar tiene resultado incierto: no se repite automáticamente, se informa y se solicita reconciliación. Puede completarse tardíamente incluso después de liberar el lock; un GET inmediato no confirma definitivamente el resultado. No existe consistencia absoluta entre dispositivos ni frente a clientes que no respeten el lock.

## Pruebas y límites

Las pruebas automatizadas usan `node --test tests/*.test.mjs`, con audio, API y coordinación simulados. No demuestran audibilidad, comportamiento real de autoplay ni suspensión real del sistema. Quedan pendientes las pruebas manuales en Chrome y Edge en Windows: escuchar el tono, bloqueo y prueba explícita, dos pestañas, preferencias, sonido apagado, concurrencia y cierre de sesión. No se han declarado aprobadas.

## Revisión focalizada posterior

- H-3B-01: el montaje de producción usa `StrictMode` y el efecto de `OperatorSession` limpia suscriptores, canal y listeners. El entorno existente no incluye DOM de pruebas ni `react-test-renderer`; las pruebas de ciclo de vida son simulaciones de las instancias, no un montaje real de React. Queda pendiente una prueba de integración real bajo Strict Mode. Se corrigió una espera de `resume()` que mantenía su temporizador hasta el límite después de desmontar: ahora la cancelación termina esa espera inmediatamente.
- H-3B-02: se corrigió la adquisición tardía de un lock tras agotar la espera cuando el proveedor simulado ignora la cancelación. La espera termina por cancelación y el callback comprueba también la señal antes de hacer GET o PUT. La prueba cubre además desmontaje y cambio de sesión.
- H-3B-03 y 04: se probaron recepción de `storage`, mensajes inválidos, limpieza, recuperación por visibilidad y conexión, agrupación, errores y respuestas obsoletas. La comunicación y los eventos se simulan; una prueba en dos pestañas reales sigue pendiente.
- H-3B-05: se ejercitaron GET y PUT que ignoran la cancelación, una reconciliación posterior al resultado incierto y un 401 tardío. El PUT podría completarse después en el servidor: la reconciliación inmediata no garantiza consistencia definitiva.
- H-3B-06: al llegar una incidencia, un contexto nuevo puede reproducir sin prueba previa si el navegador lo permite; un contexto suspendido intenta `resume()` y puede bloquearse. Tras validarse la cuenta, pulsaciones reales de puntero o teclado preparan o reanudan el contexto sin crear nodos ni emitir sonido. Una interacción no garantiza permiso permanente. La prueba explícita sigue disponible; solo se reproducen lotes futuros. La política real requiere comprobarse en Chrome y Edge.

Los parámetros sonoros no cambiaron. `npm run check` mantiene el fallo preexistente de formato de `src/styles/global.css` y la compilación conserva la advertencia de Vite por paquete superior a 500 kB. Ninguna prueba manual se ha declarado aprobada.

En esta revisión se ejecutaron 165 pruebas: 165 aprobadas, ninguna fallida ni omitida. La línea base previa era de 153. También aprobaron ESLint, TypeScript y la compilación; el formato se comprobó por separado en los archivos intervenidos. Las pruebas nuevas no reemplazan la integración real bajo Strict Mode ni las pruebas manuales pendientes.

## Cierre técnico y resultados manuales oficiales

**Dictamen: finalizada técnicamente con observaciones.** El responsable del proyecto aprobó la interfaz y las características auditivas del sonido. La validación manual comunicada corresponde exclusivamente a Chrome; Edge sigue pendiente. La captura del diálogo fue revisada sin solicitar cambios visuales adicionales.

| ID       | Caso                                         | Resultado en Chrome |
| -------- | -------------------------------------------- | ------------------- |
| CP-SON01 | Interfaz de Preferencias                     | Correcto            |
| CP-SON02 | Reproducción manual                          | Correcto            |
| CP-SON03 | Calidad del sonido                           | Correcto            |
| CP-SON04 | Prueba con sonido desactivado                | Correcto            |
| CP-SON05 | Pulsaciones consecutivas                     | Correcto            |
| CP-SON06 | Inicio de sesión silencioso                  | Correcto            |
| CP-SON07 | Nueva incidencia sin prueba manual previa    | Postergado          |
| CP-SON08 | Varias incidencias en un mismo lote          | Postergado          |
| CP-SON09 | Incidencia con sonido desactivado            | Postergado          |
| CP-SON10 | Activación sin reproducción histórica        | Postergado          |
| CP-SON11 | Confirmación y descarte sin sonido           | Correcto            |
| CP-SON12 | Corrección FUN-016 sin sonido                | Correcto            |
| CP-SON13 | Reconocimiento de Avisos sin sonido          | Correcto            |
| CP-SON14 | Persistencia de la preferencia               | Correcto            |
| CP-SON15 | Sincronización de desactivación              | Correcto            |
| CP-SON16 | Sincronización de activación                 | Correcto            |
| CP-SON17 | Prevención de sonidos duplicados             | Postergado          |
| CP-SON18 | Pestaña visible y oculta                     | Postergado          |
| CP-SON19 | Sesiones temporales y persistentes           | Correcto            |
| CP-SON20 | Bloqueo de reproducción automática           | Postergado          |
| CP-SON21 | Recuperación después de una interacción      | Postergado          |
| CP-SON22 | Recuperación de visibilidad                  | Postergado          |
| CP-SON23 | Recuperación de conexión                     | Postergado          |
| CP-SON24 | Avisos ante fallo de audio                   | Postergado          |
| CP-SON25 | Cierre de sesión                             | Postergado          |
| CP-SON26 | Cambio de cuenta y aislamiento               | Postergado          |
| CP-SON27 | Prioridad de alerta real sobre prueba manual | Postergado          |
| CP-SON28 | Ciclo de vida bajo React Strict Mode         | Postergado          |

De 28 casos previstos se ejecutaron 13: 13 correctos y ninguno incorrecto. Se postergaron 15; la cobertura manual es 46,43 % y la aprobación de los casos ejecutados es 100 %. CP-SON07 a CP-SON10 requieren poner en funcionamiento el modelo de detección del equipo. Los casos operativos restantes, la recuperación y el ciclo de vida se postergaron por decisión del responsable para priorizar la futura Etapa 3C.

La reproducción es de mejor esfuerzo y no garantiza audibilidad. No se transfieren lotes entre pestañas ni existe detección con todas las pestañas cerradas. No se garantiza consistencia absoluta entre dispositivos y un PUT incierto puede completarse tardíamente. Las pruebas manuales de nuevas incidencias y Strict Mode real siguen pendientes; las simulaciones automatizadas no sustituyen todas las pruebas de navegador. Este cierre prepara la futura Etapa 3C, sin implementar notificaciones nativas en esta etapa.

Archivos intervenidos: `src/app/incidentAudio.ts`, `src/app/preferencesCoordinator.ts`, `src/app/OperatorShell.tsx`, `src/features/cuenta/PreferenciasDialog.tsx`, `src/shared/api/session.ts`, `tests/sonidos.test.mjs`, `tests/preferencias3b.test.mjs` y este documento.
