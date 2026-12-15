/// <reference types="vite/client" />

/** 构建期由 vite.config.ts 从 package.json 注入的应用版本号 */
declare const __APP_VERSION__: string;

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
