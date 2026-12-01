import { describe, expect, it, vi } from "vitest";
import {
  MAX_PATH_LENGTH,
  MAX_VFS_BYTES,
  VFSValidationError,
  createInMemoryVFS,
  parseVFSJson,
  serializeVFS,
  validateSourceMap,
} from "../src";

describe("createInMemoryVFS", () => {
  it("writes and reads files", () => {
    const vfs = createInMemoryVFS({ "a.txt": "hi" });
    expect(vfs.read("a.txt")).toBe("hi");
    vfs.write("b.txt", "yo");
    expect(vfs.list().sort()).toEqual(["a.txt", "b.txt"]);
    expect(vfs.snapshot()).toEqual({ "a.txt": "hi", "b.txt": "yo" });
  });

  it("renames files but refuses to clobber an existing destination", () => {
    const vfs = createInMemoryVFS({ a: "1", b: "2" });
    vfs.rename("a", "c");
    expect(vfs.list().sort()).toEqual(["b", "c"]);
    vfs.rename("c", "b");
    expect(vfs.read("b")).toBe("2");
    expect(vfs.read("c")).toBe("1");
  });

  it("notifies subscribers for write/rename/delete", () => {
    const vfs = createInMemoryVFS();
    const listener = vi.fn();
    const unsubscribe = vfs.subscribe(listener);
    vfs.write("a", "1");
    vfs.rename("a", "b");
    vfs.delete("b");
    expect(listener).toHaveBeenNthCalledWith(1, { type: "write", path: "a" });
    expect(listener).toHaveBeenNthCalledWith(2, {
      type: "rename",
      from: "a",
      to: "b",
    });
    expect(listener).toHaveBeenNthCalledWith(3, { type: "delete", path: "b" });
    unsubscribe();
    vfs.write("c", "nope");
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it("snapshot is not a live view", () => {
    const vfs = createInMemoryVFS({ a: "1" });
    const snap = vfs.snapshot();
    vfs.write("a", "2");
    expect(snap.a).toBe("1");
  });
});

describe("validateSourceMap", () => {
  it("accepts a plain Record<string, string>", () => {
    expect(validateSourceMap({ "a.txt": "hi", "b.txt": "" })).toEqual({
      "a.txt": "hi",
      "b.txt": "",
    });
  });

  it("rejects non-objects", () => {
    for (const bad of [null, "string", 42, [], undefined]) {
      expect(() => validateSourceMap(bad)).toThrow(VFSValidationError);
    }
    try {
      validateSourceMap(null);
    } catch (err) {
      expect((err as VFSValidationError).reason).toBe("not-object");
    }
  });

  it("rejects non-string values", () => {
    try {
      validateSourceMap({ a: 1 });
      throw new Error("expected throw");
    } catch (err) {
      expect(err).toBeInstanceOf(VFSValidationError);
      expect((err as VFSValidationError).reason).toBe("value-not-string");
    }
  });

  it("rejects empty paths", () => {
    try {
      validateSourceMap({ "": "x" });
      throw new Error("expected throw");
    } catch (err) {
      expect((err as VFSValidationError).reason).toBe("path-empty");
    }
  });

  it("rejects paths over MAX_PATH_LENGTH", () => {
    const path = "a".repeat(MAX_PATH_LENGTH + 1);
    try {
      validateSourceMap({ [path]: "x" });
      throw new Error("expected throw");
    } catch (err) {
      expect((err as VFSValidationError).reason).toBe("path-too-long");
    }
  });

  it("rejects payloads over MAX_VFS_BYTES", () => {
    const big = "x".repeat(MAX_VFS_BYTES);
    try {
      validateSourceMap({ "a.txt": big });
      throw new Error("expected throw");
    } catch (err) {
      expect((err as VFSValidationError).reason).toBe("too-large");
    }
  });
});

describe("serializeVFS / parseVFSJson", () => {
  it("round-trips through JSON", () => {
    const vfs = createInMemoryVFS({ "a.txt": "hi", "b.txt": "yo" });
    const json = serializeVFS(vfs);
    expect(parseVFSJson(json)).toEqual({ "a.txt": "hi", "b.txt": "yo" });
  });

  it("parseVFSJson rejects malformed JSON", () => {
    try {
      parseVFSJson("{ not json");
      throw new Error("expected throw");
    } catch (err) {
      expect(err).toBeInstanceOf(VFSValidationError);
    }
  });
});
