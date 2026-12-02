// Pure-function tests: emitters, importer, catalog, createThemeSignal.
// createThemeSignal is DOM-touching but light; uses jsdom so we don't
// need a real browser just for MutationObserver smoke tests.

import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "jsdom",
    include: ["test/**/*.test.{ts,tsx}"],
  },
});
