import { createSignal, onCleanup, onMount, type Accessor } from "solid-js";
import { loadSizeManifest } from "./size-manifest";

// Must match sw.ts
const PROGRESS_CHANNEL = "offline-progress";
const LESSON_CACHE = "lesson-assets";

export type UnitDownloadedStatus = {
  total: number;
  cached: number;
  state: "none" | "partial" | "all";
};

async function listCachedChunks(): Promise<Set<string>> {
  if (typeof caches === "undefined") return new Set();
  try {
    const cache = await caches.open(LESSON_CACHE);
    const keys = await cache.keys();
    const set = new Set<string>();
    for (const req of keys) {
      try {
        set.add(new URL(req.url).pathname);
      } catch {
        /* ignore malformed */
      }
    }
    return set;
  } catch {
    return new Set();
  }
}

function matchesChunk(cachedPaths: Set<string>, chunk: string): boolean {
  // Vite emits chunks with content hashes and may land under /assets/ or
  // elsewhere depending on build config. Match by filename suffix.
  const suffix = chunk.startsWith("/") ? chunk : `/${chunk}`;
  for (const p of cachedPaths) {
    if (p.endsWith(suffix) || p.endsWith(chunk)) return true;
  }
  return false;
}

export function createUnitDownloadedStatus(
  unitSlug: Accessor<string>,
): Accessor<UnitDownloadedStatus> {
  const [status, setStatus] = createSignal<UnitDownloadedStatus>({
    total: 0,
    cached: 0,
    state: "none",
  });

  const recompute = async () => {
    try {
      const [manifest, cachedPaths] = await Promise.all([
        loadSizeManifest(),
        listCachedChunks(),
      ]);
      const unit = manifest.units.find((u) => u.slug === unitSlug());
      if (!unit) {
        setStatus({ total: 0, cached: 0, state: "none" });
        return;
      }
      const total = unit.lessons.length;
      let cached = 0;
      for (const l of unit.lessons) {
        if (matchesChunk(cachedPaths, l.chunk)) cached += 1;
      }
      const state: UnitDownloadedStatus["state"] =
        cached === 0 ? "none" : cached >= total ? "all" : "partial";
      setStatus({ total, cached, state });
    } catch {
      setStatus({ total: 0, cached: 0, state: "none" });
    }
  };

  onMount(() => {
    void recompute();
    if (typeof BroadcastChannel === "undefined") return;
    const bc = new BroadcastChannel(PROGRESS_CHANNEL);
    bc.onmessage = () => void recompute();
    onCleanup(() => bc.close());
  });

  return status;
}
