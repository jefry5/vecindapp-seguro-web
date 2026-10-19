---
name: integrar-contrato-api
description: Conecta la web de VecindApp Seguro con un endpoint real del backend Python a partir de su contrato. Úsala cuando la tarea pida consumir la API, mostrar datos del servidor, enviar una decisión o lectura, o reemplazar un mock autorizado por la integración real. No la uses si el contrato del endpoint no está disponible: en ese caso, detente y pídelo.
---

# Integrar un contrato de API

## Fuentes

1. [AGENTS.md](../../../AGENTS.md) y [docs/producto.md](../../../docs/producto.md).
2. **El contrato del endpoint** (OpenAPI u otra especificación acordada) del
   repositorio del backend. A fecha de ME-17 no hay contrato en este
   repositorio ni ubicación acordada: pide al usuario el documento o la ruta
   exacta. Sin contrato no se integra.
3. Los permisos del endpoint: qué rol puede llamarlo y qué responde ante falta
   de permisos.
4. El código existente del módulo y, si existe, el cliente HTTP compartido.

## Estado actual del repositorio

- **No existe cliente HTTP, servicios, interceptores ni gestión de sesión.**
  La primera integración debe crearlos de forma mínima y justificarlo en el
  resumen.
- `VITE_API_BASE_URL` está declarada en `.env.example` y `src/vite-env.d.ts`
  como opcional. Al crear el cliente, valida su presencia y conviértela en
  obligatoria.
- No hay librería de caché de servidor ni de estado global. Añadir una es una
  decisión que debe justificarse con una necesidad concreta.

## Procedimiento

1. Lee el contrato: método, ruta, parámetros, cuerpo, respuestas de éxito y de
   error, códigos de estado y semántica de concurrencia (p. ej. 409 o versión).
2. Escribe los tipos TypeScript **exactamente** según el contrato, en el
   módulo que los usa. No añadas campos “por si acaso”.
3. Valida en tiempo de ejecución lo que llegue del servidor antes de tratarlo
   como tipado (la respuesta es `unknown` hasta comprobarla).
4. Representa explícitamente: carga, éxito, error del servidor, sin permisos,
   sin conexión (`navigator.onLine` / fallo de red) y conflicto de
   concurrencia. Usa `AbortController` para cancelar al desmontar.
5. Decisiones (confirmar, descartar) y lecturas (“Entendido”):
   - Solo se envían con conexión.
   - No muestres éxito ni retires el caso de pendientes hasta recibir una
     respuesta válida.
   - Evita envíos duplicados (deshabilita mientras está en curso) y no repitas
     una decisión ya guardada al reintentar.
6. Si existía un mock autorizado para este endpoint, elimínalo en el mismo
   cambio y verifica que nada lo siga importando.
7. Si añades una variable de entorno, actualiza `.env.example`,
   `src/vite-env.d.ts` y el README.

## Restricciones

- Prohibido inventar endpoints, campos, códigos o respuestas.
- No anticipes estructuras (clientes genéricos, capas de repositorio) que la
  integración actual no necesita.
- La autorización la hace el backend; ocultar botones es solo experiencia de
  usuario.
- No asumas URLs públicas de evidencia; usa lo que devuelva la API.
- Ningún secreto en `VITE_*` ni en el código.

## Verificaciones

- `npm run check` sin errores.
- Con backend disponible: probar éxito, error, sin permisos, sin red (modo
  sin conexión del navegador) y, si aplica, conflicto. Revisar la pestaña de
  red y la consola.
- Sin backend disponible: declara la integración como **no verificada**; no
  la presentes como funcional.

## Criterio de finalización

El endpoint se consume según el contrato, todos los estados son reales y
visibles, no quedan mocks del endpoint y el resumen enlaza el contrato
consultado e indica qué se probó contra el backend real.
