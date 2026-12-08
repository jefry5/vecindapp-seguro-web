# FUN-016: corrección de decisiones

La autoridad puede devolver a pendiente una incidencia confirmada o descartada desde su detalle en el Centro. El diálogo solicita confirmación y un motivo obligatorio, recortado y de 1 a 1000 puntos de código Unicode. El servidor conserva la decisión anterior y registra la corrección en la actividad. Después se puede registrar una nueva decisión mediante el flujo existente.

La integración usa `POST /api/v1/events/{id}/corrections`, con `target_status: pending`, `reason`, `expected_version` e `Idempotency-Key`. La versión corresponde al detalle que se mostró al abrir el diálogo. Un cambio de versión invalida el diálogo. El servidor verifica rol, ámbito y versión; la web no limita la acción al autor original.

Cada intención tiene clave propia, motivo normalizado, incidencia, versión y revisión de sesión. El bloqueo en memoria impide un doble envío simultáneo. Una respuesta de red, 5xx o éxito inválido deja resultado incierto; la web consulta el detalle sin atribuir el cambio a una cuenta y conserva la intención para un reintento manual con igual clave y cuerpo. El tiempo de retención de la clave es configurable y desconocido para la web. Una respuesta idempotente puede ser histórica, por lo que una respuesta confirmada siempre va seguida de una consulta nueva. Si falla dicha consulta, se informa por separado y se exige volver a consultar.

Las intenciones solo viven en memoria: al recargar, salir del Centro o cambiar de sesión se pierden. No es posible recuperar la clave ni demostrar qué ocurrió; se debe consultar y revisar el estado antes de iniciar otra operación. El cierre o cancelación de la interfaz no revierte un POST ya enviado. La revisión de sesión y la selección protegen las respuestas tardías; los datos de otras pestañas no se sincronizan instantáneamente. El sistema existente de almacenamiento de sesiones no se modificó.

Las pruebas `tests/correction.test.mjs` usan respuestas simuladas y cubren elegibilidad, validación Unicode, cuerpo, respuesta, claves y errores de API. La suite existente también se ejecuta con `node --test tests/*.test.mjs`. Estas pruebas no verifican las carreras reales de FastAPI ni todas las interacciones React; los resultados manuales y los casos no evaluables se detallan en el cierre siguiente. Las pruebas automatizadas usan respuestas simuladas y no escriben en incidencias reales.

## Correcciones tras la auditoría focalizada

H-COR01: el mensaje de resultado incierto usa texto legible. H-COR02: un fallo del listado se muestra también con una incidencia abierta; mientras el listado no se actualice se identifica como desactualizado, sin mostrar sus contadores como vigentes. Su reconsulta solicita solo el listado y conserva el aviso hasta una respuesta válida. Si falla el detalle después del POST confirmado, se informa por separado y se exige consultarlo de nuevo. Los dos fallos pueden mostrarse a la vez sin volver a enviar la corrección.

H-COR03: si cambia la selección durante una corrección, el aviso de resultado utiliza el identificador de la incidencia original guardado en la intención. Los errores de la incidencia anterior no se mantienen como errores de la nueva selección.

OBS-07: la inspección encuentra una posible carrera entre la resolución inmediata de una segunda llamada bloqueada y el cierre del diálogo. No se ha demostrado mediante interacción real que pueda ocurrir con eventos de usuario; no se modificó ese flujo. La prueba manual de doble activación con respuesta diferida fue no evaluable; los demás resultados manuales figuran en el cierre siguiente. Las pruebas de clientes con respuestas simuladas no comprueban la coordinación completa de React ni la concurrencia real del backend.

La prueba de texto antes fallida vuelve a aprobar. Se añadieron dos pruebas de clientes simulados para diferenciar el POST confirmado de fallos o reintentos de lectura; no son pruebas de interacción de la pantalla. Las limitaciones de intención en memoria y retención efectiva de idempotencia descritas arriba continúan vigentes.

## Cierre de pruebas manuales

Resultados proporcionados por el usuario después de ejecutar las pruebas manuales. Se registran 28 casos: 22 correctos (uno con observación), ninguno incorrecto, 6 no evaluables y ninguno pendiente. Los casos no evaluables no se consideran aprobados.

| ID        | Escenario                       | Resultado                |
| --------- | ------------------------------- | ------------------------ |
| CP-MCOR01 | Visibilidad en confirmada       | Correcto                 |
| CP-MCOR02 | Visibilidad en descartada       | Correcto                 |
| CP-MCOR03 | Visibilidad en pendiente        | Correcto                 |
| CP-MCOR04 | Apertura y cancelación          | Correcto                 |
| CP-MCOR05 | Motivo obligatorio              | Correcto                 |
| CP-MCOR06 | Longitud del motivo             | Correcto                 |
| CP-MCOR07 | Teclado y accesibilidad         | Correcto con observación |
| CP-MCOR08 | Corrección de confirmada        | Correcto                 |
| CP-MCOR09 | Corrección de descartada        | Correcto                 |
| CP-MCOR10 | Trazabilidad                    | Correcto                 |
| CP-MCOR11 | Nueva confirmación              | Correcto                 |
| CP-MCOR12 | Nuevo descarte                  | Correcto                 |
| CP-MCOR13 | Listado y contadores aplicables | Correcto                 |
| CP-MCOR14 | Filtros activos                 | Correcto                 |
| CP-MCOR15 | Historial                       | Correcto                 |
| CP-MCOR16 | Corrección por otra autoridad   | Correcto                 |
| CP-MCOR17 | Doble envío — OBS-07            | No evaluable             |
| CP-MCOR18 | Conflicto entre autoridades     | Correcto                 |
| CP-MCOR19 | Resultado incierto — H-COR01    | No evaluable             |
| CP-MCOR20 | Fallo de listado — H-COR02      | No evaluable             |
| CP-MCOR21 | Fallo de detalle posterior      | No evaluable             |
| CP-MCOR22 | Cambio de incidencia — H-COR03  | Correcto                 |
| CP-MCOR23 | Cambio de sesión                | No evaluable             |
| CP-MCOR24 | Lectura o respuesta histórica   | No evaluable             |
| CP-MCOR25 | Decisiones ordinarias           | Correcto                 |
| CP-MCOR26 | Persistencia de sesión          | Correcto                 |
| CP-MCOR27 | Módulo de Avisos                | Correcto                 |
| CP-MCOR28 | Navegación general              | Correcto                 |

En CP-MCOR07 se observó que Tab puede llevar el foco al contenido detrás del diálogo. El usuario decidió conservar el comportamiento actual; el resultado no acredita accesibilidad completa.

H-COR01 quedó corregido y validado mediante renderizado estático automatizado, aunque CP-MCOR19 fue no evaluable. H-COR02 quedó corregido, pero la validación interactiva con fallo controlado fue no evaluable en CP-MCOR20. H-COR03 quedó corregido y validado manualmente en CP-MCOR22. OBS-07 sigue sin confirmarse y CP-MCOR17 fue no evaluable.

Se mantienen las limitaciones sobre pérdida de intenciones inciertas en memoria, retención efectiva de idempotencia desconocida para el frontend y diferencias entre pruebas simuladas y concurrencia real. La compilación presenta la advertencia preexistente de Vite para un paquete superior a 500 kB. El dictamen del asesor técnico comunicado para el cierre es **APTO PARA PUBLICACIÓN CON OBSERVACIONES**; la publicación requiere autorización independiente.
