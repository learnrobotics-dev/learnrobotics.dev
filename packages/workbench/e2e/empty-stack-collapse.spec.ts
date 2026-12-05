import { expect, test } from "@playwright/test";
import { dragFromTo, readDebug, storyUrl } from "./helpers";
import { findStackById, findStackContainingTab } from "../src/tree";
import type { PanelLayout } from "../src/types";

test("empty source stack collapses when its only tab is dragged out", async ({
  page,
}) => {
  await page.goto(storyUrl("workbench-workbench--two-panel-horizontal-split"));
  await page.waitForSelector('[data-testid="wb-stack-L"]');

  const sourceTab = page.locator('[data-stack-id="L"][data-tab-id="editor"]');
  const targetStack = page.locator('[data-testid="wb-stack-R"]');
  const sb = await sourceTab.boundingBox();
  const tb = await targetStack.boundingBox();
  if (!sb || !tb) throw new Error("missing boxes");

  // Drop into the center of the right stack (merge, no split).
  await dragFromTo(
    page,
    { x: sb.x + sb.width / 2, y: sb.y + sb.height / 2 },
    { x: tb.x + tb.width / 2, y: tb.y + tb.height * 0.6 },
  );

  const layout = await readDebug<PanelLayout>(page);
  // Normalize should have collapsed L and flattened the single-child split.
  expect(findStackById(layout, "L")).toBeNull();
  const withEditor = findStackContainingTab(layout, "editor");
  expect(withEditor?.tabs).toContain("editor");
  expect(withEditor?.tabs).toContain("terminal");
});
