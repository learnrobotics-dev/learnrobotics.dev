import {
  createContext,
  createSignal,
  onCleanup,
  onMount,
  useContext,
  type Accessor,
  type JSX,
} from "solid-js";
import type { VFS } from "@learnrobotics/vfs";
import { createVFSStore } from "@learnrobotics/vfs-solid";
import type { Diagnostic, RunEvent, RunRequest } from "./protocol";

export type ConsoleTab = "stdout" | "compile" | "deps";
export type BundleState = "unknown" | "fetching" | "ready" | "failed";
export type RunState = "idle" | "compiling" | "running";

export type CodeRunnerStarter = {
  files: Record<string, string>;
  activeFile: string;
};

export type CodeRunnerStore = {
  /** Underlying virtual filesystem. Prefer this for new code; the file
   * methods below are kept for existing panes and will forward here. */
  vfs: VFS;
  files: Accessor<Record<string, string>>;
  activeFile: Accessor<string>;
  setActiveFile: (path: string) => void;
  setFileContent: (path: string, content: string) => void;
  /** Remove a path from the virtual FS. If the removed path was the active
   * file, caller is responsible for choosing the next active path. */
  deleteFile: (path: string) => void;
  /** Move a file's content to a new path and drop the old key. No-op if the
   * source doesn't exist or the destination already does. */
  renameFile: (oldPath: string, newPath: string) => void;
  /** Convenience: current file's content. */
  source: Accessor<string>;
  /** Convenience: write to activeFile. */
  setSource: (s: string) => void;

  stdout: Accessor<string>;
  diagnostics: Accessor<Diagnostic[]>;
  compileError: Accessor<string | null>;
  depsProgress: Accessor<{ received: number; total: number | null } | null>;

  bundleState: Accessor<BundleState>;
  runState: Accessor<RunState>;
  /** Seconds since the current run started. 0 when idle. */
  runElapsedSeconds: Accessor<number>;

  activeConsoleTab: Accessor<ConsoleTab>;
  setActiveConsoleTab: (id: ConsoleTab) => void;
  tabBadges: Accessor<Record<ConsoleTab, number>>;

  isBusy: Accessor<boolean>;
  onRun: () => void;
  onStop: () => void;
  retryDeps: () => void;
};

const CodeRunnerContext = createContext<CodeRunnerStore>();

export function useCodeRunner(): CodeRunnerStore {
  const ctx = useContext(CodeRunnerContext);
  if (!ctx) throw new Error("useCodeRunner outside provider");
  return ctx;
}

export type CodeRunnerProviderProps = {
  starter: CodeRunnerStarter;
  /** When present, the store spawns a Java worker on mount and routes
   * Run/Stop through it. Variants that only need the vfs (e.g. Wire)
   * omit this prop — `onRun`/`onStop`/`retryDeps` become no-ops and the
   * `runState`/`bundleState`/`diagnostics` signals stay at their idle
   * defaults. */
  createWorker?: () => Worker;
  children: JSX.Element;
};

