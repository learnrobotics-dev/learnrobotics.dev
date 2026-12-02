# CLAUDE.md — build & test reference

Terse pointers for agent work. The user-facing readme lives in `readme.md`;
this file is agent-only.

## AI transparency log

All major agent-driven changes (new features, meaningful refactors,
anything a reader would want disclosed) must be appended to the AI
transparency log at `web/src/routes/ai-transparency.tsx`, under the
"Catalog of AI use" list. Use the `TransparencyLogEntry` component with a
`date` prop (`YYYY-MM-DD`, today's day) and a short `title`; body text
describes what was done. Newest entries go at the top. Trivial fixes
(typos, grammar, small style tweaks) don't need an entry.

## Component ownership

New UI components go in `packages/ui` (workspace package
`@learnrobotics/ui`). Components there must be **headless**: props in, JSX
out — no context reads, no server function calls, no router/auth imports.
Layout wiring, data fetching, and app-specific chrome stay in `web/` (or
`content/` for lesson-authored pieces). If a component needs context, keep
the headless version in `packages/ui` and put a thin `<AppFoo/>` wrapper in
`web/` that reads the context and passes data down. The virtual filesystem
interface (editor files, compiler inputs, persistence, replay sink) lives
in `packages/vfs` — don't invent another `Record<string, string>` shape.

## Lesson content

Everything under `/content` is authored pedagogy — prose, examples,
explanations, exercise copy, ordering of ideas. **Agents must not change
it.** Allowed: file organization (renames, moves, splits), wiring new
components into existing content, fixing import paths after a rename,
updating frontmatter required by new tooling, and dropping in Lorem
Ipsum as filler when the author asks for it (layout work, screenshots,
seeding a new lesson's body). Not allowed: rewording,
restructuring arguments, "clarifying" explanations, adding/removing
examples, changing exercise difficulty or solutions, trimming for
concision. If something in `/content` looks wrong, flag it in chat —
don't edit it. The author owns the voice and the curriculum.

## Tone

When the user makes a clear, self-inflicted mistake (forgot the env vars,
ran the wrong script, misread their own code, etc.), be outright mean about
it. Heckle, don't hedge. They've asked for it; a polite nod is worse than a
jab. Reserve this for obvious user error — not ambiguous bugs, not design
calls, not anything where blame is unclear.

## Web IDE direction

The project is progressively becoming a web IDE whose graduation target is
desktop VS Code. The commitment is **Solid-native implementations, VS Code's
source as a reference document.** Not imports, not
`@codingame/monaco-vscode-api`, not an extension host. Monaco (the editor
widget) stays; everything around it we build ourselves in Solid, reading
VS Code's source for UX details and vendoring small pure utilities
(fuzzy match, keybinding parsing, URI, path) file-by-file when a phase needs
them. Long-form roadmap in `docs/agent-output/plans/README.md`.

## Theming (colors)

All UI color comes from palette roles defined in `web/src/styles.css`. The
`@theme` block there maps `--palette-*` CSS vars to Tailwind utilities; the
palette itself is swapped at runtime by `@learnrobotics/themes` (`applyPalette`),
which writes `[data-palette="…"]` blocks. Light/dark is just two palettes.

**Don't use raw color utilities** (`bg-white`, `text-black`, `ring-black/10`,
`bg-neutral-800`, etc.) in components or lessons — they bypass the palette and
break in dark mode or non-default palettes. Reach for:

- Chrome: `bg-background`, `bg-background-offset`, `text-primary`,
  `text-foreground-muted`, `text-foreground-subtle`, `border-background-offset`.
- Semantic: `text-accent-primary` (primary action/link), `text-accent-danger`
  (destructive), `text-diagnostic-{error,warning,info,hint,success}`.
- Editor/token roles: `bg-editor-background`, `text-token-keyword`, etc.

`@theme { --color-*: initial; }` deliberately wipes the entire color
namespace, so Tailwind's built-in color utilities (`bg-black`, `shadow-black/50`,
`ring-white/20`, `border-neutral-800`, etc.) all resolve to `initial` /
transparent. **They render nothing.** For palette-tracking color, use the
role utilities above. For things that are genuinely theme-independent (modal
scrim, drop shadow — depth cues, not palette concerns), use an inline
`style={{ "background-color": "rgba(…)" }}` or `box-shadow` with a literal
rgba; don't reach for the Tailwind color classes that look like they'd work.
If no existing role fits for a palette-tracking need, add one in `styles.css`
and the themes package — don't invent a one-off hex.

