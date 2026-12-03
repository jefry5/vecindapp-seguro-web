# AGENTS.md — VecindApp Seguro (web)

Instrucciones para agentes de IA que trabajan en este repositorio. Son breves a
propósito: el detalle vive en los documentos enlazados.

## Propósito y stack

Web operativa para que autoridades revisen incidencias, evidencia y contexto.
Consume la API de un backend Python que vive en **otro repositorio**.

React 19 · TypeScript 6 (estricto) · Vite 8 · React Router 8 · Tailwind CSS 4 ·
ESLint 10 · Prettier 3 · Node 24 LTS · npm. Versiones y motivos en
[docs/decisiones-tecnicas.md](docs/decisiones-tecnicas.md).

Estado: solo está configurado el entorno (ME-17). **No hay funcionalidades,
cliente HTTP, mocks, estado global ni tokens de diseño.** No asumas que existen.

## Estructura

- `src/main.tsx` monta React y `BrowserRouter`. `src/app/App.tsx` define las
  rutas.
- `src/features/<modulo>/` para cada funcionalidad. `src/shared/` solo cuando
  algo se reutilice en dos o más módulos.
- `src/styles/global.css` para estilos globales y `@theme` de Tailwind.
- `public/` para estáticos sin procesar.

Detalle y reglas de dependencia: [docs/estructura.md](docs/estructura.md).

## Comandos (comprobados con Node 24.22.0 / npm 11.19.1)

```sh
npm ci                # instalación reproducible
npm run dev           # servidor de desarrollo (http://localhost:5173)
npm run build         # tsc -b + vite build → dist/
npm run preview       # sirve dist/ (http://localhost:4173)
npm run lint          # ESLint con información de tipos
npm run typecheck     # tsc -b
npm run format        # aplica Prettier
npm run format:check  # comprueba Prettier
npm run check         # lint + typecheck + format:check + build
node --test tests/session.test.mjs # sesiones con respuestas simuladas
```

Las pruebas de sesión usan respuestas y tokens ficticios; informa sus resultados reales.

## Convenciones de código

- TypeScript estricto (`strict`, `noUncheckedIndexedAccess`). Prohibido `any`,
  `@ts-ignore` y aserciones `!` salvo justificación en un comentario.
- Importa tipos con `import type` (lo exige ESLint y `verbatimModuleSyntax`).
- `@/` apunta a `src/`. Imports relativos dentro de un módulo; `@/` entre
  carpetas de primer nivel.
- Componentes como funciones con **export nombrado**, en `PascalCase.tsx`.
  Hooks `useAlgo.ts`. Resto de archivos en `camelCase.ts`. Carpetas en
  `kebab-case`.
- Nombres de código en inglés; textos de interfaz en español.

## Hooks y efectos

- Respeta las reglas de hooks (ESLint las verifica; no las desactives).
- Calcula durante el render lo que se pueda derivar; no lo copies a estado con
  `useEffect`.
- Usa efectos solo para sincronizar con sistemas externos y devuelve siempre la
  limpieza (suscripciones, temporizadores, `AbortController`).
- Las acciones del usuario se gestionan en el manejador del evento, no en un
  efecto.

## Tailwind y componentes compartidos

- Estiliza con utilidades de Tailwind en el JSX. Prettier ordena las clases.
- No inventes colores, tipografías ni espaciados de marca: se definirán en
  `@theme` cuando se trabaje el diseño.
- Extrae un componente a `src/shared/` solo con reutilización real o una
  necesidad concreta. Skill: `desarrollar-componente-compartido`.

## React Router

- Importa desde `react-router`. Todas las rutas se declaran en
  `src/app/App.tsx`.
- Hoy solo existe la ruta técnica `/`. Añade rutas únicamente cuando la
  actividad lo pida; no crees rutas, menús ni layouts anticipados.

## Variables de entorno y secretos

- Toda variable `VITE_*` se incrusta en el bundle del cliente y es pública.
  **Nunca** pongas secretos en ella ni en el código.
- Declara cada variable nueva en `.env.example` y en `src/vite-env.d.ts`.
- `.env` y `.env.*` están ignorados; solo se versiona `.env.example`.
- El token de sesión se mantiene en memoria y, para recuperar la sesión,
  en `sessionStorage` o, con «Recordar sesión», en `localStorage`. Nunca
  registres el token ni lo pongas en URLs o cookies JS. Estos almacenes son
  accesibles ante XSS; el servidor valida vigencia y revocación. Detalle en
  [docs/decisiones-tecnicas.md](docs/decisiones-tecnicas.md).

## Reglas del producto (resumen)

Lee [docs/producto.md](docs/producto.md) antes de cualquier funcionalidad.
Lo esencial: detección, decisión, entrega y lectura son estados distintos; solo
una autoridad autorizada confirma o descarta; el negocio nunca decide; ocultar
controles no sustituye la autorización del backend; “Entendido” es lectura, no
decisión; nada de éxito ni retirar casos antes de una respuesta válida; las
decisiones requieren conexión; las evidencias exigen acceso autorizado.

## Antes de integrar o diseñar

- **API:** consulta el contrato del backend y sus permisos antes de integrar
  un endpoint. El contrato aún no está en este repositorio; si no lo tienes,
  detente y pídelo. Skill: `integrar-contrato-api`.
- **Pantallas:** consulta solo los nodos de Figma pertinentes antes de
  implementar. Skill: `implementar-pantalla-figma`.
- **Prohibido inventar** endpoints, campos, respuestas, permisos, rutas del
  producto, verificaciones o integraciones. Si falta información, pregunta.

## Mocks (solo si una actividad los autoriza)

Deben identificarse como simulación, ajustarse al contrato acordado,
reemplazarse cuando exista el endpoint real y no presentarse nunca como
funcionalidad integrada. No construyas infraestructura de mocks sin
autorización.

## Accesibilidad

HTML semántico (`main`, `nav`, `button`, `h1`…); todo operable con teclado;
foco visible y gestionado al abrir o cerrar diálogos y al cambiar de vista;
etiquetas asociadas a cada control; estados de carga, error y resultados
anunciados (`role="status"`, `role="alert"`, `aria-live`). No hay lint de
accesibilidad aún: revísalo manualmente.

## Forma de trabajar

- Cambios pequeños y centrados en la actividad solicitada. No refactorices ni
  “mejores” lo que no se pidió.
- Dependencias nuevas solo para una necesidad concreta y actual; justifícalas.
- Verificación proporcional al cambio; antes de un commit usa la skill
  `revisar-calidad`. Informa lo que no pudiste comprobar.
- Si cambias comandos, estructura o convenciones, actualiza este archivo, el
  README y `docs/` en el mismo cambio.

## Commits

En inglés: `tipo(ME-ID): descripción`, con `tipo` en `feat`, `fix`, `chore`,
`docs`, `refactor`, `style`, `test`, `build`, `ci` o `perf`.
Ejemplo: `feat(ME-21): add incident queue screen`.

## Skills locales

En `.agents/skills/<nombre>/SKILL.md`. Si tu agente no las descubre solo, lee
el `SKILL.md` correspondiente cuando la tarea coincida con su descripción:

| Skill                               | Cuándo                                       |
| ----------------------------------- | -------------------------------------------- |
| `implementar-pantalla-figma`        | Construir o ajustar una pantalla desde Figma |
| `integrar-contrato-api`             | Conectar la web con un endpoint del backend  |
| `desarrollar-componente-compartido` | Crear o extraer algo a `src/shared/`         |
| `revisar-calidad`                   | Antes de cada commit                         |
