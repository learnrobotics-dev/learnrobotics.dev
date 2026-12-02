// The catalog loads JSONs via import.meta.glob; verify every shipped
// theme produces a palette with every role filled and a plausible meta.

import { describe, it, expect } from "vitest";
import {
  builtinThemes,
  findBuiltinTheme,
  mergeThemes,
  missingRoles,
} from "../src/catalog";
import { PALETTE_ROLES } from "../src/types";

describe("theme catalog", () => {
  const themes = builtinThemes();

  it("has at least the four seed themes", () => {
    const ids = themes.map((t) => t.meta.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        "vscode-light",
        "vscode-dark",
        "monokai-dark",
        "one-dark",
      ]),
    );
  });

  it.each(themes.map((t) => [t.meta.id, t]))(
    "%s fills every palette role",
    (_id, theme) => {
      const missing = missingRoles(theme);
      expect(missing).toEqual([]);
    },
  );

  it.each(themes.map((t) => [t.meta.id, t]))(
    "%s role values are hex strings",
    (_id, theme) => {
      for (const role of PALETTE_ROLES) {
        expect(theme.palette[role]).toMatch(/^#[0-9a-f]{6}$/i);
      }
    },
  );

  it.each(themes.map((t) => [t.meta.id, t]))(
    "%s meta looks right",
    (id, theme) => {
      expect(theme.meta.id).toBe(id);
      expect(theme.meta.name).toBeTruthy();
      expect(["light", "dark", "high-contrast"]).toContain(theme.meta.kind);
      expect(["vs", "vs-dark", "hc-black", "hc-light"]).toContain(
        theme.meta.monacoBase,
      );
    },
  );

  it("findBuiltinTheme returns a theme by id", () => {
    expect(findBuiltinTheme("vscode-dark")?.meta.name).toBe("VS Code Dark");
    expect(findBuiltinTheme("not-a-theme")).toBeUndefined();
  });

  it("mergeThemes appends custom themes without duplicating ids", () => {
    const stub = {
      meta: {
        id: "my-custom",
        name: "My Custom",
        kind: "dark" as const,
        monacoBase: "vs-dark" as const,
        source: "custom" as const,
      },
      palette: builtinThemes()[0].palette,
    };
    const merged = mergeThemes([stub]);
    expect(merged.map((t) => t.meta.id)).toContain("my-custom");
    // Re-merging the same id is idempotent.
    const twice = mergeThemes([stub, stub]);
    expect(twice.filter((t) => t.meta.id === "my-custom")).toHaveLength(1);
  });
});
