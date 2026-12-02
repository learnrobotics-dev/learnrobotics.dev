export type LessonSizeEntry = {
  slug: string;
  bytes: number;
  chunk: string;
};

export type UnitSizeEntry = {
  slug: string;
  total: number;
  lessons: LessonSizeEntry[];
};

export type LessonSizeManifest = {
  units: UnitSizeEntry[];
  total: number;
};

const EMPTY: LessonSizeManifest = { units: [], total: 0 };

let cached: Promise<LessonSizeManifest> | null = null;

export function loadSizeManifest(): Promise<LessonSizeManifest> {
  if (typeof fetch === "undefined") return Promise.resolve(EMPTY);
  if (!cached) {
    cached = fetch("/lesson-sizes.json", { credentials: "same-origin" })
      .then((r) => (r.ok ? (r.json() as Promise<LessonSizeManifest>) : EMPTY))
      .catch(() => EMPTY);
  }
  return cached;
}

export function findUnitSize(
  m: LessonSizeManifest | undefined,
  unitSlug: string,
): UnitSizeEntry | undefined {
  return m?.units.find((u) => u.slug === unitSlug);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
