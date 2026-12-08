# Etapa 3C: notificaciones nativas

## Cierre y alcance

**Etapa 3C finalizada técnicamente con observaciones, con pruebas manuales pendientes por decisión de alcance.** El desarrollador aprobó la interfaz y decidió publicar manteniendo los casos pendientes. Este cierre no declara validación completa de producción ni valida manualmente la emisión automática ante incidencias reales.

3C consume los lotes de 3A mediante un consumidor independiente y conserva el detector, el motor sonoro y las preferencias de 3B. No incorpora Web Push, service workers, un segundo detector, preferencias nuevas de backend ni consultas periódicas adicionales.

## Decisiones y arquitectura

Se acordaron coordinación conservadora con recuperación de presencia; una alerta genérica reemplazable por lote; apertura condicionada de Avisos; permiso del navegador como único control; prueba manual; máximo de tres segundos desde la recepción para intentar emitir y solicitud de cierre a los treinta segundos; contenido genérico sin cantidades; `silent: true`; prioridad a Chrome y Edge en Windows; e icono propio verificado o predeterminado.

Cada instancia solicita un Web Lock de arranque antes de validar la cuenta. Tras validarla solicita un bloqueo individual por cuenta antes de liberar la protección inicial. Una comprobación por consumidor usa un bloqueo emisor independiente, dos consultas de `navigator.locks.query()` y BroadcastChannel. Arranques o participaciones pendientes, participantes visibles, respuestas ausentes, cambios conocidos, datos incompletos y errores impiden emitir. No se guardan registros persistentes ni se usan latidos. Los bloqueos individuales permiten recuperar futuras emisiones cuando el navegador libera el de una instancia desaparecida.

El protocolo admite hasta 64 participantes y 256 respuestas por consulta; supera esos límites de forma conservadora. Cada instantánea dispone de hasta 400 ms, las respuestas de hasta 1.200 ms y el lote de un máximo de tres segundos, con comprobación monotónica y de pared antes del constructor. Los lotes simultáneos durante una comprobación se descartan sin cola ni reproducción retrospectiva. No se mantienen bloqueos de 3A o 3B durante esperas.

La construcción fallida del canal conserva la protección inicial cuando es posible. `messageerror` y excepciones de envío invalidan consultas y cierran el canal; al recuperar foco, visibilidad o página se intenta reconstruirlo y reconciliar la participación. Una pérdida silenciosa no es necesariamente observable. Si Web Locks no está disponible, no es posible representar mediante él esa instancia. Una pestaña suspendida puede conservar su bloqueo y no responder; se omiten avisos mientras exista incertidumbre.

## Permisos, contenido e interacción

El permiso se solicita solo tras interacción explícita. El aviso usa el título de la aplicación, cuerpo genérico, sin cantidades ni datos de incidencias, `silent: true`, sin vibración solicitada y sin icono externo: se omite `icon` y se usa el predeterminado del navegador. El tag incorpora un resumen SHA-256 del identificador de cuenta; no contiene tokens ni IDs de incidencias, pero no es secreto para scripts del mismo origen.

La prueba tiene texto y tag separados, puede solicitarse con la aplicación visible, no usa el detector, no modifica Avisos ni abre ese diálogo. El clic operativo intenta enfocar y abrir Avisos si la sesión está vigente y no existe diálogo o control editable incompatible. En `/centro` y rutas hijas no abre Avisos automáticamente. No cambia rutas ni reconoce avisos automáticamente. Logout, cambio de sesión y desmontaje invalidan callbacks, cancelan recursos y solicitan cerrar notificaciones propias.

## Defectos y hallazgo manual

- DEF-3C-01: fallo del canal sin protección de arranque.
- DEF-3C-02: aceptación de una instantánea incompleta de Web Locks.
- DEF-3C-03: acción de clic después de caducidad.
- DEF-3C-04: inicialización asíncrona posterior al inicio de logout.
- DEF-3C-05: respuesta visible contradictoria ignorada.
- DEF-3C-06: captura tardía del presupuesto temporal del lote.

