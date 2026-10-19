---
name: desarrollar-componente-compartido
description: Crea o extrae un componente, hook o utilidad reutilizable en src/shared/ de VecindApp Seguro. Úsala cuando algo ya se usa (o la tarea exige usarlo) en dos o más módulos, o cuando una necesidad concreta de diseño o accesibilidad requiere una pieza común. No la uses para piezas que solo necesita una pantalla.
---

# Desarrollar un componente compartido

## Fuentes

1. [AGENTS.md](../../../AGENTS.md) y [docs/estructura.md](../../../docs/estructura.md).
2. Los usos actuales: busca en `src/features/` el código que se repite.
3. Si es visual, el componente correspondiente en Figma (solo ese nodo; ver
   skill `implementar-pantalla-figma`).
4. Lo que ya exista en `src/shared/`. A fecha de ME-17 **la carpeta no
   existe**: créala con el primer componente compartido real.

## Procedimiento

1. Justifica la extracción: cita los dos o más usos reales o la necesidad
   concreta. Si no puedes, deja el código en su módulo.
2. Diseña la interfaz mínima que cubren los usos actuales: props tipadas,
   nombres claros, sin opciones especulativas. Extiende atributos nativos
   (`ComponentProps<'button'>`) cuando envuelvas un elemento HTML.
3. Ubica el archivo en `src/shared/` (subcarpeta `components/` o `hooks/`
   cuando haya más de un archivo de ese tipo). Export nombrado,
   `PascalCase.tsx` o `useAlgo.ts`.
4. Sustituye los usos existentes por la pieza compartida en el mismo cambio.
5. Estilo con utilidades de Tailwind y tokens de `@theme` si existen; no
   inventes colores.

## Restricciones

- Sin abstracciones prematuras: nada de componentes “genéricos” sin usos.
- `src/shared/` no importa de `src/features/`.
- Sin lógica de negocio ni llamadas a la API dentro de componentes
  compartidos de presentación.
- No añadas librerías de componentes sin una necesidad concreta aprobada.

## Verificaciones

- `npm run check` sin errores.
- Accesibilidad: elemento nativo correcto (`button`, `a`, `input`…),
  operable con teclado, foco visible, nombre accesible, `aria-*` solo cuando
  el HTML no basta.
- Revisa visualmente cada uso sustituido; declara pendiente si no hay
  navegador.

## Criterio de finalización

La pieza vive en `src/shared/`, todos los usos la emplean, su interfaz cubre
exactamente esos usos, es accesible y pasa `npm run check`.
