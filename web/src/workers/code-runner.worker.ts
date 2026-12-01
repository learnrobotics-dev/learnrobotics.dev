/// <reference lib="webworker" />
import { compileAndRun, type PipelineHooks } from "~/lib/pipeline";
import { createBrowserProviders } from "~/lib/providers";
import type { Diagnostic } from "~/lib/pipeline";
import type { SourceMap } from "@learnrobotics/vfs";

export type RunRequest =
  | { type: "run"; files: SourceMap; activeFile: string }
  | { type: "prefetch" };

export type RunEvent =
  | { type: "phase"; phase: "fetching-deps" | "compiling" | "running" }
  | { type: "deps-ready" }
  | { type: "deps-progress"; received: number; total: number | null }
  | { type: "log"; message: string }
  | { type: "diagnostics"; diagnostics: Diagnostic[] }
  | { type: "done"; ok: true }
  | {
      type: "error";
      stage: "fetch-deps" | "compile" | "run" | "pick-main" | "unknown";
      message: string;
    };

const ctx = self as unknown as DedicatedWorkerGlobalScope;

function post(event: RunEvent): void {
  ctx.postMessage(event);
}

function makeHooks(): PipelineHooks {
  return {
    onPhase: (phase) => {
      if (phase === "deps-ready") {
        post({ type: "deps-ready" });
        return;
      }
      post({ type: "phase", phase });
    },
    onLog: (message) => post({ type: "log", message }),
  };
}

ctx.addEventListener("message", async (event: MessageEvent<RunRequest>) => {
  const req = event.data;
  if (!req) return;

  const providers = createBrowserProviders({
    onDepsProgress: (received, total) =>
      post({ type: "deps-progress", received, total }),
  });

  if (req.type === "prefetch") {
    post({ type: "phase", phase: "fetching-deps" });
    try {
      await providers.jdkPreopen();
      post({ type: "deps-ready" });
    } catch (err) {
      post({
        type: "error",
        stage: "fetch-deps",
        message: err instanceof Error ? err.message : String(err),
      });
    }
    return;
  }

  if (req.type !== "run") return;

  try {
    const result = await compileAndRun(
      { files: req.files, activeFile: req.activeFile },
      providers,
      makeHooks(),
    );
    if (result.ok) {
      post({ type: "done", ok: true });
      return;
    }
    if (result.stage === "compile" && result.diagnostics) {
      post({ type: "diagnostics", diagnostics: result.diagnostics });
    }
    post({ type: "error", stage: result.stage, message: result.error });
  } catch (err) {
    post({
      type: "error",
      stage: "unknown",
      message: err instanceof Error ? err.message : String(err),
    });
  }
});
