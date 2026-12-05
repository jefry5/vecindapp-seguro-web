# Tablero: etapa 4A

El tablero consulta el resumen y la primera pagina de incidencias pendientes del ambito autorizado, sin escrituras. EVT-LIST (`GET /api/v1/events?review_status=pending&include_summary=true`) aporta `summary.pending_count`, el orden y la vista previa de cuatro resultados. Se rechaza un resumen ausente o invalido. EVT-GET (`GET /api/v1/events/{id}`) aporta el punto del negocio asociado; no se consultan paginas adicionales.

## Actualizacion y errores

El montaje consulta inmediatamente. Un temporizador de 30 segundos consulta solo con la pestana visible. Al recuperar visibilidad o foco se consulta si pasaron 30 segundos desde el ultimo intento; foco y visibilidad comparten el mismo control de solicitudes principales. El boton inicia una consulta principal y fuerza una nueva lectura geografica, aun si hay detalles en curso. Solo se evita el solapamiento de consultas principales; una consulta geografica pendiente no impide la siguiente consulta principal. La limpieza cancela solicitudes y elimina temporizador y listeners.

El listado valido se publica antes de completar los detalles. La hora indica la ultima respuesta principal valida recibida en esta sesion, no la modificacion de los registros ni la frescura geografica. Un error inicial deja el contador sin valor; un error posterior conserva los datos anteriores e informa que pueden estar desactualizados. La informacion geografica distingue carga, coordenadas ausentes o invalidas, detalles fallidos y cambios de estado o version. El servidor aplica los permisos y el ambito. El cliente HTTP central gestiona la sesion y los errores de autenticacion. La revision de sesion, cancelacion y generacion impiden publicar resultados obsoletos; la cache vive exclusivamente en memoria durante el montaje y se elimina al desmontar o cambiar de sesion.

Como maximo hay cuatro detalles simultaneos, incluso entre renovaciones y montajes sucesivos: una solicitud cancelada conserva su cupo hasta que su promesa termina. Los resultados validos se reutilizan hasta cinco minutos cuando coinciden identificador, version y negocio; se descartan al salir de la pagina o cambiar estos datos. Las solicitudes en curso compatibles se conservan entre consultas periodicas. Si una actualizacion manual encuentra una solicitud compatible ya iniciada, programa otra lectura al terminar; si aun esta en cola, esta lectura pendiente satisface la renovacion manual. No se cachean fallos ni inconsistencias. La version de incidencia no garantiza detectar cambios de coordenadas del negocio: el limite temporal reduce, pero no elimina, la antiguedad. Durante una renovacion geografica se pueden mostrar resultados anteriores identificados por el estado de consulta. Si detalle y listado tienen estado o version diferente, no se muestra el marcador y se informa como cambio detectado.

Las coordenadas corresponden a los negocios asociados. El mapa muestra un mensaje breve cuando hay paginas adicionales o cuando no se pueden mostrar algunas incidencias. La clasificacion detallada se conserva internamente; las cantidades tecnicas no se presentan en el tablero. Es una fotografia parcial: las consultas no son atomicas y no se clasifican las incidencias fuera de la pagina. La actualizacion es periodica, no en tiempo real.

RT-02 se debia a que un unico bloqueo permanecia activo hasta finalizar todos los detalles. Ahora el controlador libera la consulta principal al terminar su propia respuesta y reconcilia por separado las tareas geograficas de la pagina vigente. Los detalles de incidencias retiradas o incompatibles se cancelan, sus respuestas se descartan y no se publican marcadores anteriores. El listado y los detalles no son una instantanea atomica. Si una peticion geografica nunca termina ni responde a la cancelacion, conserva su cupo: esto protege el limite de concurrencia, pero puede retrasar el mapa; no bloquea el listado.

## Evaluacion de LIVE-SYNC

La implementacion de `GET /api/v1/sync/changes` requiere sesion y filtra por negocios visibles o eventos con aviso al receptor. Devuelve `event_id`, `version` y `kind`: `event_created`, `review_updated` y `evidence_updated` son valores del contrato. En el codigo inspeccionado se registran creacion y cambios de revision tanto de decisiones como de correcciones; no se encontro emision de `evidence_updated` ni garantia de registro de todas las modificaciones de incidencia o de coordenadas del negocio. Sin cursor comienza en secuencia cero y puede recorrer todo el historial; pagina en orden ascendente hasta `page_size_max`, entrega siempre `next_cursor` y no indica explicitamente si hay mas paginas. La implementacion actual no purga el registro y siempre devuelve `resync_required=false`; conceptualmente un true exigiria reconstruir el estado completo, pero no hay una politica efectiva de expiracion implementada. El endpoint no devuelve el resumen ni los detalles. No se encontro consumidor web reutilizable.

Un futuro piloto podria obtener un listado inicial y un cursor seguro, avanzar paginas del registro y reconsultar el listado ante cambios relevantes, con respaldo periodico y reconstruccion si se requiere. Antes necesita resolver la ventana entre listado y cursor, el costo del historial inicial, los cambios no registrados, los cambios de ambito y coordenadas, la paginacion y las condiciones de resincronizacion. No se integra aqui: agregar sondeos sin garantias podria aumentar solicitudes y no sustituye el listado de resumen.

## Alcance funcional consolidado

La implementación conserva el contador agregado del servidor, las cuatro incidencias más urgentes, la navegación al detalle y los accesos existentes. El listado y el mapa tienen carga y programación independientes. La actualización manual y la periódica, el control de pestaña oculta, visibilidad y foco, y la hora de la última consulta principal válida funcionan conforme al flujo descrito arriba. Se distinguen errores y estados vacíos, se conservan datos anteriores ante fallos temporales y se validan las coordenadas.

