// Browser-mode bench for compileAndRun. Runs under the same
// vitest.pipeline.config.ts as pipeline.test.ts (Playwright + Chromium),
// so Vite resolves preview2-shim's browser variant and the WASI shim's
// resolution behaves like the production worker.
//
// Not wired into `pnpm test` — invoke explicitly via `pnpm test:bench`.
// Prints a markdown timing table; also writes compact JSON to stdout
// for scraping. For sampling profiles, open the test URL in a real
// Firefox + DevTools → Performance (vitest browser runs are headful if
// you pass `--browser.headless=false`).

import { beforeAll, describe, it } from "vitest";
import { runBench, formatMarkdown, WORKLOADS } from "@learnrobotics/execution/bench";
import type { Providers } from "@learnrobotics/execution";
import {
  readTeavmSdk,
  readTeavmWasm,
  readRistrettoCore,
  readJdkTarball,
  jdkPreopenFixture,
} from "./fixtures/jdk-cache";

const TEST_TIMEOUT_MS = 600_000;

let makeProviders: () => Providers;

beforeAll(async () => {
  // Warm every byte source up front so cold timings don't include the
  // initial network for teavm/sdk — we want "cold" to mean "fresh
  // Providers closure" not "fresh download". Each helper caches to
  // module-scope.
  const [teavm, sdk] = await Promise.all([
    readTeavmWasm(),
    readTeavmSdk(),
    readJdkTarball(),
  ]);
  makeProviders = () => ({
    teavmWasm: async () => teavm,
    teavmSdk: async () => sdk,
    ristrettoCore: readRistrettoCore,
    jdkPreopen: jdkPreopenFixture,
  });
}, TEST_TIMEOUT_MS);

describe("pipeline bench", () => {
  it(
    "compiles + runs each workload and reports timings",
    async () => {
      const warmup = Number((globalThis as { BENCH_WARMUP?: string })
        .BENCH_WARMUP ?? 1);
      const iters = Number((globalThis as { BENCH_ITERS?: string })
        .BENCH_ITERS ?? 3);

      const result = await runBench({
        workloads: WORKLOADS,
        warmup,
        iters,
        makeProviders,
        onProgress: (m) => console.log(`[bench] ${m}`),
      });

      console.log("\n" + formatMarkdown(result));
      console.log(
        "BENCH_JSON: " +
          JSON.stringify({ stats: result.stats }),
      );

      const errors = result.runs.filter((r) => !r.ok);
      if (errors.length > 0) {
        throw new Error(
          `${errors.length} run(s) failed: ` +
            errors
              .map((e) => `${e.workload}/${e.mode}: ${e.error}`)
              .join("; "),
        );
      }
    },
    TEST_TIMEOUT_MS,
  );
});
