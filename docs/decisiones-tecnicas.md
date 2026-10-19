# Decisiones técnicas (ME-17)

Decisiones reversibles tomadas al inicializar el repositorio, con su motivo.
Actualiza este archivo si alguna cambia.

## Versiones

Instaladas en octubre de 2026 (rangos en `package.json`, versiones exactas en
`package-lock.json`):

| Herramienta                 | Versión | Nota                                              |
| --------------------------- | ------- | ------------------------------------------------- |
| Node.js                     | 24 LTS  | `.nvmrc` = `24`; `engines.node` = `>=24.11.0`     |
| npm                         | 11.19.1 | `packageManager`; incluido con Node 24.22.0       |
| React / React DOM           | 19.3.1  |                                                   |
| React Router                | 8.4.0   | Modo declarativo (`BrowserRouter` + `Routes`)     |
| Vite                        | 8.3.4   | `@vitejs/plugin-react` 6.1.2                      |
| TypeScript                  | 6.0.3   | Ver nota sobre TypeScript 7                       |
| Tailwind CSS                | 4.3.3   | Plugin `@tailwindcss/vite`                        |
| ESLint                      | 10.13.0 | Flat config, `typescript-eslint` 8.71.2           |
| eslint-plugin-react-hooks   | 7.1.1   | Preset `flat.recommended`                         |
| eslint-plugin-react-refresh | 0.5.7   | Preset `vite()`                                   |
| Prettier                    | 3.9.10  | `prettier-plugin-tailwindcss` 0.8.1 ordena clases |

## Motivos

- **Node 24 LTS.** React Router 8 exige Node `>=22.22.0`. Node 24 es la línea
  LTS activa. `.npmrc` activa `engine-strict` para que `npm ci` falle con un
  mensaje claro si se usa una versión anterior.
- **TypeScript 6.0 y no 7.0.** `typescript-eslint` 8.71 solo admite
  TypeScript `<6.1.0`. La plantilla oficial de Vite también fija `~6.0`.
  Actualizar cuando `typescript-eslint` declare compatibilidad.
- **ESLint en lugar de oxlint.** La plantilla actual de `create-vite` trae
  oxlint; se sustituyó por ESLint por requisito del proyecto y por su
  integración con reglas con tipos y de hooks.
- **Lint con información de tipos.** `recommendedTypeChecked` con
  `projectService` detecta, por ejemplo, promesas sin manejar, relevante para
  no mostrar éxito antes de la respuesta del servidor.
- **`eslint-config-prettier`** desactiva las reglas de estilo de ESLint que
  chocarían con Prettier. El formato es responsabilidad exclusiva de Prettier.
- **Alias `@/` vía `resolve.tsconfigPaths`** (opción nativa de Vite 8): una
  sola fuente de verdad en `tsconfig.app.json`.
- **React Router en modo declarativo.** Es el mínimo necesario para una ruta.
  Si una actividad futura necesita loaders o acciones, se puede migrar a modo
  de datos (`createBrowserRouter`); esa decisión corresponde a esa actividad.
- **`VITE_API_BASE_URL` opcional en tipos.** Aún no se usa; se volverá
  obligatoria cuando exista el cliente HTTP.

## Pendientes conocidos

- **Lint de accesibilidad.** `eslint-plugin-jsx-a11y` 6.10.2 no admite
  ESLint 10. Se añadirá cuando publique compatibilidad. Mientras tanto, la
  accesibilidad se revisa manualmente (skill `revisar-calidad`).
- **Pruebas.** No hay framework de pruebas. Se incorporará (previsiblemente
  Vitest + Testing Library) cuando existan comportamientos reales que verificar.
- **CI.** No hay integración continua configurada.
- **Favicon y metadatos de marca.** Se eliminaron los del generador; se
  añadirán con la identidad visual.