Los seis defectos fueron corregidos en el fortalecimiento. **HALL-3C-01 — La notificación de prueba no aparece:** inicialmente no se visualizaba en Windows. El desarrollador identificó la configuración de notificaciones de Windows como causa; tras corregirla confirmó presentación, contenido y silencio, y que el clic de prueba no abre Avisos. Se clasifica como incidencia de configuración del entorno, sin defecto de código demostrado; **resuelta**.

## Resultados automatizados

La última ejecución de fortalecimiento registró 193 pruebas: 165 anteriores a 3C, 9 iniciales y 19 adicionales; 193 aprobadas, 0 fallidas y 0 omitidas. Sus dobles no equivalen a una integración React Strict Mode real ni a una prueba en navegador. Queda pendiente la cobertura automatizada adicional de carreras, plazos, callbacks de Avisos, cambios externos de permiso e integración de sesión identificada en el informe de fortalecimiento.

## Registro manual provisional proporcionado

Chrome en Windows; resultados comunicados por el desarrollador:

| ID  | Comprobación                              | Resultado |
| --- | ----------------------------------------- | --------- |
| A01 | Diseño de Preferencias                    | Correcto  |
| A02 | Conservación de los controles de sonido   | Correcto  |
| A03 | Solicitud explícita de permiso            | Correcto  |
| A04 | Presentación de la notificación de prueba | Correcto  |
| A05 | Contenido de la notificación              | Correcto  |
| A06 | Notificación silenciosa                   | Correcto  |
| A07 | Contador de Avisos sin cambios            | Correcto  |
| A08 | Clic sin apertura de Avisos               | Correcto  |
| A09 | Pulsaciones consecutivas                  | Correcto  |
| A10 | Cierre por tiempo                         | Correcto  |
| A11 | Permiso denegado                          | Correcto  |
| A12 | Recuperación del permiso                  | Pendiente |
| A13 | Permiso no solicitado                     | Pendiente |
| A14 | Independencia respecto al sonido          | Pendiente |
| A15 | Logout con notificación activa            | Pendiente |

Registro provisional: 15 comprobaciones, 11 correctas, 0 incorrectas finales y 4 pendientes; cobertura 73,33 % y aprobación de las ejecutadas 100 %. Estos porcentajes no describen la matriz oficial.

## Correspondencia y resultados oficiales

Los casos oficiales se definieron para **Chrome y Edge**. La evidencia de Chrome cubre íntegramente CP-NAT01 ← A01, CP-NAT08 ← A04, CP-NAT09 ← A05, CP-NAT11 ← A09 y CP-NAT12 ← A08. Para CP-NAT02 ← A02, CP-NAT04 ← A03, CP-NAT05 ← A04, CP-NAT06 ← A11, CP-NAT10 ← A06 y CP-NAT13 ← A10 la evidencia es parcial: no se confirmó todo el procedimiento o sus precondiciones; en particular, A10 no indica el tiempo observado. A07 no tiene un caso oficial equivalente que pruebe todas sus condiciones. A12–A15 permanecen pendientes.

En consecuencia, **Chrome: 5 de 50 casos cubiertos, 10 %; Edge: 0 de 50, 0 %.** Como cada caso oficial requiere ambos navegadores, el resultado integral de la matriz es **0 correctos, 0 incorrectos, 50 pendientes; cobertura integral 0 %**. La aprobación integral sobre casos terminados no es calculable porque no hay casos completados en ambos navegadores. No se marca como incorrecto ningún caso sin ejecutar.

## Matriz oficial de pruebas manuales

Todos los estados generales permanecen pendientes. El estado de Chrome indicado como «Correcto» se refiere solo al procedimiento de ese navegador; Edge continúa pendiente. Cada caso conserva su referencia al grupo preliminar de ocho casos.

### A. Interfaz y prueba sin modelo

