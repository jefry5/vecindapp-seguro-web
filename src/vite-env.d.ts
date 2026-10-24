// Tipos de las variables de entorno expuestas al cliente (prefijo VITE_).
// Los valores de VITE_* son públicos: nunca declares aquí secretos.
// Este archivo no debe contener `import`, o se rompe la ampliación de tipos.

interface ViteTypeOptions {
  strictImportMetaEnv: unknown
}

interface ImportMetaEnv {
  /** URL base de la API del backend (contratos-api.md rev. 1.3). Requerida por src/shared/api. */
  readonly VITE_API_BASE_URL: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
