/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Origin of the API server when it differs from the page's origin. */
  readonly VITE_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
