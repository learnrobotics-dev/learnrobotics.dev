// Scrollable list of role rows grouped by prefix (app.* / editor.* /
// diagnostic.* / token.*). Groups are collapsible so the editor stays
// scannable when every token role is expanded.

import { For, Show, createMemo, createSignal, type JSX } from "solid-js";
import type { Palette, PaletteRole } from "../types";
import { PALETTE_ROLES } from "../types";
import { RoleRow } from "./RoleRow";

type RoleGroup = "app" | "editor" | "diagnostic" | "token" | "accent";

const GROUP_LABEL: Record<RoleGroup, string> = {
  app: "Chrome",
  editor: "Editor surface",
  diagnostic: "Diagnostics",
  token: "Syntax tokens",
  accent: "Accents",
};

function prefixOf(role: PaletteRole): RoleGroup {
  const [prefix] = role.split(".");
  return prefix as RoleGroup;
}

export type RoleEditorProps = {
  palette: Palette;
  onChange: (role: PaletteRole, value: string) => void;
};

export function RoleEditor(props: RoleEditorProps): JSX.Element {
  const [collapsed, setCollapsed] = createSignal<Record<RoleGroup, boolean>>({
    app: false,
    editor: false,
    diagnostic: false,
    token: false,
    accent: false,
  });

  const grouped = createMemo(() => {
    const map = new Map<RoleGroup, PaletteRole[]>();
    for (const role of PALETTE_ROLES) {
      const g = prefixOf(role);
      const list = map.get(g) ?? [];
      list.push(role);
      map.set(g, list);
    }
    return map;
  });

  return (
    <div class="flex flex-col gap-4" data-testid="role-editor">
      <For each={Array.from(grouped().entries())}>
        {([group, roles]) => (
          <section class="flex flex-col gap-2">
            <button
              type="button"
              onClick={() =>
                setCollapsed((c) => ({ ...c, [group]: !c[group] }))
              }
              aria-expanded={!collapsed()[group]}
              class="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-foreground-muted"
            >
              <span>{GROUP_LABEL[group] ?? group}</span>
              <span class="font-mono normal-case text-foreground-subtle">
                {collapsed()[group] ? "+" : "−"}
              </span>
            </button>
            <Show when={!collapsed()[group]}>
              <div class="flex flex-col gap-2">
                <For each={roles}>
                  {(role) => (
                    <RoleRow
                      role={role}
                      value={props.palette[role]}
                      onChange={(v) => props.onChange(role, v)}
                    />
                  )}
                </For>
              </div>
            </Show>
          </section>
        )}
      </For>
    </div>
  );
}