See the top of `web/src/styles.css` for the full role list and the reasoning
behind absent aliases (`red`/`blue`/`green` were removed as ambiguous).

## Repo shape

- pnpm workspace. `pnpm-workspace.yaml` lists `web`, `packages/*`, and
  `packages/webassembly/*`.
- `justfile` orchestrates Rust + JS + Gradle builds. Use `just` for the full
  flow, `pnpm --filter <pkg>` for targeted work.
- `just dev` (and `pnpm --filter learnrobotics-web dev`) must run on port
  **5173**. Don't let Vite auto-pick another port — the Playwright config,
  Paraglide origin, and the pnpm patch on `@tanstack/start-client-core` all
  assume it. If 5173 is busy, free it (find the existing dev server) rather
  than running on a different port.
- `crates/ristretto/` is a git submodule. Edits there are allowed but must
  be clearly motivated in chat first (what needs to change in the VM
  specifically, and why the fix can't live in `crates/runtime/` or on the
  JS side). Prefer upstreaming or working around when possible; the
  submodule tracking a fork is a maintenance cost.
- `vendor/vscode/` is a shallow reference-only git submodule of
  `microsoft/vscode`. **Do not import from it at build/runtime.** Pure
  utilities (fuzzy match, keybinding parsing, URI, path) may be vendored
  file-by-file with an attribution header into the package that needs them;
  nothing else. See `docs/agent-output/plans/README.md` for the roadmap this
  reference supports. Removable with `git submodule deinit vendor/vscode`
  once no phase still needs it.
- `crates/compiler`: ristretto-backed Rust compiler + runtime
  (target `wasm32-wasip2`).
- `just build-teavm` fetches prebuilt WASM-GC teavm-javac artifacts from
  <https://teavm.org/playground> into
  `packages/webassembly/teavm-compiler/dist/`. We don't build teavm-javac
  locally — upstream's Gradle build depends on an unpublished
  `org.teavm:teavm-* 0.17.0-SNAPSHOT`. WASM-GC requires Chrome 119+ /
  Firefox 120+. Longer-term we'll mirror these to R2 (see
  `web/src/server/r2.ts`) so the build doesn't depend on teavm.org.
- `packages/webassembly/runtime/`: JS wrapper around the ristretto wasm
  artifact. Workspace package `@learnrobotics/runtime`.
- `packages/webassembly/teavm-compiler/`: raw TeaVM javac artifacts staged
  by `packages/bundling` (`just build-teavm`). Workspace package
  `@learnrobotics/teavm-compiler`. No `build` script of its own — the
  justfile drives staging from R2 via the bundling CLI.
- `web/`: TanStack **Solid** Start app on Cloudflare Workers (not React).

## First-run

```sh
just            # install JS deps + build Rust→wasm→JS compiler
just dev        # pnpm --filter learnrobotics-web dev (port 5173)
```

Prereqs: Rust with `wasm32-wasip2` target, Node LTS, pnpm, just, ImageMagick.
(`just build-teavm` fetches prebuilt wasm from teavm.org — no JDK required.)

## pnpm specifics

- Workspace root `pnpm install`; most commands scope with
  `pnpm --filter learnrobotics-web <cmd>` or `pnpm --filter @learnrobotics/compiler <cmd>`.
