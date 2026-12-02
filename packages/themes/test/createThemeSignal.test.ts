// jsdom test: MutationObserver fires when <html>[data-palette] changes,
// signal updates with the matching built-in theme.

import { describe, it, expect, beforeEach } from "vitest";
import { createRoot } from "solid-js";
import { createThemeSignal } from "../src/createThemeSignal";
import { applyPalette } from "../src/applyPalette";

describe("createThemeSignal", () => {
  beforeEach(() => {
    document.documentElement.removeAttribute("data-palette");
    document.documentElement.classList.remove("light", "dark");
  });

  it("initializes to the current <html>[data-palette]", () => {
    applyPalette("monokai-dark");
    createRoot((dispose) => {
      const theme = createThemeSignal();
      expect(theme().id).toBe("monokai-dark");
      dispose();
    });
  });

  it("falls back to a light default when nothing is applied", () => {
    document.documentElement.classList.add("light");
    createRoot((dispose) => {
      const theme = createThemeSignal();
      expect(theme().meta.kind).toBe("light");
      dispose();
    });
  });

  it("updates reactively when the palette changes", async () => {
    applyPalette("vscode-light");
    await createRoot(async (dispose) => {
      const theme = createThemeSignal();
      expect(theme().id).toBe("vscode-light");
      applyPalette("monokai-dark");
      // MutationObserver fires on a microtask tick.
      await Promise.resolve();
      await Promise.resolve();
      expect(theme().id).toBe("monokai-dark");
      dispose();
    });
  });

  it("exposes a resolveCssVar helper", () => {
    applyPalette("vscode-dark");
    createRoot((dispose) => {
      const theme = createThemeSignal();
      // jsdom's getComputedStyle returns "" for unresolved CSS vars, but
      // the method should exist and return a string.
      expect(typeof theme().resolveCssVar("--color-primary")).toBe("string");
      dispose();
    });
  });
});
