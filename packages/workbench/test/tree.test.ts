import { describe, expect, it } from "vitest";
import {
  applyDrop,
  collectStackIds,
  findStackById,
  findStackContainingTab,
  insertTab,
  normalizeLayout,
  removeTab,
  setActiveTab,
  splitStackWithTab,
  stack,
  split,
} from "../src/tree";

describe("stack/split constructors", () => {
  it("defaults active tab to the first", () => {
    const s = stack(["a", "b", "c"]);
    expect(s.active).toBe("a");
    expect(s.tabs).toEqual(["a", "b", "c"]);
  });

  it("refuses an empty stack", () => {
    expect(() => stack([])).toThrow();
  });

  it("normalises split sizes to sum to 100", () => {
    const s = split(
      "horizontal",
      [stack(["a"]), stack(["b"]), stack(["c"])],
      [1, 2, 1],
    );
    expect(s.sizes.reduce((x, y) => x + y, 0)).toBeCloseTo(100);
    expect(s.sizes[1]).toBeCloseTo(50);
  });

  it("falls back to even sizes when sizes length mismatches", () => {
    const s = split("horizontal", [stack(["a"]), stack(["b"])]);
    expect(s.sizes).toEqual([50, 50]);
  });
});

describe("findStackById", () => {
  it("returns a nested stack by id", () => {
    const root = split(
      "horizontal",
      [stack(["a"], "a", "left"), stack(["b"], "b", "right")],
      undefined,
      "root",
    );
    expect(findStackById(root, "right")?.tabs).toEqual(["b"]);
    expect(findStackById(root, "missing")).toBeNull();
  });
});

describe("findStackContainingTab", () => {
  it("locates a tab across splits", () => {
    const root = split("horizontal", [
      stack(["a", "b"], "a", "L"),
      stack(["c"], "c", "R"),
    ]);
    expect(findStackContainingTab(root, "b")?.id).toBe("L");
    expect(findStackContainingTab(root, "c")?.id).toBe("R");
    expect(findStackContainingTab(root, "zz")).toBeNull();
  });
});

describe("insertTab / removeTab / setActiveTab", () => {
  it("inserts at index and activates", () => {
    const next = insertTab(stack(["a", "b"], "a", "L"), "L", "c", 1);
    expect(next.kind).toBe("stack");
    if (next.kind !== "stack") return;
    expect(next.tabs).toEqual(["a", "c", "b"]);
    expect(next.active).toBe("c");
  });

  it("insert without activate keeps previous active", () => {
    const next = insertTab(
      stack(["a", "b"], "a", "L"),
      "L",
      "c",
      1,
      { activate: false },
    );
    if (next.kind !== "stack") return;
    expect(next.active).toBe("a");
  });

  it("clamps insertion index", () => {
    const next = insertTab(stack(["a"], "a", "L"), "L", "c", 999);
    if (next.kind !== "stack") return;
    expect(next.tabs).toEqual(["a", "c"]);
  });

  it("removes a tab and re-points active when needed", () => {
    const next = removeTab(stack(["a", "b", "c"], "b", "L"), "L", "b");
    if (next.kind !== "stack") return;
    expect(next.tabs).toEqual(["a", "c"]);
    expect(next.active).toBe("a");
  });

  it("removeTab is identity for unknown tab", () => {
    const start = stack(["a"], "a", "L");
    expect(removeTab(start, "L", "zz")).toBe(start);
  });

  it("setActiveTab updates active or is identity", () => {
    const start = stack(["a", "b"], "a", "L");
    const next = setActiveTab(start, "L", "b");
    if (next.kind !== "stack") return;
    expect(next.active).toBe("b");
    expect(setActiveTab(start, "L", "a")).toBe(start);
    expect(setActiveTab(start, "L", "zz")).toBe(start);
  });
});

describe("splitStackWithTab", () => {
  const base = stack(["target"], "target", "T");

  it("creates horizontal split with new tab on the left", () => {
    const next = splitStackWithTab(base, "T", "new", "left");
    expect(next.kind).toBe("split");
    if (next.kind !== "split") return;
    expect(next.direction).toBe("horizontal");
    const [first, second] = next.children;
    expect(first.kind).toBe("stack");
    if (first.kind !== "stack") return;
    expect(first.tabs).toEqual(["new"]);
    expect(second).toBe(base);
  });

  it("right edge places the new stack after the target", () => {
    const next = splitStackWithTab(base, "T", "new", "right");
    if (next.kind !== "split") return;
    expect(next.children[0]).toBe(base);
    const trailing = next.children[1];
    if (trailing.kind !== "stack") return;
    expect(trailing.tabs).toEqual(["new"]);
  });

  it("top / bottom produce vertical splits", () => {
    const top = splitStackWithTab(base, "T", "new", "top");
    const bottom = splitStackWithTab(base, "T", "new", "bottom");
    if (top.kind !== "split" || bottom.kind !== "split") return;
    expect(top.direction).toBe("vertical");
    expect(bottom.direction).toBe("vertical");
  });
});

