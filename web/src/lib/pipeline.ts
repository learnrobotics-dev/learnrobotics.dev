// Provider-driven implementation of the playground pipeline: TeaVM javac
// compiles Java source, the compiled classes run under ristretto_vm with a
// JDK mounted as a WASI preopen, and stdout streams through the onLog hook.
//
// Each compileAndRun builds its own WASIShim with an isolated filesystem +
// stdio. No module-level preview2-shim state is touched, so two concurrent
// pipelines (or two environments resolving the shim's submodules twice)
// don't collide.

import { WASIShim } from "@bytecodealliance/preview2-shim/instantiation";
import {
  InMemoryFilesystemAdapter,
  createFilesystem,
} from "@bytecodealliance/preview2-shim/filesystem";
import { instantiate as instantiateRistretto } from "@learnrobotics/runtime";
import { load as loadTeavm } from "@learnrobotics/teavm-compiler/compiler.wasm-runtime.js";
import type { SourceMap } from "@learnrobotics/vfs";
import type { FsNode } from "~/lib/bundles/stage";

export type CompiledClass = { name: string; bytes: Uint8Array };

export type Diagnostic = {
  readonly type: string;
  readonly severity: "error" | "warning" | "other";
  readonly message: string;
  readonly lineNumber: number;
  readonly columnNumber?: number;
  readonly fileName: string;
};

export type Providers = {
  teavmWasm: () => Promise<Uint8Array | ArrayBuffer>;
  teavmSdk: () => Promise<Uint8Array | ArrayBuffer>;
  // name is one of "runtime.core.wasm", "runtime.core2.wasm",
  // "runtime.core3.wasm".
  ristrettoCore: (name: string) => Promise<WebAssembly.Module>;
  // Returns the mount path, classpath, and in-memory FS tree for the JDK.
  // Implementations may cache the tree — it's a plain value passed by
  // reference to a per-run WASIShim, not shared module state.
  jdkPreopen: () => Promise<{
    mountPath: string;
    classpath: string[];
    tree: FsNode;
  }>;
};

export type PipelinePhase =
  | "fetching-deps"
  | "deps-ready"
  | "compiling"
  | "running";

export type PipelineHooks = {
  onPhase?: (phase: PipelinePhase) => void;
  onLog?: (line: string) => void;
};

export type PipelineInput = {
  files: SourceMap;
  /** Hint for picking the main class when multiple top-level classes exist. */
  activeFile?: string;
};

export type PipelineResult =
  | { ok: true; stdout: string; classes: CompiledClass[]; mainClass: string }
  | {
      ok: false;
      stage: "compile" | "pick-main" | "run";
      error: string;
      diagnostics?: Diagnostic[];
      stdout: string;
    };

type TeavmCompiler = {
  setSdk(content: Int8Array): void;
  clearSourceFiles(): void;
  clearInputClassFiles(): void;
  clearOutputFiles(): void;
  addSourceFile(name: string, content: string): void;
  onDiagnostic(cb: (d: Diagnostic) => void): unknown;
  compile(): boolean;
  listOutputFiles(): string[];
  getOutputFile(name: string): Int8Array | null;
};

type TeavmLoad = (
  bytes: Uint8Array | ArrayBuffer,
) => Promise<{ exports: { createCompiler(): TeavmCompiler } }>;

type RuntimeRoot = {
  run(
    javaHome: string,
    classpath: string[],
    userClasses: [string, Uint8Array][],
    mainClass: string,
  ): void;
};

