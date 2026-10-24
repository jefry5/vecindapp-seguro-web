# Estructura del proyecto

Estado actual (ME-17) y dónde crecerá el código. Solo existen las carpetas que
hoy tienen uso; las demás se crean cuando la primera pieza real las necesite.

```text
.
├── .agents/skills/        Skills locales para agentes de IA (una carpeta por skill)
├── docs/                  Documentación del proyecto
├── public/                Recursos estáticos servidos tal cual (favicon, robots.txt…)
├── src/
│   ├── app/               Rutas (App.tsx) y composición (OperatorShell: cabecera + sesión)
│   ├── features/          Funcionalidades por módulo (acceso, centro-operativo, cuenta, avisos)
│   ├── shared/            Código reutilizado por 2+ módulos (api/, components/, hooks/, eventCatalog.ts)
│   ├── styles/            Estilos globales (global.css importa Tailwind)
│   ├── main.tsx           Punto de entrada: monta React y BrowserRouter
│   └── vite-env.d.ts      Tipos de variables de entorno VITE_*
├── AGENTS.md              Instrucciones para agentes de IA
├── CLAUDE.md              Redirige a AGENTS.md (Claude Code)
└── index.html             HTML de entrada de Vite
```

## Dónde crece el código

| Necesidad                                             | Ubicación                                                                                       |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Rutas, proveedores y arranque de la app               | `src/app/`                                                                                      |
| Una funcionalidad de negocio (pantallas, lógica, API) | `src/features/<modulo>/`                                                                        |
| Código reutilizado por **dos o más** módulos          | `src/shared/` (p. ej. `api/httpClient.ts`, `components/Dialog.tsx`, `hooks/useOnlineStatus.ts`) |
| Imágenes o SVG importados desde código                | `src/assets/` (crear cuando ocurra)                                                             |
| Archivos servidos sin procesar                        | `public/`                                                                                       |
| Estilos globales y tokens de Tailwind (`@theme`)      | `src/styles/global.css`                                                                         |

### Módulos en `src/features/`

Cada módulo agrupa lo que pertenece a una funcionalidad (por ejemplo, cuando
exista, la cola de incidencias). Sus nombres se decidirán en la actividad que
la implemente; no se crean carpetas anticipadas. Dentro de un módulo, empieza
plano y separa en subcarpetas (`components/`, `api/`…) solo cuando el número de
archivos lo justifique.

Reglas de dependencia:

- Un módulo puede importar de `src/shared/`, pero no de otro módulo. Si dos
  módulos necesitan lo mismo, se mueve a `src/shared/`.
- `src/shared/` no importa de `src/features/`.
- `src/app/` sí puede importar de cualquier `src/features/*`: es la capa de
  composición. Cuando varias pantallas comparten cabecera/sesión/diálogos
  globales (p. ej. `OperatorShell`, que envuelve las rutas de
  centro-operativo e historial con la cabecera y los diálogos de cuenta y
  avisos), ese componente vive en `src/app/`, no en un módulo de feature —
  así ningún módulo necesita importar de otro para abrirlos.

### Alias de importación

`@/` apunta a `src/`. Se define una sola vez en `tsconfig.app.json`
(`compilerOptions.paths`) y Vite lo lee con `resolve.tsconfigPaths`.

```ts
import { App } from '@/app/App'
```

Usa imports relativos dentro de un mismo módulo y `@/` para cruzar carpetas de
primer nivel.
