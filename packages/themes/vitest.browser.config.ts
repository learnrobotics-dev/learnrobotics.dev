// Browser-mode tests for the picker, modal, builder, swatch, and
// vendored Google color picker. Runs under Playwright Chromium so solid
// reactivity, Monaco interactions, and clipboard/paste behavior all match
// what the web app sees.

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