describe("normalizeLayout", () => {
  it("drops empty stacks and re-balances", () => {
    const root = split(
      "horizontal",
      [stack([""], "", "A"), stack(["x"], "x", "B")],
      [50, 50],
    );
    // Build an empty stack manually by removing its only tab.
    const withEmpty = removeTab(root, "A", "") as typeof root;
    const normalized = normalizeLayout(withEmpty);
    expect(normalized.kind).toBe("stack");
    if (normalized.kind !== "stack") return;
    expect(normalized.id).toBe("B");
  });

  it("flattens a split that ends up with one child", () => {
    const root = split("horizontal", [
      stack(["a"], "a", "A"),
      stack(["b"], "b", "B"),
    ]);
    const removed = removeTab(root, "A", "a");
    const normalized = normalizeLayout(removed);
    expect(normalized.kind).toBe("stack");
  });

  it("inlines nested same-direction splits", () => {
    const inner = split(
      "horizontal",
      [stack(["a"], "a", "A"), stack(["b"], "b", "B")],
      [30, 70],
    );
    const outer = split("horizontal", [inner, stack(["c"], "c", "C")], [60, 40]);
    const normalized = normalizeLayout(outer);
    if (normalized.kind !== "split") throw new Error("expected split");
    expect(normalized.children.length).toBe(3);
    expect(collectStackIds(normalized)).toEqual(["A", "B", "C"]);
    expect(normalized.sizes.reduce((a, b) => a + b, 0)).toBeCloseTo(100);
  });

  it("is idempotent", () => {
    const layout = split(
      "horizontal",
      [stack(["a"], "a"), stack(["b"], "b")],
      [60, 40],
    );
    const once = normalizeLayout(layout);
    const twice = normalizeLayout(once);
    expect(twice).toEqual(once);
  });
});

describe("applyDrop", () => {
  it("is a no-op for own-stack center drop", () => {
    const layout = stack(["a", "b"], "a", "L");
    const next = applyDrop(layout, "L", "a", {
      stackId: "L",
      zone: { kind: "center" },
    });
    expect(next).toBe(layout);
  });

  it("reorder within source stack adjusts for removal index", () => {
    const layout = stack(["a", "b", "c"], "a", "L");
    const next = applyDrop(layout, "L", "a", {
      stackId: "L",
      zone: { kind: "reorder", index: 2 },
    });
    if (next.kind !== "stack") throw new Error("expected stack");
    expect(next.tabs).toEqual(["b", "a", "c"]);
  });

  it("reorder across stacks moves the tab", () => {
    const layout = split(
      "horizontal",
      [stack(["a", "b"], "a", "L"), stack(["c", "d"], "c", "R")],
      [50, 50],
    );
    const next = applyDrop(layout, "L", "a", {
      stackId: "R",
      zone: { kind: "reorder", index: 1 },
    });
    if (next.kind !== "split") throw new Error("expected split");
    const L = findStackById(next, "L");
    const R = findStackById(next, "R");
    expect(L?.tabs).toEqual(["b"]);
    expect(R?.tabs).toEqual(["c", "a", "d"]);
  });

  it("edge drop replaces target with a split", () => {
    const layout = split(
      "horizontal",
      [stack(["a", "b"], "a", "L"), stack(["c"], "c", "R")],
      [50, 50],
    );
    const next = applyDrop(layout, "L", "a", {
      stackId: "R",
      zone: { kind: "edge", edge: "right" },
    });
    // L now has only "b"; R was wrapped in a horizontal split with "a" on the right.
    const L = findStackContainingTab(next, "b");
    expect(L?.tabs).toEqual(["b"]);
    const movedTo = findStackContainingTab(next, "a");
    expect(movedTo?.tabs).toEqual(["a"]);
  });

  it("edge drop that empties the source collapses it", () => {
    const layout = split(
      "horizontal",
      [stack(["a"], "a", "L"), stack(["c"], "c", "R")],
      [50, 50],
    );
    const next = applyDrop(layout, "L", "a", {
      stackId: "R",
      zone: { kind: "edge", edge: "right" },
    });
    // L had only "a"; removing it collapses L, then the split gets inlined.
    expect(findStackById(next, "L")).toBeNull();
    expect(findStackContainingTab(next, "a")?.tabs).toEqual(["a"]);
    expect(findStackContainingTab(next, "c")?.tabs).toEqual(["c"]);
  });

  it("center drop appends to target's tab list", () => {
    const layout = split(
      "horizontal",
      [stack(["a", "b"], "a", "L"), stack(["c"], "c", "R")],
      [50, 50],
    );
    const next = applyDrop(layout, "L", "a", {
      stackId: "R",
      zone: { kind: "center" },
    });
    const R = findStackById(next, "R");
    expect(R?.tabs).toEqual(["c", "a"]);
  });
});