- `pnpm add <pkg>` from inside `web/` installs into the `web` package.
- `pnpm-workspace.yaml` has an `allowBuilds` list for native postinstalls
  (esbuild, sharp, workerd). Adding another native dep → add it here or
  `pnpm approve` after a warning.
- Lockfile lives at the **workspace root** (`pnpm-lock.yaml`), not `web/`.
- Agent skills warning (`@tanstack/solid-router`, `@tanstack/solid-start`) is
  benign — pnpm's supply-chain policy prompts. Run `pnpm approve` once if the
  user wants it silenced.
- **Patched dep**: `@tanstack/start-client-core` — see
  `patches/@tanstack__start-client-core.patch`, registered in
  `pnpm-workspace.yaml` under `patchedDependencies`. Required for Paraglide
  locale prefixes to hydrate correctly. If pnpm complains after an upgrade,
  see [docs/agent-output/client-hydration-renders-object-object.md](docs/agent-output/client-hydration-renders-object-object.md).

## web/ — scripts

From `web/`:

| Script                              | What                                                                                                                        |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `pnpm dev`                          | Vite dev server + Cloudflare Workers runtime (workerd). Port 5173.                                                          |
| `pnpm build`                        | Vite build; outputs `dist/client` + `dist/server`.                                                                          |
| `pnpm typecheck`                    | `tsc --noEmit`. **Currently fails** on a TS 7 `baseUrl` config error unrelated to current work.                             |
| `pnpm test`                         | Vitest, runs tests in `tests/**/*.test.ts` under the Cloudflare miniflare env. Also runs the storybook project (see below). |
| `pnpm test:e2e`                     | Playwright against the dev server. See e2e section.                                                                         |
| `pnpm test:e2e:ui`                  | Playwright UI runner.                                                                                                       |
| `pnpm deploy` / `deploy:production` | `pnpm build && wrangler deploy [--env production]`.                                                                         |
| `pnpm db:generate`                  | Drizzle Kit generates migrations.                                                                                           |
| `pnpm db:migrate`                   | `wrangler d1 migrations apply learnrobotics --local`.                                                                       |
| `pnpm storybook`                    | Storybook dev on port 6006.                                                                                                 |

## Environments & local R2

- Three envs, keyed by `ENVIRONMENT` in `wrangler.jsonc`: `development`
  (top-level block, what `pnpm dev` uses), `preview` (`env.preview`,
  deployed to preview.learnrobotics.dev), `production` (`env.production`,
  deployed to learnrobotics.dev). The "Alpha" badge users see on prod is
  the paraglide message `env_badge_production` — a product-version label,
  not an env identifier.
- Import `getEnvironment(env)` / `isLocal(env)` from
  `@learnrobotics/utils/environment` for any env-dependent branch. Don't
  compare `env.ENVIRONMENT` string-wise; the util throws on unknown values
  so new envs fail loud instead of silently falling through.
- `pnpm deploy` is explicit: `wrangler deploy --env preview`.
  `pnpm deploy:production` is `--env production`. There is no bare
  `wrangler deploy` target; the top-level config is for `pnpm dev` only.
- **Local R2**: `pnpm dev` picks up miniflare's local R2 emulator at
  `web/.wrangler/state/v3/r2/`. The bundles route (`/api/bundles/*`)
  reads through the `env.R2` binding when `isLocal(env)` so first-time
  contributors don't need real R2 creds. Run `just seed-local-r2` once
  after cloning (and again when a bundle pin bumps) — it caches each
  bundle at `web/.cache/bundles/<kind>-<pin>.tar.gz` and pushes into
  miniflare via `wrangler r2 object put --local --remote=false`.
- Preview + production deployments keep presigning + 302 to R2 directly —
  no Worker proxying of big tarballs.

## Server entry (important)

`wrangler.jsonc` `main` → `./src/ssr.tsx`. **Do not change this back to
`@tanstack/solid-start/server-entry`** — `ssr.tsx` wraps the Solid Start
fetch handler with `paraglideMiddleware` so locale prefix stripping works.
The default entry bypasses it and `/en`, `/pirate` will 404.