| ID       | Escenario                  | Precondición                  | Procedimiento                   | Resultado esperado                                    | Modelo | Chrome    | Edge      | Estado integral | Origen / observación                                                              |
| -------- | -------------------------- | ----------------------------- | ------------------------------- | ----------------------------------------------------- | ------ | --------- | --------- | --------------- | --------------------------------------------------------------------------------- |
| CP-NAT01 | Apariencia de Preferencias | Sesión vigente                | Abrir Preferencias              | Conserva diseño y muestra avisos                      | No     | Correcto  | Pendiente | Pendiente       | Preliminar 01; A01                                                                |
| CP-NAT02 | Controles de sonido        | Preferencias abierta          | Revisar y probar sonido         | Controles conservados y prueba funciona               | No     | Pendiente | Pendiente | Pendiente       | Preliminar 01; A02 parcial: no consta la prueba sonora                            |
| CP-NAT03 | Permiso no solicitado      | Permiso default               | Abrir Preferencias              | Se ofrece activar permiso                             | No     | Pendiente | Pendiente | Pendiente       | Preliminar 01; A13 pendiente                                                      |
| CP-NAT04 | Solicitud explícita        | Permiso default               | Pulsar activar y permitir       | Prompt solo tras interacción explícita                | No     | Pendiente | Pendiente | Pendiente       | Preliminar 01; A03 parcial: no consta estado inicial default                      |
| CP-NAT05 | Permiso concedido          | Permiso granted               | Abrir Preferencias              | Se informa permiso concedido                          | No     | Pendiente | Pendiente | Pendiente       | Preliminar 01; A04 parcial: presentación de prueba sin confirmar texto del estado |
| CP-NAT06 | Permiso denegado           | Permiso denied                | Abrir Preferencias              | Se orienta a configuración del sitio                  | No     | Pendiente | Pendiente | Pendiente       | Preliminar 01; A11 parcial: no consta orientación específica                      |
| CP-NAT07 | Cambio externo de permiso  | Preferencias abierta          | Cambiar permiso y regresar      | Estado se actualiza al foco o visibilidad             | No     | Pendiente | Pendiente | Pendiente       | Preliminar 01; A12 pendiente                                                      |
| CP-NAT08 | Prueba manual              | Permiso concedido             | Pulsar Probar notificación      | Se solicita prueba                                    | No     | Correcto  | Pendiente | Pendiente       | Preliminar 01; A04                                                                |
| CP-NAT09 | Texto de prueba            | Permiso concedido             | Examinar notificación de prueba | El texto identifica la prueba                         | No     | Correcto  | Pendiente | Pendiente       | Preliminar 02; A05                                                                |
| CP-NAT10 | Silencio de prueba         | Sonido del sistema habilitado | Solicitar prueba y observar     | Se solicita silenciosa; verificar comportamiento real | No     | Pendiente | Pendiente | Pendiente       | Preliminar 02; A06 parcial: no consta precondición de sonido del sistema          |
| CP-NAT11 | Pulsaciones repetidas      | Permiso concedido             | Pulsar prueba varias veces      | Sin acumulación excesiva                              | No     | Correcto  | Pendiente | Pendiente       | Preliminar 02; A09                                                                |
| CP-NAT12 | Clic de prueba             | Prueba visible                | Pulsar notificación de prueba   | No abre Avisos                                        | No     | Correcto  | Pendiente | Pendiente       | Preliminar 02; A08                                                                |
| CP-NAT13 | Cierre de prueba           | Prueba visible                | Esperar al menos 30 segundos    | Se solicita cierre; el sistema puede variar           | No     | Pendiente | Pendiente | Pendiente       | Preliminar 02; A10 parcial: tiempo exacto no informado                            |
| CP-NAT14 | Logout con prueba          | Prueba activa                 | Cerrar sesión                   | Se solicita cierre y no actúa después                 | No     | Pendiente | Pendiente | Pendiente       | Preliminar 07; A15 pendiente                                                      |

### B. Notificaciones operativas

