# Reglas del producto

Contexto obligatorio para cualquier desarrollo futuro de la web de VecindApp
Seguro. **Ninguna de estas reglas está implementada todavía**: describen cómo
debe comportarse la aplicación cuando se construya cada funcionalidad.

## Propósito

La web es una herramienta operativa para revisar incidencias, su evidencia y su
contexto. El backend y el modelo viven en un repositorio Python independiente;
esta web solo consume su API.

## Disposición prevista

Tres zonas: **cola** de incidencias, **evidencia** y **contexto del caso**. La
disposición se adapta a cada tamaño de pantalla según el diseño de Figma (no se
asume que las tres zonas quepan siempre a la vez).

## Estados y decisiones

- Detección automática, decisión de autoridad, entrega del aviso y lectura del
  aviso son **estados diferentes**. No se fusionan en la interfaz ni en los
  tipos.
- Solo una **autoridad autorizada** puede confirmar o descartar incidencias.
- El **negocio** no puede confirmar, descartar ni resolver eventos.
- Ocultar o deshabilitar controles en la interfaz **no reemplaza** la
  autorización del backend. La web nunca es la barrera de seguridad.
- “Entendido” registra la **lectura** de un aviso, no una decisión sobre el
  evento.
- Los reintentos de entrega de avisos no deben repetir una decisión ya
  guardada.

## Respuestas del servidor

- No mostrar éxito ni retirar un caso de pendientes antes de recibir una
  respuesta válida del servidor (sin actualizaciones optimistas en decisiones).
- Las decisiones requieren conexión: sin red, la acción no se ofrece como
  disponible ni se encola en silencio.
- Los estados de carga, error, desconexión y concurrencia (p. ej. otro usuario
  ya decidió el caso) deben reflejar información real recibida, nunca
  supuestos.

## Evidencia

- Las evidencias requieren acceso autorizado. No se deben asumir URLs públicas
  ni construir URLs a mano: se usan las que entregue la API según su contrato.

## Diseño

- Referencia: [Figma — Proyecto ME](https://www.figma.com/design/OMYP2CdUHAkNRiLGiaMTlV/Proyecto-ME).
- Figma describe la experiencia visual y sus estados, pero **no demuestra que
  una integración esté construida**.
- Consulta solo los nodos necesarios para la actividad en curso; no recorras el
  archivo completo.
