# VecindApp Seguro — Web

Aplicación web operativa de VecindApp Seguro para revisar incidencias, su
evidencia y su contexto. Consume la API del backend Python, que vive en un
repositorio independiente.

> **Estado (ME-17):** este repositorio solo contiene el **entorno de
> desarrollo configurado**. Todavía no implementa ninguna funcionalidad de
> VecindApp Seguro: la única pantalla es una página técnica que confirma que
> React, el router y Tailwind arrancan.

## Requisitos

- **Node.js 24 LTS** (mínimo 24.11.0). La versión está en `.nvmrc`.
- **npm 11** (incluido con Node 24).
- Git.

Con un gestor de versiones de Node:

```sh
nvm install 24
nvm use 24
```

`.npmrc` activa `engine-strict`: con una versión de Node anterior, `npm ci`
fallará indicando la versión requerida (React Router 8 necesita Node ≥ 22.22).

## Instalación

Desde un clon limpio:

```sh
git clone https://github.com/jefry5/vecindapp-seguro-web.git
cd vecindapp-seguro-web
npm ci
```

Usa `npm ci` (no `npm install`) para instalar exactamente lo que fija
`package-lock.json`.

## Variables de entorno

```sh
cp .env.example .env.local
```

| Variable            | Uso                                                                               |
| ------------------- | --------------------------------------------------------------------------------- |
| `VITE_API_BASE_URL` | URL base de la API del backend. **Requerida** por `src/shared/api/httpClient.ts`. |

> ⚠️ Toda variable con prefijo `VITE_` se incluye en el JavaScript que se
> envía al navegador y **cualquiera puede leerla**. Nunca guardes secretos
> (tokens, claves, credenciales) en ellas.

Al añadir una variable nueva: declárala en `.env.example` y en
`src/vite-env.d.ts`. Los archivos `.env` y `.env.*` están ignorados por Git;
solo se versiona `.env.example`.

## Comandos

| Comando                | Qué hace                                                    |
| ---------------------- | ----------------------------------------------------------- |
| `npm run dev`          | Servidor de desarrollo en http://localhost:5173             |
| `npm run build`        | Revisa tipos y compila para producción en `dist/`           |
| `npm run preview`      | Sirve la compilación de `dist/` en http://localhost:4173    |
| `npm run lint`         | Análisis estático con ESLint (con información de tipos)     |
| `npm run typecheck`    | Revisión de tipos con TypeScript                            |
| `npm run format:check` | Comprueba el formato con Prettier                           |
| `npm run format`       | Aplica el formato con Prettier                              |
| `npm run check`        | Lint + tipos + formato + compilación (antes de cada commit) |

## Estructura

```text
.agents/skills/   Skills locales para agentes de IA
docs/             Documentación del proyecto
public/           Recursos estáticos servidos tal cual
src/app/          Inicialización y rutas (App.tsx)
src/features/     Funcionalidades por módulo (vacío por ahora)
src/styles/       Estilos globales (Tailwind)
src/main.tsx      Punto de entrada
```

El alias `@/` apunta a `src/`. Dónde crece cada tipo de código y las reglas de
dependencia entre módulos: [docs/estructura.md](docs/estructura.md).

## Documentación

- [docs/producto.md](docs/producto.md): reglas del producto que debe respetar
  todo desarrollo futuro, y referencia al diseño de Figma.
- [docs/estructura.md](docs/estructura.md): organización del código.
- [docs/decisiones-tecnicas.md](docs/decisiones-tecnicas.md): versiones,
  motivos de cada decisión y pendientes técnicos.

## Desarrollo con agentes de IA

- [AGENTS.md](AGENTS.md): instrucciones para cualquier agente (convenciones,
  comandos, reglas del producto, commits). `CLAUDE.md` lo importa para
  Claude Code.
- Skills locales en `.agents/skills/<nombre>/SKILL.md`. Los agentes que
  soportan esa ruta las descubren automáticamente; con otros agentes, pide que
  lea el `SKILL.md` correspondiente:

| Skill                                                                                          | Uso                                   |
| ---------------------------------------------------------------------------------------------- | ------------------------------------- |
| [implementar-pantalla-figma](.agents/skills/implementar-pantalla-figma/SKILL.md)               | Pantallas a partir de Figma           |
| [integrar-contrato-api](.agents/skills/integrar-contrato-api/SKILL.md)                         | Conectar endpoints del backend        |
| [desarrollar-componente-compartido](.agents/skills/desarrollar-componente-compartido/SKILL.md) | Piezas reutilizables en `src/shared/` |
| [revisar-calidad](.agents/skills/revisar-calidad/SKILL.md)                                     | Revisión antes de cada commit         |

Convención de commits (en inglés): `tipo(ME-ID): descripción`, por ejemplo
`feat(ME-21): add incident queue screen`.

## Qué está configurado y qué falta

**Configurado en ME-17**

- React 19 + TypeScript 6 estricto + Vite 8.
- React Router 8 con una única ruta técnica `/`.
- Tailwind CSS 4 (plugin de Vite), sin tokens de marca.
- ESLint 10 (TypeScript con tipos, reglas de hooks, React Refresh) y Prettier
  3 sin conflictos entre ambos.
- Alias `@/`, `.editorconfig`, `.gitignore`, `.nvmrc`, `.env.example` y tipos
  de variables de entorno.
- AGENTS.md, skills locales y documentación.

**Implementado en ME-66** (ver [docs/entregas/ME-66.md](docs/entregas/ME-66.md))

- Acceso: login, registro con invitación/verificación, recuperación.
  _Actualizado:_ el registro funciona con invitación obligatoria contra
  `POST /api/v1/accounts/authority` y entra directamente; la verificación
  por correo queda pendiente del backend. Ver
  [docs/decisiones-tecnicas.md](docs/decisiones-tecnicas.md#registro-de-operadores-piloto).
- Centro operativo: bandeja de incidencias, evidencia, decisión
  confirmar/descartar.
- Cliente HTTP (`src/shared/api`) integrado contra contratos-api.md rev. 1.3;
  **no verificado contra un backend real** (no hay uno desplegado todavía).
- Sesión: `Authorization: Bearer` con el token solo en memoria; recargar
  la página pide iniciar sesión de nuevo. Solo cuentas `autoridad`. Ver
  [docs/decisiones-tecnicas.md](docs/decisiones-tecnicas.md#sesión-con-el-backend-piloto).
- Tokens de marca (color, tipografía) extraídos de Figma.

**Pendiente**

- Avisos/notificaciones, historial, cuenta/preferencias.
- Mapa (proveedor sin ratificar) y actualización en vivo sin recargar
  (transporte de sincronización sin ratificar).
- Favicon y componentes compartidos adicionales.
- **Pruebas automatizadas**: se incorporará un framework de pruebas cuando
  existan comportamientos que verificar. Hoy no hay pruebas.
- Lint de accesibilidad (`eslint-plugin-jsx-a11y` aún no soporta ESLint 10).
- Integración continua.