| ID       | Escenario                  | Precondición                           | Procedimiento                         | Resultado esperado                              | Modelo | Chrome    | Edge      | Estado integral | Origen / observación                                   |
| -------- | -------------------------- | -------------------------------------- | ------------------------------------- | ----------------------------------------------- | ------ | --------- | --------- | --------------- | ------------------------------------------------------ |
| CP-NAT15 | Inicio silencioso          | Modelo y sesión preparados             | Abrir aplicación y esperar línea base | No alerta histórica                             | Sí     | Pendiente | Pendiente | Pendiente       | Preliminar 08; Sin evidencia                           |
| CP-NAT16 | Aplicación visible         | Pestaña de cuenta visible              | Generar incidencia nueva autorizada   | Sin notificación nativa operativa               | Sí     | Pendiente | Pendiente | Pendiente       | Preliminar 05; Sin evidencia                           |
| CP-NAT17 | Aplicación oculta          | Todas las pestañas de cuenta ocultas   | Generar incidencia nueva              | Se intenta alerta genérica                      | Sí     | Pendiente | Pendiente | Pendiente       | Preliminar 05; Sin evidencia                           |
| CP-NAT18 | Sonido activado            | Permiso concedido y sonido activo      | Generar incidencia                    | Sonido y notificación operan independientemente | Sí     | Pendiente | Pendiente | Pendiente       | Preliminar 08; A14 pendiente                           |
| CP-NAT19 | Sonido desactivado         | Permiso concedido y sonido desactivado | Generar incidencia                    | Sin audio de 3B; notificación elegible          | Sí     | Pendiente | Pendiente | Pendiente       | Preliminar 08; A14 pendiente                           |
| CP-NAT20 | Permiso denegado operativo | Permiso denied                         | Generar incidencia                    | Sin alerta nativa                               | Sí     | Pendiente | Pendiente | Pendiente       | Preliminar 01; A11 solo cubre permiso en prueba manual |
| CP-NAT21 | Lote múltiple              | Varias incidencias en mismo lote       | Generar lote autorizado               | Una alerta genérica sin cantidades              | Sí     | Pendiente | Pendiente | Pendiente       | Preliminar 08; Sin evidencia                           |
| CP-NAT22 | Reemplazo operativo        | Alerta previa abierta                  | Generar nuevo lote                    | Se solicita sustitución                         | Sí     | Pendiente | Pendiente | Pendiente       | Preliminar 08; Sin evidencia                           |
| CP-NAT23 | Confirmación               | Incidencia existente                   | Confirmar sin generar nueva           | Sin efecto de incidencia nueva por confirmación | Sí     | Pendiente | Pendiente | Pendiente       | Preliminar 08; Sin evidencia                           |
| CP-NAT24 | Descarte                   | Incidencia existente                   | Descartar sin generar nueva           | Sin efecto de incidencia nueva por descarte     | Sí     | Pendiente | Pendiente | Pendiente       | Preliminar 08; Sin evidencia                           |
| CP-NAT25 | Corrección                 | Incidencia decidida                    | Corregir sin generar nueva            | Sin efecto de incidencia nueva por corrección   | Sí     | Pendiente | Pendiente | Pendiente       | Preliminar 08; Sin evidencia                           |
| CP-NAT26 | Sin retrospectiva          | Permiso previamente denegado           | Generar lote y conceder después       | No se reproduce el lote descartado              | Sí     | Pendiente | Pendiente | Pendiente       | Preliminar 01; Sin evidencia                           |

### C. Coordinación entre pestañas