La reconciliación de la página permite reflejar nuevas incidencias, cambios y salidas de pendientes tras confirmaciones, descartes o correcciones al consultar nuevamente. Se conserva el control de concurrencia, la caché limitada, la renovación manual, la cancelación y la protección de sesión y respuestas tardías. Se eliminaron los dos bloques técnicos de la presentación habitual. Implementación y validación manual son conceptos distintos: los escenarios no evaluables se indican expresamente a continuación.

## Resultados manuales comunicados por integración

El responsable de integración proporcionó los siguientes resultados; no se repitieron durante este cierre:

| ID   | Escenario                             | Resultado                |
| ---- | ------------------------------------- | ------------------------ |
| CP01 | Acceso al tablero                     | Correcto                 |
| CP02 | Contador de pendientes                | Correcto                 |
| CP03 | Incidencias más urgentes              | Correcto                 |
| CP04 | Navegación desde una incidencia       | Correcto                 |
| CP05 | Navegación desde el mapa              | Correcto                 |
| CP06 | Eliminación de textos técnicos        | Correcto                 |
| CP07 | Última actualización                  | Correcto                 |
| CP08 | Actualización manual                  | Correcto                 |
| CP09 | Actualización automática              | Correcto                 |
| CP10 | Actualizaciones sucesivas             | Correcto                 |
| CP11 | Pestaña oculta                        | Correcto                 |
| CP12 | Recuperación de visibilidad           | Correcto                 |
| CP13 | Recuperación rápida del foco          | Correcto                 |
| CP14 | Error de actualización principal      | Correcto                 |
| CP15 | Recuperación de conexión              | Correcto                 |
| CP16 | Ausencia de pendientes                | No evaluable             |
| CP17 | Cobertura de varias páginas           | No evaluable             |
| CP18 | Incidencia sin coordenadas            | No evaluable             |
| CP19 | Fallo de detalles geográficos         | No evaluable             |
| CP20 | Carga independiente del listado       | No evaluable             |
| CP21 | Regresión RT-02                       | No evaluable             |
| CP22 | Actualización manual con mapa ocupado | Correcto                 |
| CP23 | Límite de concurrencia geográfica     | No evaluable             |
| CP24 | Desmontaje del tablero                | No evaluable             |
| CP25 | Regreso al tablero                    | Correcto con observación |
| CP26 | Cierre de sesión durante consultas    | No evaluable             |
| CP27 | Aislamiento entre cuentas             | No evaluable             |
| CP28 | Incidencia confirmada                 | Correcto                 |
| CP29 | Incidencia descartada                 | Correcto                 |
| CP30 | Corrección de decisión                | Correcto                 |

En total son 30 casos: 20 correctos, incluido CP25 con observación; cero incorrectos; 10 no evaluables; y cero pendientes en el registro recibido. Los no evaluables no cuentan como aprobados. La aprobación entre casos evaluados es 100 % y la cobertura manual efectiva es 66,67 %.

Para CP25 se comunicó un registro de DevTools con cuatro detalles geográficos, tres consultas de pendientes y tres consultas independientes de Avisos con HTTP 200; las consultas principales tardaron 1,11 s, 1,17 s y 1,18 s, sin errores en el registro compartido. Es compatible con el ciclo previsto y se considera junto con CP09 y CP10, pero no contiene marcas de inicio suficientes para medir el intervalo exacto ni descartar categóricamente temporizadores duplicados.

## Pruebas automatizadas y validación técnica

La suite completa ejecutada en este cierre obtuvo 96 aprobadas y ninguna fallida: sesiones 30, Avisos 34, corrección de decisiones 16 y tablero 16. Las pruebas del tablero incluyen clasificación y el controlador utilizado por el hook con promesas controladas. No equivalen a pruebas completas de interacción React en navegador. En particular, CP21 no se aprobó manualmente: la prueba específica con un detalle retenido más de 30 segundos no pudo realizarse. La corrección de RT-02 está respaldada por las pruebas ejecutables del controlador, no por esa prueba manual.

En el cierre pasaron ESLint, TypeScript, la compilación, Prettier de los cuatro archivos de la etapa y `git diff --check`. La compilación conservó la advertencia conocida de Vite por tamaño del paquete. No se ejecutó el chequeo global de Prettier en este cierre; el fallo previamente reportado de `src/styles/global.css` permanece sin corregir.

## Observaciones de cierre

- **OBS-4A-01:** Los dos bloques técnicos se eliminaron; CP06 se comunicó como correcto.
- **OBS-4A-02:** La cobertura automatizada del controlador se amplió; persiste la limitación de interacción React directa.
- **OBS-4A-03:** RT-02 está corregido y respaldado por pruebas automatizadas; CP21 permanece no evaluable.
- **OBS-4A-04:** El mapa cubre la primera página; la ampliación corresponde a la Etapa 4B.
- **OBS-4A-05:** Las coordenadas corresponden al negocio asociado y no necesariamente al lugar exacto de la incidencia.
- **OBS-4A-06:** Listado y detalles no son una instantánea atómica.
- **OBS-4A-07:** La información geográfica compatible puede reutilizarse durante cinco minutos.
- **OBS-4A-08:** Una operación geográfica que no finalice puede retener un cupo, sin bloquear el listado principal.
- **OBS-4A-09:** Los diez casos no evaluables conservan esa clasificación; quedan riesgos residuales de ciclo de vida, cancelación y aislamiento de sesión.
- **OBS-4A-10:** CP25 es correcto con la observación sobre la insuficiencia de marcas temporales del registro.
- **OBS-4A-11:** Permanecen la advertencia de Vite por paquete mayor de 500 kB y el fallo global de Prettier en `src/styles/global.css`.
