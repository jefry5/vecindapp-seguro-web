---
name: implementar-pantalla-figma
description: Implementa o ajusta una pantalla o vista de VecindApp Seguro a partir de su diseño en Figma. Úsala cuando la tarea pida construir, maquetar o corregir visualmente una pantalla, o cuando se comparta un enlace de figma.com con node-id. No la uses para componentes aislados de src/shared/ (usa desarrollar-componente-compartido) ni para conectar datos (usa integrar-contrato-api).
---

# Implementar una pantalla desde Figma

## Fuentes

1. [AGENTS.md](../../../AGENTS.md) y [docs/producto.md](../../../docs/producto.md).
2. [docs/estructura.md](../../../docs/estructura.md) para decidir la ubicación.
3. El nodo de Figma indicado en la tarea, dentro de
   `https://www.figma.com/design/OMYP2CdUHAkNRiLGiaMTlV/Proyecto-ME`.
   Convierte `node-id=12-34` en `12:34`.
   - Si el agente tiene el servidor MCP de Figma: pide contexto de diseño y
     captura **solo de ese nodo** y de sus variantes de estado.
   - Si no lo tiene: pide al usuario el enlace del nodo o capturas. No
     reconstruyas la pantalla de memoria.
4. Código existente en `src/shared/` y en el módulo afectado.

## Procedimiento

1. Identifica la pantalla y sus estados en Figma: vacío, carga, error,
   desconexión, sin permisos, concurrencia y los tamaños de pantalla
   disponibles. Si un estado no está diseñado, pregúntalo; no lo inventes.
2. Revisa qué existe ya y reutilízalo antes de crear nada.
3. Ubica la pantalla en `src/features/<modulo>/` y añade la ruta en
   `src/app/App.tsx` solo si la tarea la define.
4. Si la actividad incluye tokens de diseño (colores, tipografía), defínelos
   en `@theme` de `src/styles/global.css` con los valores de Figma; no
   inventes valores.
5. Maqueta con HTML semántico y utilidades de Tailwind, mobile-first,
   siguiendo los puntos de ruptura del diseño.
6. Si la pantalla necesita datos y el endpoint no está integrado, no crees
   clientes ni respuestas inventadas. Deja la pantalla con props tipadas o
   usa un mock **solo** si la actividad lo autoriza (ver AGENTS.md).

## Restricciones

- No recorras todo el archivo de Figma: solo los nodos necesarios.
- Figma no prueba que una integración exista; no muestres datos como reales.
- No dupliques componentes que ya existen; no extraigas a `src/shared/` algo
  que solo usa esta pantalla.
- No añadas librerías de UI, iconos o animación sin una necesidad concreta.
- Respeta las reglas del producto: sin éxito antes de la respuesta del
  servidor, controles de decisión solo para autoridades (y aun así, el backend
  autoriza).

## Verificaciones

- `npm run check` sin errores.
- `npm run dev` y revisión en navegador a anchura de móvil, tableta y
  escritorio, comparada con la captura de Figma.
- Teclado: todo alcanzable con Tab, orden lógico, foco visible.
- Cada control con etiqueta; estados anunciables (`role="status"` /
  `role="alert"`).
- Consola del navegador sin errores ni advertencias nuevas.

Si no dispones de navegador, declara la revisión visual como pendiente.

## Criterio de finalización

La pantalla coincide con los nodos consultados en todos los estados y tamaños
diseñados, es accesible con teclado, pasa `npm run check` y el resumen indica
qué nodos se consultaron y qué quedó pendiente.
