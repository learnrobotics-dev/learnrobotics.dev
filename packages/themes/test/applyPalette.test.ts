import { describe, it, expect, beforeEach } from "vitest";
import { applyPalette } from "../src/applyPalette";

describe("applyPalette", () => {
  beforeEach(() => {
    document.documentElement.removeAttribute("data-palette");
    document.documentElement.classList.remove("light", "dark");
    document.getElementById("__learnrobotics-palette-vars__")?.remove();
  });

  it("sets the data-palette attribute on <html>", () => {
    expect(applyPalette("monokai-dark")).toBe(true);
    expect(document.documentElement.getAttribute("data-palette")).toBe(
      "monokai-dark",
    );
  });

  it("writes a palette block to the injected style element", () => {
    applyPalette("one-dark");
    const style = document.getElementById(
      "__learnrobotics-palette-vars__",
    ) as HTMLStyleElement;
    expect(style.textContent).toContain('data-palette="one-dark"');
    expect(style.textContent).toContain("--palette-editor-background");
  });

  it("toggles the .light/.dark class per theme kind", () => {
    applyPalette("vscode-light");
    expect(document.documentElement.classList.contains("light")).toBe(true);
    applyPalette("vscode-dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(document.documentElement.classList.contains("light")).toBe(false);
  });

  it("returns false for unknown ids", () => {
    expect(applyPalette("not-real")).toBe(false);
  });

  it("is idempotent", () => {
    applyPalette("monokai-dark");
    const first = document.getElementById(
      "__learnrobotics-palette-vars__",
    )!.textContent;
    applyPalette("monokai-dark");
    const second = document.getElementById(
      "__learnrobotics-palette-vars__",
    )!.textContent;
    expect(second).toBe(first);
  });
});
