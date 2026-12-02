// Paintbrush-icon picker. Choosing a theme ALWAYS sets it as the
// favorite for its kind AND flips themeKind to match — so picking a
// dark theme while in light mode naturally switches to dark. No "apply
// one-off" override; the system state is just `themeKind` + the two
// favorites.

import { createMemo, type JSX } from "solid-js";
import { useRouter } from "@tanstack/solid-router";
import {
  applyPalette,
  builtinThemes,
  findBuiltinTheme,
  resolvePaletteId,
  ThemePickerButton,
  type Theme,
} from "@learnrobotics/themes";
import { useTheme } from "@learnrobotics/db";
import { setFavoriteTheme, setThemeKind } from "~/server/session";
import { localizeHref } from "~/paraglide/runtime";
import { logger } from "~/lib/logger";

const log = logger.child({ scope: "AppThemePickerButton" });

const CATALOG = builtinThemes();

export function AppThemePickerButton(): JSX.Element {
  const { effectiveTheme, favoriteLight, favoriteDark } = useTheme();
  const router = useRouter();

  const themes = createMemo<readonly Theme[]>(() => CATALOG);
  const activeId = createMemo(() =>
    resolvePaletteId({
      favoriteLight: favoriteLight(),
      favoriteDark: favoriteDark(),
      effectiveKind: effectiveTheme(),
    }),
  );

  async function onSelect(id: string) {
    const picked = findBuiltinTheme(id);
    if (!picked) return;
    // Palette's kind determines both the favorite slot and the new mode.
    const kind =
      picked.meta.kind === "high-contrast" ? "dark" : picked.meta.kind;

    applyPalette(id); // optimistic
    try {
      await setFavoriteTheme({ data: { kind, themeId: id } });
      await setThemeKind({ data: { themeKind: kind } });
      await router.invalidate();
    } catch (err) {
      log.error({ err, id }, "theme selection failed; reverting");
      applyPalette(activeId());
    }
  }

  return (
    <ThemePickerButton
      themes={themes()}
      activeId={activeId()}
      favoriteLight={favoriteLight() ?? undefined}
      favoriteDark={favoriteDark() ?? undefined}
      onSelect={onSelect}
      headerActions={() => (
        <a
          href={localizeHref("/settings/themes/new")}
          class="rounded border border-background-offset px-3 py-1 text-xs text-foreground-muted hover:bg-background-offset hover:text-foreground"
        >
          + Create new theme
        </a>
      )}
    />
  );
}
