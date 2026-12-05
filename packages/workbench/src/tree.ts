import type { Edge, PanelLayout, SplitNode, StackNode } from "./types";

let counter = 0;
export function makeId(prefix = "n"): string {
  counter += 1;
  return `${prefix}_${counter.toString(36)}`;
}

export function resetIdCounter(): void {
  counter = 0;
}

export function stack(
  tabs: readonly string[],
  active?: string,
  id?: string,
): StackNode {
  if (tabs.length === 0) {
    throw new Error("stack(): refusing to build an empty stack");
  }
  return {
    kind: "stack",
    id: id ?? makeId("stack"),
    tabs,
    active: active ?? tabs[0],
  };
}

export function split(
  direction: "horizontal" | "vertical",
  children: readonly PanelLayout[],
  sizes?: readonly number[],
  id?: string,
): SplitNode {
  if (children.length === 0) {
    throw new Error("split(): refusing to build a split with no children");
  }
  const resolved =
    sizes && sizes.length === children.length
      ? normalizeSizes(sizes)
      : evenSizes(children.length);
  return {
    kind: "split",
    id: id ?? makeId("split"),
    direction,
    children,
    sizes: resolved,
  };
}

function evenSizes(n: number): number[] {
  const s = 100 / n;
  return Array.from({ length: n }, () => s);
}

function normalizeSizes(sizes: readonly number[]): number[] {
  const total = sizes.reduce((a, b) => a + b, 0);
  if (total <= 0) return evenSizes(sizes.length);
  return sizes.map((s) => (s / total) * 100);
}

export function findStackById(
  layout: PanelLayout,
  stackId: string,
): StackNode | null {
  if (layout.kind === "stack") {
    return layout.id === stackId ? layout : null;
  }
  for (const child of layout.children) {
    const hit = findStackById(child, stackId);
    if (hit) return hit;
  }
  return null;
}

export function findStackContainingTab(
  layout: PanelLayout,
  tabId: string,
): StackNode | null {
  if (layout.kind === "stack") {
    return layout.tabs.includes(tabId) ? layout : null;
  }
  for (const child of layout.children) {
    const hit = findStackContainingTab(child, tabId);
    if (hit) return hit;
  }
  return null;
}

/** Map every stack in the tree. Returning the same reference skips rebuilds. */
function mapStacks(
  layout: PanelLayout,
  fn: (node: StackNode) => StackNode,
): PanelLayout {
  if (layout.kind === "stack") {
    const next = fn(layout);
    return next === layout ? layout : next;
  }
  const nextChildren = layout.children.map((c) => mapStacks(c, fn));
  const changed = nextChildren.some((c, i) => c !== layout.children[i]);
  return changed
    ? { ...layout, children: nextChildren as readonly PanelLayout[] }
    : layout;
}

export function removeTab(
  layout: PanelLayout,
  stackId: string,
  tabId: string,
): PanelLayout {
  return mapStacks(layout, (node) => {
    if (node.id !== stackId) return node;
    if (!node.tabs.includes(tabId)) return node;
    const tabs = node.tabs.filter((t) => t !== tabId);
    if (tabs.length === 0) {
      return { ...node, tabs, active: "" };
    }
    const active = node.active === tabId ? tabs[0] : node.active;
    return { ...node, tabs, active };
  });
}

export function insertTab(
  layout: PanelLayout,
  stackId: string,
  tabId: string,
  index: number,
  opts?: { activate?: boolean },
): PanelLayout {
  return mapStacks(layout, (node) => {
    if (node.id !== stackId) return node;
    if (node.tabs.includes(tabId)) return node;
    const clamped = Math.max(0, Math.min(index, node.tabs.length));
    const tabs = [
      ...node.tabs.slice(0, clamped),
      tabId,
      ...node.tabs.slice(clamped),
    ];
    const active = opts?.activate === false ? node.active : tabId;
    return { ...node, tabs, active };
  });
}

export function setActiveTab(
  layout: PanelLayout,
  stackId: string,
  tabId: string,
): PanelLayout {
  return mapStacks(layout, (node) => {
    if (node.id !== stackId) return node;
    if (!node.tabs.includes(tabId)) return node;
    if (node.active === tabId) return node;
    return { ...node, active: tabId };
  });
}

/**
 * Switch whichever stack currently owns `tabId` to show it. Returns the
 * input unchanged if the tab doesn't exist or is already active. Lets
 * callers steer focus without needing to know the parent stack's id
 * (e.g. "jump to Problems on new diagnostic", "replay focuses the editor
 * tab the author had open at this timestamp").
 */
export function focusTab(layout: PanelLayout, tabId: string): PanelLayout {
  const stack = findStackContainingTab(layout, tabId);
  if (!stack || stack.active === tabId) return layout;
  return setActiveTab(layout, stack.id, tabId);
}