| ID       | Escenario               | Precondición                       | Procedimiento                                          | Resultado esperado                                | Modelo | Chrome    | Edge      | Estado integral | Origen / observación         |
| -------- | ----------------------- | ---------------------------------- | ------------------------------------------------------ | ------------------------------------------------- | ------ | --------- | --------- | --------------- | ---------------------------- |
| CP-NAT27 | Dos pestañas ocultas    | Misma cuenta en dos pestañas       | Ocultar ambas y generar incidencia                     | Como máximo un intento por lote reclamado         | Sí     | Pendiente | Pendiente | Pendiente       | Preliminar 05; Sin evidencia |
| CP-NAT28 | Otra pestaña visible    | Misma cuenta en dos pestañas       | Mantener una visible y generar incidencia              | Sin notificación nativa operativa                 | Sí     | Pendiente | Pendiente | Pendiente       | Preliminar 05; Sin evidencia |
| CP-NAT29 | Dos ventanas            | Misma cuenta en ventanas separadas | Mantener una visible y generar incidencia              | Sin notificación nativa operativa                 | Sí     | Pendiente | Pendiente | Pendiente       | Preliminar 05; Sin evidencia |
| CP-NAT30 | Otra cuenta visible     | Cuentas distintas en ventanas      | Ocultar cuenta receptora; dejar otra visible y generar | Otra cuenta no bloquea por sí sola                | Sí     | Pendiente | Pendiente | Pendiente       | Preliminar 05; Sin evidencia |
| CP-NAT31 | Cierre abrupto          | Dos participantes de misma cuenta  | Cerrar abruptamente uno y generar lote posterior       | Recuperación tras liberación del bloqueo          | Sí     | Pendiente | Pendiente | Pendiente       | Preliminar 06; Sin evidencia |
| CP-NAT32 | Participante suspendido | Misma cuenta en dos pestañas       | Suspender participante y generar lote                  | Sin respuesta se omite alerta                     | Sí     | Pendiente | Pendiente | Pendiente       | Preliminar 06; Sin evidencia |
| CP-NAT33 | Recuperar presencia     | Participante suspendido            | Restaurar y generar lote futuro                        | Participación recupera o se mantiene conservadora | Sí     | Pendiente | Pendiente | Pendiente       | Preliminar 06; Sin evidencia |
| CP-NAT34 | Visibilidad rápida      | Varias ventanas                    | Cambiar visibilidad durante generación                 | Observar y registrar carreras residuales          | Sí     | Pendiente | Pendiente | Pendiente       | Preliminar 06; Sin evidencia |

### D. Interacción y ciclo de vida

| ID       | Escenario            | Precondición                           | Procedimiento                          | Resultado esperado                             | Modelo | Chrome    | Edge      | Estado integral | Origen / observación         |
| -------- | -------------------- | -------------------------------------- | -------------------------------------- | ---------------------------------------------- | ------ | --------- | --------- | --------------- | ---------------------------- |
| CP-NAT35 | Clic desde Tablero   | Alerta vigente; Tablero sin diálogos   | Pulsar alerta                          | Intentar foco y abrir Avisos                   | Sí     | Pendiente | Pendiente | Pendiente       | Preliminar 04; Sin evidencia |
| CP-NAT36 | Clic desde Historial | Alerta vigente; Historial sin diálogos | Pulsar alerta                          | Intentar foco y abrir Avisos                   | Sí     | Pendiente | Pendiente | Pendiente       | Preliminar 04; Sin evidencia |
| CP-NAT37 | Clic desde Centro    | Alerta vigente; ruta de Centro         | Pulsar alerta                          | Intentar foco sin abrir Avisos                 | Sí     | Pendiente | Pendiente | Pendiente       | Preliminar 04; Sin evidencia |
| CP-NAT38 | Avisos abierto       | Alerta vigente y Avisos abierto        | Pulsar alerta                          | Sin apertura redundante                        | Sí     | Pendiente | Pendiente | Pendiente       | Preliminar 04; Sin evidencia |
| CP-NAT39 | Otro diálogo         | Alerta vigente y Preferencias abierta  | Pulsar alerta                          | No sustituye diálogo                           | Sí     | Pendiente | Pendiente | Pendiente       | Preliminar 04; Sin evidencia |
| CP-NAT40 | Control editable     | Alerta vigente y campo editable activo | Pulsar alerta                          | No interrumpe edición                          | Sí     | Pendiente | Pendiente | Pendiente       | Preliminar 04; Sin evidencia |
| CP-NAT41 | Logout operativo     | Alerta vigente                         | Cerrar sesión y pulsar alerta antigua  | No abre Avisos                                 | Sí     | Pendiente | Pendiente | Pendiente       | Preliminar 07; Sin evidencia |
| CP-NAT42 | Cambio de cuenta     | Alerta de cuenta anterior              | Cambiar cuenta y pulsar alerta antigua | No actúa para sesión anterior                  | Sí     | Pendiente | Pendiente | Pendiente       | Preliminar 07; Sin evidencia |
| CP-NAT43 | Strict Mode          | Entorno de desarrollo autorizado       | Montar, desmontar y remontar           | Sin recursos ni efectos duplicados observables | No     | Pendiente | Pendiente | Pendiente       | Preliminar 07; Sin evidencia |

