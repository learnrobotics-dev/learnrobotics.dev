// Browser-mode tests for editor components. Runs tests inside a real
// Playwright-driven Chromium so JSX/Monaco stubs + browser-only APIs
// behave the same way they do in the web app.
//
// Node-env utility tests (bind-recorder etc.) stay under vitest.config.ts
// with `pnpm test`. Browser tests live under test-browser/ and run with
// `pnpm test:browser`.

import { defineConfig } from "vitest/config";
import { playwright } from "@vitest/browser-playwright";
import solid from "vite-plugin-solid";

export default defineConfig({
  plugins: [solid()],
  test: {
    include: ["test-browser/**/*.test.{ts,tsx}"],
    testTimeout: 30_000,
    browser: {
      enabled: true,
      provider: playwright(),
      headless: true,
      instances: [{ browser: "chromium" }],
    },
  },
});
