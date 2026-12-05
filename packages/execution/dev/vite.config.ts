// Standalone Vite dev server for profiling the Java compile/run pipeline
// in a real browser. Deliberately NOT part of the web app — no SSR,
// no router, no paraglide, no auth. Open http://localhost:5174, paste
// Java, hit Run, read per-phase timings. For a wasm sampling profile:
// Firefox DevTools → Performance → start recording → Run.
//
// JDK comes from web/.cache/bundles/ via the same middleware shape as
// web/vitest.pipeline.config.ts. Seed it with `just test-pipeline` once.

import { defineConfig, type Plugin } from "vite";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(here, "..", "..", "..");
const CACHE_DIR = path.join(REPO_ROOT, "web", ".cache", "bundles");

function jdkFixturePlugin(): Plugin {
  const prefix = "/__fixtures__/jdk/";
  return {
    name: "execution-dev-jdk-fixture",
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
            `JDK fixture not cached at ${filePath}. Run \`just test-pipeline\` once (with network) to populate web/.cache/bundles/.`,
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
  // Match the production worker's byte format (ArrayBuffer-friendly) so
  // `?url` imports of the teavm/ristretto artifacts behave identically.
  assetsInclude: ["**/*.wasm", "**/*.bin"],
});