### E. Entorno real

| ID       | Escenario                 | Precondición                     | Procedimiento                                               | Resultado esperado                                              | Modelo | Chrome    | Edge      | Estado integral | Origen / observación                                          |
| -------- | ------------------------- | -------------------------------- | ----------------------------------------------------------- | --------------------------------------------------------------- | ------ | --------- | --------- | --------------- | ------------------------------------------------------------- |
| CP-NAT44 | Chrome en Windows         | Chrome y aplicación configurados | Ejecutar casos aplicables                                   | Registrar versión y resultados                                  | No     | Pendiente | Pendiente | Pendiente       | Preliminar 03; Ejecución parcial A01–A11                      |
| CP-NAT45 | Edge en Windows           | Edge y aplicación configurados   | Ejecutar casos aplicables                                   | Registrar versión y resultados                                  | No     | Pendiente | Pendiente | Pendiente       | Preliminar 03; Sin evidencia                                  |
| CP-NAT46 | Notificaciones de Windows | Permiso concedido                | Desactivar notificaciones del navegador en Windows y probar | No se promete presentación                                      | No     | Pendiente | Pendiente | Pendiente       | Preliminar 03; HALL-3C-01 no demuestra procedimiento completo |
| CP-NAT47 | No molestar               | Permiso concedido                | Activar No molestar y ejecutar prueba                       | Registrar presentación real sin asumir banner                   | No     | Pendiente | Pendiente | Pendiente       | Preliminar 03; Sin evidencia                                  |
| CP-NAT48 | Ventana minimizada        | Misma cuenta y permiso concedido | Minimizar ventanas y generar incidencia                     | Observar intento y comportamiento del sistema                   | Sí     | Pendiente | Pendiente | Pendiente       | Preliminar 06; Sin evidencia                                  |
| CP-NAT49 | Suspensión y restauración | Aplicación oculta                | Suspender y restaurar; generar lote futuro                  | Registrar recuperación y omisiones conservadoras                | Sí     | Pendiente | Pendiente | Pendiente       | Preliminar 06; Sin evidencia                                  |
| CP-NAT50 | Aplicación cerrada        | Todas las pestañas cerradas      | Generar incidencia y reabrir                                | Sin detección mientras estuvo cerrada ni reproducción histórica | Sí     | Pendiente | Pendiente | Pendiente       | Preliminar 06; Sin evidencia                                  |

## Pendientes y riesgos residuales

Permanecen pendientes por decisión del desarrollador la validación operativa con incidencias reales, coordinación real entre pestañas y ventanas, suspensión y restauración, integración React Strict Mode real, cobertura automatizada adicional, apertura de Avisos desde notificaciones operativas, validación manual de Edge y los demás casos oficiales sin evidencia suficiente.

No hay detección con todas las pestañas cerradas ni garantía absoluta de visibilidad, deduplicación, entrega, presentación o silencio en Windows. La suspensión puede impedir la ejecución; una reclamación de 3A puede perderse antes del efecto; la recuperación de bloqueos depende del navegador. No se garantiza coordinación entre perfiles, dispositivos o particiones. El permiso concedido no garantiza presentación ni observación.
