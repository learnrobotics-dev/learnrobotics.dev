import type { Page } from "@playwright/test";

export function storyUrl(id: string): string {
  return `/iframe.html?args=&id=${id}&viewMode=story`;
}

/**
 * Drag-and-drop simulation that drives solid-dnd's pointer sensor via raw
 * mouse events. solid-dnd listens for pointerdown / pointermove / pointerup
 * at the document level; Playwright's `page.mouse` emits both mouse and
 * pointer events, so this is sufficient.
 *
 * Moves through an intermediate point to give solid-dnd enough motion to
 * register the sensor start (its default threshold is a few pixels).
 */
export async function dragFromTo(
  page: Page,
  from: { x: number; y: number },
  to: { x: number; y: number },
  steps = 15,
): Promise<void> {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  // first micro-nudge to trip the sensor activation threshold
  await page.mouse.move(from.x + 8, from.y + 8, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps });
  // Settle at destination with a couple of extra ticks so the drag-over
  // handler latches the right zone.
  await page.waitForTimeout(80);
  await page.mouse.up();
}

export async function readDebug<T = unknown>(page: Page): Promise<T> {
  return page.evaluate(() => {
    const g = window as unknown as { __workbenchDebug__?: () => unknown };
    if (!g.__workbenchDebug__) {
      throw new Error("__workbenchDebug__ not installed on window");
    }
    return g.__workbenchDebug__() as T;
  });
}
