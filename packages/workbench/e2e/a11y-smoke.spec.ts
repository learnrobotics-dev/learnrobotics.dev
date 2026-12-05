import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { storyUrl } from "./helpers";

const stories = [
  "workbench-workbench--single-panel",
  "workbench-workbench--tab-stack-three-tabs",
  "workbench-workbench--two-panel-horizontal-split",
  "workbench-workbench--ide-layout",
];

for (const id of stories) {
  test(`axe critical violations: ${id}`, async ({ page }) => {
    await page.goto(storyUrl(id));
    await page.waitForSelector('[data-testid="wb-root"]');
    const results = await new AxeBuilder({ page }).analyze();
    const critical = results.violations.filter((v) => v.impact === "critical");
    expect(critical, JSON.stringify(critical, null, 2)).toHaveLength(0);
  });
}
