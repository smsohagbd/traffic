import { bindings, defineConfig, defineWorker } from "cf/config";

export default defineConfig({
  worker: defineWorker({
    name: "popads-traffic-guard",
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-11-27",
    compatibilityFlags: ["nodejs_compat"],
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*", "!/favicon.ico", "!/sw.js"],
    },
    env: {
      ASSETS: bindings.assets(),
      DB: bindings.d1({
        id: "a91c4b70-c421-4b6d-9727-bbe2d1b19531",
        name: "popads-traffic-guard-db",
      }),
      ADMIN_PASSWORD: bindings.secret(),
      SESSION_SECRET: bindings.secret(),
    },
  }),
});
