// Browser-side Providers for the compile/run pipeline. Hands Vite-resolved
// URLs for the teavm + ristretto artifacts and routes the JDK through
// ensureBundle — which caches bytes in IndexedDB, dedups inflight work, and
// now also caches the parsed preopen tree in-memory so re-runs skip
// gunzip + parseTar.

import teavmWasmUrl from "@learnrobotics/teavm-compiler/compiler.wasm?url";
import teavmSdkUrl from "@learnrobotics/teavm-compiler/compile-classlib-teavm.bin?url";
import coreUrl from "@learnrobotics/runtime/runtime.core.wasm?url";
import core2Url from "@learnrobotics/runtime/runtime.core2.wasm?url";
import core3Url from "@learnrobotics/runtime/runtime.core3.wasm?url";

import { ensureBundle } from "~/lib/bundles";
import type { Providers } from "~/lib/pipeline";

const coreUrls: Record<string, string> = {
  "runtime.core.wasm": coreUrl,
  "runtime.core2.wasm": core2Url,
  "runtime.core3.wasm": core3Url,
};

export type BrowserProviderOptions = {
  onDepsProgress?: (received: number, total: number | null) => void;
};

export function createBrowserProviders(
  options: BrowserProviderOptions = {},
): Providers {
  return {
    teavmWasm: () => fetch(teavmWasmUrl).then((r) => r.arrayBuffer()),
    teavmSdk: () => fetch(teavmSdkUrl).then((r) => r.arrayBuffer()),
    ristrettoCore: async (name) => {
      const url = coreUrls[name];
      if (!url) throw new Error(`unknown core module: ${name}`);
      return WebAssembly.compileStreaming(fetch(url));
    },
    jdkPreopen: () =>
      ensureBundle("jdk", { onProgress: options.onDepsProgress }),
  };
}
