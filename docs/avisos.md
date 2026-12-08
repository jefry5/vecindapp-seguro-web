# Avisos de autoridad

El gestor de avisos pertenece a la revisión de sesión validada. Se suscribe a los cambios de sesión y cancela sus solicitudes cuando cambia la revisión, incluso antes de que React desmonte el componente. Antes de cada solicitud y después de cada respuesta comprueba la revisión y la cancelación. No guarda credenciales ni avisos en almacenamiento del navegador. El backend y la política de autenticación no se modifican.

## Sondeo y lectura

El intervalo es de 30 segundos. Con el diálogo cerrado, cada actualización consulta únicamente el contador; los avisos cargados permanecen en memoria y se consideran potencialmente desactualizados. Al abrir o recuperar la conexión se actualiza según la visibilidad. Cerrar el diálogo cancela las consultas de listado y paginación, pero no un reconocimiento individual pendiente.

Con el diálogo abierto, cada actualización inicia como máximo una consulta de primera página, una página adicional para recuperar un desplazamiento de cabecera y un detalle de un aviso antiguo. El detalle no bloquea la publicación de la cabecera ni el contador. La reconciliación de avisos antiguos es rotativa, una fila por actualización: con N filas antiguas y sin fallos, el recorrido tarda aproximadamente N intervalos, y puede tardar más si el listado cambia o hay errores. Mientras existan filas antiguas se advierte que pueden estar desactualizadas. La navegación y «Cargar más» son acciones independientes del presupuesto de sondeo.

Si llegan más avisos nuevos que los que caben en la primera página, se conserva la información cargada y se advierte que hay un hueco pendiente. Se recupera hasta una página del hueco por actualización; los desplazamientos posteriores se mantienen pendientes también. Si llegan avisos continuamente más deprisa de lo que se recuperan, la reconciliación puede retrasarse. No se descarga automáticamente todo el historial.

El contador consulta `kind=authority&unread=true&limit=10` y sigue cursores hasta diez identificadores distintos o el final. En el backend con configuración predeterminada basta una solicitud; si el servidor devuelve páginas parciales, pueden necesitarse más. Muestra `9+` desde diez y nunca lo presenta como un total exacto. La enumeración no es una instantánea transaccional. Ante errores conserva el último valor y señala que puede estar desactualizado; un valor aún no confirmado es distinto de cero.

El contador se coordina independientemente del listado. Al confirmar una lectura se invalida el resultado de cualquier conteo anterior y se solicita una nueva reconciliación sin esperar a la consulta del listado. No se usan decrementos locales como fuente definitiva.

Seleccionar un aviso sin leer inicia `PUT /me/notices/{eventId}/acknowledgment` y abre la incidencia sin esperar. Solo una respuesta válida confirma la lectura visual. Si falla, se informa y puede reintentarse. El reconocimiento corresponde a una cuenta y aviso, y no modifica la decisión de la incidencia.

## Paginación, errores y cancelación

«Cargar más» utiliza el cursor opaco de la respuesta, conserva las filas y elimina duplicados por evento. Se detectan repeticiones de cursores a lo largo de cada recorrido; si se detecta un ciclo, se muestra un error y se ofrece reiniciar la paginación sin borrar los resultados. Un fallo de red permite reintentar el mismo cursor. La recuperación de cabecera y la enumeración del contador también detectan ciclos.

Los detalles antiguos se solicitan individualmente, con un máximo de uno por actualización, sin grupos de promesas hermanas. Un fallo no descarta la primera página ni las demás filas. Cada solicitud conserva su controlador hasta terminar; la cancelación esperada no se presenta como fallo. El reconocimiento dispone de un controlador separado.

La validación de fecha conserva `Date.parse`: el backend declara `datetime`, pero no se ha establecido aquí una gramática completa de serialización que permita endurecerla sin riesgo de rechazar formatos válidos. Esta validación no demuestra cumplimiento estricto de RFC 3339.

## Pruebas

`node --test tests/avisos.test.mjs tests/session.test.mjs` usa respuestas y sesiones ficticias. Comprueba, entre otros casos, cambios de revisión entre solicitudes, presupuesto de sondeo, conteos concurrentes, ciclos de cursor y cancelación. No demuestra persistencia real en el backend ni reemplaza las pruebas interactivas en navegador.