/**
 * Replace the target stack with a new split that places the moving tab on
 * the requested side. Caller is responsible for also removing the tab from
 * its source stack (use `removeTab` then `splitStackWithTab`, then
 * `normalizeLayout`).
 */
export function splitStackWithTab(
  layout: PanelLayout,
  targetStackId: string,
  movingTabId: string,
  edge: Edge,
): PanelLayout {
  const target = findStackById(layout, targetStackId);
  if (!target) return layout;
  const direction: "horizontal" | "vertical" =
    edge === "left" || edge === "right" ? "horizontal" : "vertical";
  const newStack = stack([movingTabId], movingTabId);
  const children: PanelLayout[] =
    edge === "left" || edge === "top"
      ? [newStack, target]
      : [target, newStack];
  const newSplit = split(direction, children, [50, 50]);
  return replaceNode(layout, targetStackId, newSplit);
}

function replaceNode(
  layout: PanelLayout,
  id: string,
  replacement: PanelLayout,
): PanelLayout {
  if (layout.kind === "stack") {
    return layout.id === id ? replacement : layout;
  }
  if (layout.id === id) return replacement;
  const nextChildren = layout.children.map((c) => replaceNode(c, id, replacement));
  const changed = nextChildren.some((c, i) => c !== layout.children[i]);
  return changed
    ? { ...layout, children: nextChildren as readonly PanelLayout[] }
    : layout;
}

/**
 * Collapse empty stacks, flatten single-child splits, re-balance sizes, and
 * inline nested splits with the same direction. Idempotent.
 */
export function normalizeLayout(layout: PanelLayout): PanelLayout {
  if (layout.kind === "stack") {
    return layout;
  }

  const normalizedChildren = layout.children
    .map((c) => normalizeLayout(c))
    .filter((c) => !(c.kind === "stack" && c.tabs.length === 0));

  // Inline same-direction nested splits.
  const flat: PanelLayout[] = [];
  const flatSizes: number[] = [];
  normalizedChildren.forEach((child, i) => {
    const size = layout.sizes[i] ?? 100 / normalizedChildren.length;
    if (child.kind === "split" && child.direction === layout.direction) {
      const subTotal = child.sizes.reduce((a, b) => a + b, 0) || 1;
      child.children.forEach((grand, j) => {
        flat.push(grand);
        flatSizes.push((child.sizes[j] / subTotal) * size);
      });
    } else {
      flat.push(child);
      flatSizes.push(size);
    }
  });

  if (flat.length === 0) {
    // Entire split collapsed — surface an empty stack as a signal to caller.
    return stack([""]);
  }
  if (flat.length === 1) {
    return flat[0];
  }

  return {
    ...layout,
    children: flat,
    sizes: normalizeSizes(flatSizes),
  };
}

/**
 * Move a tab from one stack to a drop zone. Returns the next normalized
 * layout. Resolves the five outcomes documented in the phase 2 plan.
 */
export function applyDrop(
  layout: PanelLayout,
  sourceStackId: string,
  tabId: string,
  target: {
    stackId: string;
    zone:
      | { kind: "reorder"; index: number }
      | { kind: "center" }
      | { kind: "edge"; edge: Edge };
  },
): PanelLayout {
  // No-op: dragging a tab back onto its own stack's center is identity.
  if (
    target.zone.kind === "center" &&
    sourceStackId === target.stackId
  ) {
    return layout;
  }

  // Reorder within the same stack: translate to remove-then-insert, but keep
  // the index correct when the removed tab sits before the drop index.
  if (
    target.zone.kind === "reorder" &&
    sourceStackId === target.stackId
  ) {
    const srcStack = findStackById(layout, sourceStackId);
    if (!srcStack) return layout;
    const currentIndex = srcStack.tabs.indexOf(tabId);
    if (currentIndex === -1) return layout;
    let insertAt = target.zone.index;
    if (currentIndex < insertAt) insertAt -= 1;
    if (insertAt === currentIndex) return layout;
    const removed = removeTab(layout, sourceStackId, tabId);
    return normalizeLayout(
      insertTab(removed, sourceStackId, tabId, insertAt),
    );
  }

  const removed = removeTab(layout, sourceStackId, tabId);

  if (target.zone.kind === "reorder") {
    return normalizeLayout(
      insertTab(removed, target.stackId, tabId, target.zone.index),
    );
  }

  if (target.zone.kind === "center") {
    const dest = findStackById(removed, target.stackId);
    const insertAt = dest ? dest.tabs.length : 0;
    return normalizeLayout(
      insertTab(removed, target.stackId, tabId, insertAt),
    );
  }

  // Edge split.
  return normalizeLayout(
    splitStackWithTab(removed, target.stackId, tabId, target.zone.edge),
  );
}

/** Compute every stack id in a layout, for test introspection. */
export function collectStackIds(layout: PanelLayout): string[] {
  if (layout.kind === "stack") return [layout.id];
  return layout.children.flatMap(collectStackIds);
}
