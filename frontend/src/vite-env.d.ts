/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_AUTH0_DOMAIN?: string;
  readonly VITE_AUTH0_CLIENT_ID?: string;
  readonly VITE_AUTH0_AUDIENCE?: string;
  readonly VITE_AUTH0_CLAIM_NAMESPACE?: string;
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_ALLOW_DEMO?: string;
  readonly VITE_RODI_API_URL?: string;
  /** URL de la escena 3D de Marc (iframe). Vacía = se muestra el esquema 2D. */
  readonly VITE_MARC_3D_URL?: string;
}
