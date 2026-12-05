// Browser-mode bench runner for the compile/run pipeline. Same Vite
// resolution shape as vitest.pipeline.config.ts — preview2-shim's
// browser variant, teavm + ristretto artifacts via `?url` imports, and
// the JDK served by the `__fixtures__/jdk/...` dev-server plugin.
//
// Pulled into a dedicated config so `pnpm test:pipeline` stays fast
// (one hello-world compile) while `pnpm test:bench` can take minutes
// and iterate across multiple workloads.
//
// To profile in Firefox: run `pnpm test:bench --browser.headless=false`,
// open the test page's DevTools → Performance panel before the run
// starts (vitest leaves it open between tests). The performance.mark /
// performance.measure entries emitted by withTiming appear as `lr:exec:*`
// in the Markers track and line up with the wasm frames.

import { defineConfig, type Plugin } from "vitest/config";
import { playwright } from "@vitest/browser-playwright";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const CACHE_DIR = path.join(here, ".cache", "bundles");

function jdkFixturePlugin(): Plugin {
  const prefix = "/__fixtures__/jdk/";
  return {
    name: "pipeline-bench-jdk-fixture",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url || !req.url.startsWith(prefix)) return next();
        const pin = decodeURIComponent(req.url.slice(prefix.length));
        if (!/^[a-zA-Z0-9._-]{1,128}$/.test(pin)) {
          res.statusCode = 400;
          res.end("invalid pin");
          return;
        }
        const filePath = path.join(CACHE_DIR, `jdk-${pin}.tar.gz`);
        if (!existsSync(filePath)) {
          res.statusCode = 404;
          res.end(
            `JDK fixture not cached at ${filePath}. Populate web/.cache/bundles/ first (run pnpm test:pipeline once, or copy from CI).`,
          );
          return;
        }
        const bytes = await readFile(filePath);
        res.setHeader("content-type", "application/gzip");
        res.setHeader("content-length", String(bytes.byteLength));
        res.end(bytes);
      });
    },
  };
}

export default defineConfig({
  plugins: [jdkFixturePlugin()],
  resolve: {
    alias: {
      "~": path.join(here, "src"),
    },
  },
  test: {
    include: ["tests/pipeline-bench.test.ts"],
    testTimeout: 600_000,
    hookTimeout: 600_000,
    browser: {
      enabled: true,
      provider: playwright(),
      headless: true,
      instances: [{ browser: "chromium" }],
    },
  },
});
