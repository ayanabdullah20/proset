/// <reference types="vite/client" />
/// <reference types="electron-vite/node" />

interface ImportMetaEnv {
  /** Backend server address, from frontend\.env.production at build time. */
  readonly MAIN_VITE_API_URL?: string
}
