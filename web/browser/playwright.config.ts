import { defineConfig } from "@playwright/test";

export default defineConfig({
  workers: 1,
  reporter: "list",
  outputDir: "../node_modules/.cache/browser-smoke",
  use: { locale: "en-US", viewport: { width: 1280, height: 800 } },
});
