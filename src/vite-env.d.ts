/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_TTOWN_SPONSOR_ROTATION?: string;
  readonly VITE_TTOWN_PET_ADVENTURE?: string;
  readonly VITE_CONVEX_URL?: string;
  readonly VITE_CLERK_PUBLISHABLE_KEY?: string;
  readonly VITE_TTOWN_BETA_API_URL?: string;
  readonly VITE_TTOWN_ALLOW_SIMULATED_AUTH?: string;
  readonly VITE_TTOWN_QA_ARTIFACT?: string;
  readonly VITE_TTOWN_QA_EMAIL?: string;
  readonly VITE_TTOWN_QA_TOKEN_IDENTIFIER?: string;
  readonly VITE_TTOWN_QA_NICKNAME?: string;
  readonly VITE_TTOWN_UI_V2?: string;
  readonly VITE_TTOWN_PORTRAITS_V1?: string;
  readonly VITE_TTOWN_PUBLIC_VISITOR?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