export function CodeRunnerProvider(props: CodeRunnerProviderProps) {
  console.log("[CodeRunnerProvider] body", {
    starterFiles: Object.keys(props.starter.files ?? {}),
    activeFile: props.starter.activeFile,
  });
  if (typeof window !== "undefined") {
    // Grab every uncaught error / rejection so hydration mismatches,
    // Monaco import failures, etc. land somewhere visible.
    window.addEventListener(
      "error",
      (e) => {
        console.error("[window.error]", {
          message: e.message,
          filename: e.filename,
          lineno: e.lineno,
          colno: e.colno,
          error: e.error,
        });
      },
      { once: true },
    );
    window.addEventListener(
      "unhandledrejection",
      (e) => {
        console.error("[unhandledrejection]", {
          reason: e.reason,
          message:
            e.reason instanceof Error ? e.reason.message : String(e.reason),
          stack: e.reason instanceof Error ? e.reason.stack : undefined,
        });
      },
      { once: true },
    );
  }
  const {
    vfs,
    files,
    activeFile,
    setActiveFile,
    source,
    setSource,
    setFileContent,
    deleteFile,
    renameFile,
  } = createVFSStore({
    files: props.starter.files,
    activeFile: props.starter.activeFile,
  });
  const [stdout, setStdout] = createSignal("");
  const [diagnostics, setDiagnostics] = createSignal<Diagnostic[]>([]);
  const [compileError, setCompileError] = createSignal<string | null>(null);
  const [depsProgress, setDepsProgress] = createSignal<{
    received: number;
    total: number | null;
  } | null>(null);
  const [bundleState, setBundleState] = createSignal<BundleState>("unknown");
  const [runState, setRunState] = createSignal<RunState>("idle");
  const [runElapsedSeconds, setRunElapsedSeconds] = createSignal(0);
  let runStartedAt: number | null = null;
  let elapsedTimer: ReturnType<typeof setInterval> | null = null;

  function startElapsedTimer() {
    if (elapsedTimer) return;
    runStartedAt = Date.now();
    setRunElapsedSeconds(0);
    elapsedTimer = setInterval(() => {
      if (runStartedAt == null) return;
      setRunElapsedSeconds(Math.floor((Date.now() - runStartedAt) / 1000));
    }, 250);
  }

  function stopElapsedTimer() {
    if (elapsedTimer) {
      clearInterval(elapsedTimer);
      elapsedTimer = null;
    }
    runStartedAt = null;
    setRunElapsedSeconds(0);
  }
  const [activeConsoleTab, setActiveTabSignal] =
    createSignal<ConsoleTab>("stdout");
  const [tabBadges, setTabBadges] = createSignal<Record<ConsoleTab, number>>({
    stdout: 0,
    compile: 0,
    deps: 0,
  });

  // Once the user clicks a tab, auto-promote stops until the next Run.
  let stickyActive = false;
  let sawFirstLogThisRun = false;

  function autoPromote(id: ConsoleTab) {
    if (stickyActive) {
      if (activeConsoleTab() !== id) bumpBadge(id);
      return;
    }
    if (activeConsoleTab() !== id) setActiveTabSignal(id);
  }

  function bumpBadge(id: ConsoleTab) {
    setTabBadges((prev) => ({ ...prev, [id]: prev[id] + 1 }));
  }

  function setActiveConsoleTab(id: ConsoleTab) {
    stickyActive = true;
    setActiveTabSignal(id);
    setTabBadges((prev) => ({ ...prev, [id]: 0 }));
  }

  let worker: Worker | null = null;

  function ensureWorker(): Worker | null {
    if (worker) return worker;
    if (!props.createWorker) return null;
    const w = props.createWorker();
    w.addEventListener("message", (event: MessageEvent<RunEvent>) => {
      const msg = event.data;
      switch (msg.type) {
        case "phase":
          if (msg.phase === "fetching-deps") {
            setBundleState("fetching");
            autoPromote("deps");
          } else if (msg.phase === "compiling") {
            setRunState("compiling");
          } else if (msg.phase === "running") {
            setRunState("running");
          }
          break;
        case "deps-ready":
          setBundleState("ready");
          break;
        case "deps-progress":
          setDepsProgress({ received: msg.received, total: msg.total });
          break;
        case "log":
          setStdout((prev) => prev + msg.message + "\n");
          if (!sawFirstLogThisRun) {
            sawFirstLogThisRun = true;
            autoPromote("stdout");
          }
          break;
        case "diagnostics":
          setDiagnostics(msg.diagnostics);
          autoPromote("compile");
          break;
        case "error":
          if (msg.stage === "fetch-deps") {
            setBundleState("failed");
            autoPromote("deps");
          } else {
            setCompileError(msg.message);
            autoPromote("compile");
          }
          setRunState("idle");
          stopElapsedTimer();
          break;
        case "done":
          setRunState("idle");
          stopElapsedTimer();
          break;
        case "stopped":
          // Response to onStop(): inner was terminated; outer kept
          // byte caches so the next Run is warm. UI returns to idle.
          setRunState("idle");
          stopElapsedTimer();
          break;
      }
    });
    w.addEventListener("error", (event: ErrorEvent) => {
      setCompileError(event.message || "worker crashed");
      setRunState("idle");
      stopElapsedTimer();
      if (bundleState() === "fetching") setBundleState("failed");
    });
    worker = w;
    return w;
  }

  onMount(() => {
    // Worker-less mounts (e.g. Wire variant) skip the prefetch entirely.
    ensureWorker()?.postMessage({ type: "prefetch" } satisfies RunRequest);
  });

  onCleanup(() => {
    worker?.terminate();
    worker = null;
    stopElapsedTimer();
  });

  function isBusy() {
    return runState() !== "idle" || bundleState() === "fetching";
  }

  function onRun() {
    if (isBusy()) return;
    setStdout("");
    setCompileError(null);
    setDiagnostics([]);
    stickyActive = false;
    sawFirstLogThisRun = false;
    setTabBadges({ stdout: 0, compile: 0, deps: 0 });
    if (bundleState() !== "ready") setBundleState("fetching");
    startElapsedTimer();
    // "Main.java" is the fixed entrypoint for the editor — regardless of
    // which file the user has in focus, Run always invokes the class in
    // Main.java. If a lesson ever needs a different main, that's a
    // different variant (e.g. a test-runner variant).
    ensureWorker()?.postMessage({
      type: "run",
      files: files(),
      activeFile: "Main.java",
    } satisfies RunRequest);
  }

  function onStop() {
    // Send the shared-worker `stop` message so the inner (holding the
    // live ristretto) is terminated while the outer keeps its byte
    // caches + compiled Modules. Next Run is warm, not cold. (Before
    // this change we `worker.terminate()`d the outer too, which was a
    // full reset on every click.)
    worker?.postMessage({ type: "stop" } satisfies RunRequest);
    setRunState("idle");
    stopElapsedTimer();
  }

  function retryDeps() {
    if (worker) {
      worker.terminate();
      worker = null;
    }
    setBundleState("unknown");
    setDepsProgress(null);
    ensureWorker()?.postMessage({ type: "prefetch" } satisfies RunRequest);
  }

  const store: CodeRunnerStore = {
    vfs,
    files,
    activeFile,
    setActiveFile,
    setFileContent,
    deleteFile,
    renameFile,
    source,
    setSource,
    stdout,
    diagnostics,
    compileError,
    depsProgress,
    bundleState,
    runState,
    runElapsedSeconds,
    activeConsoleTab,
    setActiveConsoleTab,
    tabBadges,
    isBusy,
    onRun,
    onStop,
    retryDeps,
  };

  return (
    <CodeRunnerContext.Provider value={store}>
      {props.children}
    </CodeRunnerContext.Provider>
  );
}
