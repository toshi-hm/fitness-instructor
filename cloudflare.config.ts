import { bindings, defineConfig } from "cf/config";

import pkg from "./package.json" with { type: "json" };

export default defineConfig(({ mode }) => ({
  worker: {
    name: "fitness-instructor",
    entrypoint: "worker/index.ts",
    compatibilityDate: "2026-12-01",
    observability: { enabled: true },
    assets: { notFoundHandling: "single-page-application", runWorkerFirst: ["/api/*"] },
    env: {
      DB: bindings.d1({ id: pkg.config.d1_database_id, name: "fitness-instructor" }),
      // 宣言した秘密値は、未設定だとデプロイが止まる
      APP_TOKEN: bindings.secret(),
      MUSE_TOKEN: bindings.secret(),
      HOUSEKEEPER_API_URL: bindings.secret(),
      HOUSEKEEPER_PUBLISHABLE_KEY: bindings.secret(),
      HOUSEKEEPER_USER_ID: bindings.secret(),
      // 任意の連携。cf dev は宣言した値しか .dev.vars から読まないため、開発時だけ宣言する
      ...(mode === "development" && {
        HEALTH_TOKEN: bindings.secret(),
        HOUSEKEEPER_TOKEN: bindings.secret(),
        GOOGLE_CLIENT_ID: bindings.secret(),
        GOOGLE_CLIENT_SECRET: bindings.secret(),
      }),
    },
  },
}));