function pickMainClass(
  classes: CompiledClass[],
  activeFile?: string,
): string | null {
  const outers = classes.filter(
    (c) => c.name.endsWith(".class") && !c.name.includes("$"),
  );
  if (outers.length === 0) return null;
  const toFqcn = (name: string) =>
    name.replace(/\.class$/, "").replace(/\//g, ".");
  if (activeFile) {
    const baseName = activeFile.replace(/.*\//, "").replace(/\.java$/, "");
    const match = outers.find((c) => {
      const fqcn = toFqcn(c.name);
      const simple = fqcn.includes(".")
        ? fqcn.slice(fqcn.lastIndexOf(".") + 1)
        : fqcn;
      return simple === baseName;
    });
    if (match) return toFqcn(match.name);
  }
  return toFqcn(outers[0].name);
}

async function compileSources(
  providers: Providers,
  files: SourceMap,
): Promise<
  | { ok: true; classes: CompiledClass[] }
  | { ok: false; diagnostics: Diagnostic[]; error: string }
> {
  const javaEntries = Object.entries(files).filter(([name]) =>
    name.endsWith(".java"),
  );
  if (javaEntries.length === 0) {
    return {
      ok: false,
      diagnostics: [],
      error: "no .java sources to compile",
    };
  }

  const [wasmBytes, sdkBytes] = await Promise.all([
    providers.teavmWasm(),
    providers.teavmSdk(),
  ]);
  const teavm = await (loadTeavm as TeavmLoad)(wasmBytes);
  const compiler = teavm.exports.createCompiler();
  const sdk =
    sdkBytes instanceof Uint8Array ? sdkBytes : new Uint8Array(sdkBytes);
  compiler.setSdk(new Int8Array(sdk.buffer, sdk.byteOffset, sdk.byteLength));

  const diagnostics: Diagnostic[] = [];
  compiler.onDiagnostic((d) => {
    diagnostics.push({
      type: d.type,
      severity: d.severity,
      message: d.message,
      lineNumber: d.lineNumber,
      columnNumber: d.columnNumber,
      fileName: d.fileName,
    });
  });

  compiler.clearSourceFiles();
  compiler.clearInputClassFiles();
  compiler.clearOutputFiles();
  for (const [name, content] of javaEntries) {
    compiler.addSourceFile(name, content);
  }

  const ok = compiler.compile();
  if (!ok) {
    const error =
      diagnostics
        .map(
          (d) =>
            `${d.fileName}:${d.lineNumber}${d.columnNumber ? ":" + d.columnNumber : ""} ${d.severity}: ${d.message}`,
        )
        .join("\n") || "compile failed (no diagnostics)";
    return { ok: false, diagnostics, error };
  }

  const classes: CompiledClass[] = compiler.listOutputFiles().map((name) => {
    const bytes = compiler.getOutputFile(name);
    if (!bytes)
      throw new Error(`teavm listed ${name} but getOutputFile returned null`);
    return {
      name,
      bytes: new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength),
    };
  });
  return { ok: true, classes };
}

// Replicates preview2-shim's internal consoleStream: assembles the
// wasm-emitted byte stream into whole lines and forwards each line to a
// writer. Not exported from the shim, so we duplicate it here — small,
// self-contained, and lets us pass a per-invocation writer into WASIShim
// instead of mutating cli.js's module-level handler.
function lineBufferedStream(writeLine: (line: string) => void) {
  const decoder = new TextDecoder();
  let pending = "";
  const emit = () => {
    const lines = pending.split("\n");
    pending = lines.pop() ?? "";
    for (const line of lines) {
      writeLine(line.endsWith("\r") ? line.slice(0, -1) : line);
    }
  };
  const flush = () => {
    pending += decoder.decode();
    if (pending) writeLine(pending);
    pending = "";
  };
  return {
    write(contents: Uint8Array) {
      pending += decoder.decode(contents, { stream: true });
      emit();
    },
    flush,
    blockingFlush() {
      flush();
    },
    drop: flush,
  };
}

export async function compileAndRun(
  input: PipelineInput,
  providers: Providers,
  hooks?: PipelineHooks,
): Promise<PipelineResult> {
  hooks?.onPhase?.("fetching-deps");
  const jdk = await providers.jdkPreopen();
  hooks?.onPhase?.("deps-ready");

  hooks?.onPhase?.("compiling");
  const compile = await compileSources(providers, input.files);
  if (!compile.ok) {
    return {
      ok: false,
      stage: "compile",
      error: compile.error,
      diagnostics: compile.diagnostics,
      stdout: "",
    };
  }

  const mainClass = pickMainClass(compile.classes, input.activeFile);
  if (!mainClass) {
    return {
      ok: false,
      stage: "pick-main",
      error:
        "compile ok, but could not find a .class to run. Output: " +
        compile.classes.map((c) => c.name).join(", "),
      stdout: "",
    };
  }

  hooks?.onPhase?.("running");
  const stdoutLines: string[] = [];
  const onLine = (line: string) => {
    // Rust tracing-subscriber emits JSON log lines; those are internal
    // diagnostics, not program stdout. Keep the rest.
    if (line.startsWith("{") && line.includes('"level"')) return;
    stdoutLines.push(line);
    hooks?.onLog?.(line);
  };

  // Construct the filesystem explicitly so WASIShim takes it as-is on the
  // `filesystem` field instead of calling `defaultFilesystem.createFilesystem`
  // itself. Under vitest/Node, WASIShim's internal `import * as wasi from
  // "@bytecodealliance/preview2-shim"` is loaded by Node without vitest's
  // transform, so the shim's own default picks the nodejs/* variant (host
  // paths) even when our aliases force our *direct* imports to browser/*.
  // Passing a ready-made in-memory filesystem sidesteps that entirely —
  // and keeps each run with its own disposable preopen.
  const filesystem = createFilesystem({
    adapter: new InMemoryFilesystemAdapter(),
    preopens: { [jdk.mountPath]: jdk.tree },
  });
  const shim = new WASIShim({
    filesystem,
    stdout: lineBufferedStream(onLine),
    stderr: lineBufferedStream(onLine),
  } as never);
  const imports = {
    ...shim.getImportObject(),
    "learnrobotics:runtime/host": { log: onLine },
  };
  const runtime = (await instantiateRistretto(
    ((name: string) => providers.ristrettoCore(name)) as never,
    imports as never,
  )) as RuntimeRoot;

  try {
    runtime.run(
      jdk.mountPath,
      jdk.classpath,
      compile.classes.map((c) => [c.name, c.bytes]),
      mainClass,
    );
  } catch (err) {
    return {
      ok: false,
      stage: "run",
      error: err instanceof Error ? err.message : String(err),
      stdout: stdoutLines.join("\n"),
    };
  }

  return {
    ok: true,
    stdout: stdoutLines.join("\n"),
    classes: compile.classes,
    mainClass,
  };
}