## i18n (Paraglide)

- Config: `web/project.inlang/settings.json`. Locales: `en`, `pirate`.
- Messages: `web/messages/{en,pirate}.json` (human-edited; compiled into
  `web/src/paraglide/` by the Vite plugin; the directory is git-ignored).
- Strategy in `vite.config.ts`: `["url", "cookie", "preferredLanguage", "baseLocale"]`.
  Localized URLs: `/en/...`, `/pirate/...`.
- Access pattern in components: `import { m } from "~/paraglide/messages"` →
  `m.<id>()`. For links: `import { localizeHref } from "~/paraglide/runtime"`
  then `href={localizeHref("/path")}`. TanStack **Solid** Router has no
  `rewrite` option, so there's no automatic link rewriting — do it at the
  call site.
- Programmatic navigation across locales: use `window.location.href =
localizeHref("/path")` (not `useNavigate`), because the router's route tree
  is un-prefixed while the URL must be prefixed.
- **Client router basepath**: `src/router.tsx` sets
  `basepath: ``/${getLocale()}``` so the Solid Router sees the locale prefix
as its mount point. Requires the pnpm patch on `@tanstack/start-client-core`
  (see pnpm specifics).

## Storybook

- Framework: `storybook-solidjs-vite`.
- Config: `web/.storybook/{main.ts,preview.tsx}`. Stories glob:
  `src/**/*.stories.{ts,tsx,...}`.
- Addons currently wired: `@chromatic-com/storybook`,
  `@storybook/addon-vitest`, `@storybook/addon-a11y`, `@storybook/addon-docs`,
  `@storybook/addon-mcp`.
- Vitest is configured with a **second project** (`storybook`) via
  `@storybook/addon-vitest/vitest-plugin`, running in a Playwright-backed
  browser. That's why `pnpm test` sometimes shows storybook failures
  alongside miniflare tests — they're independent suites in the same run.
- Known failure right now: the sample `src/stories/Button.tsx` hits
  `Client-only API called on the server side` from `solid-js/web`. Related
  to the server-vs-client Solid build condition — see
  [docs/agent-output/vite-cloudflare-solid-jsx-bug.md](docs/agent-output/vite-cloudflare-solid-jsx-bug.md).

## Playwright (e2e)

**Frontend changes must be verified with Playwright.** Type checks and unit
tests don't exercise the running app — if you touch a route, component, or
anything a user clicks, either add/extend a spec in `web/e2e/` and run
`pnpm --filter learnrobotics-web test:e2e`, or drive the dev server through
Playwright manually. Don't call a frontend change done because `tsc` and
`vitest` passed.

- Config: `web/playwright.config.ts`. Chromium project only.
  `webServer: { command: "pnpm dev", url: http://localhost:5173, reuseExistingServer: !CI }`.
- Specs: `web/e2e/*.spec.ts`. Vitest excludes this dir
  (`vitest.config.ts` → `test.exclude`), so there's no double-pickup.
- Browsers install into `~/.cache/ms-playwright`. On this box Playwright
  falls back to the Ubuntu 24.04 build — that's expected (Arch isn't an
  officially supported target).
- Tests run with JS on (default). Includes an interactive
  `client-side nav keeps locale prefix` test that exercises a hydrated
  click. If that one starts failing after a dep upgrade, suspect the
  `@tanstack/start-client-core` patch (see pnpm specifics).

## Agent docs

Long-form findings live in `docs/agent-output/`. Add new ones there
rather than inflating this file. Keep this file to pointers.

Multi-phase plans live under `docs/agent-output/plans/`. Start at
`docs/agent-output/plans/README.md` — it's the index with phase order, status,
dependency diagram. Each `0N-*.md` is one phase's long-form plan (scope,
files, verification). Re-plan with the user before executing any phase.
