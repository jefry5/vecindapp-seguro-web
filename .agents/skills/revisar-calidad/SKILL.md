---
name: revisar-calidad
description: Revisa la calidad de los cambios de VecindApp Seguro antes de crear un commit. Úsala siempre antes de `git commit`, o cuando se pida revisar, validar o preparar un cambio para entrega.
---

# Revisar calidad antes de un commit

## Fuentes

1. [AGENTS.md](../../../AGENTS.md) (comandos, convenciones y commits).
2. `git status` y `git diff` (incluido `git diff --staged`).
3. La descripción de la actividad (ME-ID) para comprobar el alcance.

## Procedimiento

1. **Alcance.** Revisa `git status` y el diff completo. Todo cambio debe
   pertenecer a la actividad. Cambios ajenos se dejan sin preparar
   (`git add <archivos>` explícito; evita `git add -A` si hay ruido).
2. **Archivos prohibidos.** Comprueba que no se incluyen `node_modules/`,
   `dist/`, `*.tsbuildinfo`, `.env` ni `.env.*` (salvo `.env.example`), ni
   archivos de editor o sistema.
3. **Secretos.** Busca en el diff tokens, claves, contraseñas o URLs con
   credenciales:
   `git diff --staged | grep -inE "secret|token|password|api[_-]?key|bearer"`.
   Recuerda que todo `VITE_*` es público.
4. **Comprobaciones.** Ejecuta `npm run check` (lint, tipos, formato y
   compilación). Si falla el formato, `npm run format` y revisa el resultado.
   Si cambiaron dependencias, verifica que `package-lock.json` está
   actualizado y que `npm ci` funciona.
5. **Cambio visual.** `npm run dev`, revisa la pantalla en móvil y escritorio,
   navega con teclado, comprueba foco, etiquetas y anuncios, y revisa la
   consola. Sin navegador, decláralo pendiente.
6. **Reglas del producto.** Si el cambio toca decisiones, lecturas o
   evidencia, contrasta con [docs/producto.md](../../../docs/producto.md).
7. **Documentación.** Si cambiaron comandos, estructura, variables de entorno
   o convenciones, actualiza AGENTS.md, README y `docs/`.
8. **Commit.** Mensaje en inglés `tipo(ME-ID): descripción`. Usa la identidad
   Git configurada; no la inventes ni la modifiques. No hagas push salvo que
   se pida.

## Restricciones

- No desactives reglas de ESLint ni de TypeScript para que pase la revisión.
- No afirmes haber ejecutado algo que no ejecutaste. No existen pruebas
  automatizadas todavía.
- No uses `--no-verify` ni reescribas historial publicado.

## Verificaciones

- `npm run check` termina con código 0.
- `git diff --staged --stat` contiene solo archivos de la actividad.

## Criterio de finalización

El diff preparado es exactamente el de la actividad, sin secretos ni archivos
generados, `npm run check` pasa, la revisión visual está hecha o declarada
pendiente y el mensaje de commit sigue la convención.
