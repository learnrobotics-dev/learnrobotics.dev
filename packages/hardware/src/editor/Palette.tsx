import { For, Show } from "solid-js";
import type { DeviceRegistry, HardwareKind } from "../types.js";
import { Generic } from "../caricatures/Generic.jsx";

export interface PaletteProps {
  registry: DeviceRegistry;
  /** Currently armed kind (highlighted); undefined when nothing is armed. */
  armed?: HardwareKind;
  /**
   * Fires when the user picks a kind. Caller decides whether this arms
   * the next canvas click (place-on-click) or starts a drag session.
   */
  onPick: (kind: HardwareKind) => void;
}

const THUMB_SIZE = 72;

/**
 * Headless vertical list of device kinds, each with a tiny caricature
 * preview + name + description sourced from the registry. No store
 * coupling — caller passes `registry` + `armed` + `onPick`.
 */
export function Palette(props: PaletteProps) {
  return (
    <div
      data-role="palette"
      style={{
        display: "flex",
        "flex-direction": "column",
        gap: "8px",
        padding: "12px",
        background: "#111827",
        "border-right": "1px solid #1f2937",
        width: "260px",
        "overflow-y": "auto",
      }}
    >
      <For each={Object.values(props.registry)}>
        {(def) => (
          <button
            type="button"
            data-kind={def.kind}
            aria-pressed={props.armed === def.kind}
            onClick={() => props.onPick(def.kind)}
            style={{
              display: "flex",
              "align-items": "flex-start",
              gap: "10px",
              padding: "8px",
              background:
                props.armed === def.kind ? "#1e3a8a" : "transparent",
              border:
                props.armed === def.kind
                  ? "1px solid #3b82f6"
                  : "1px solid #1f2937",
              "border-radius": "6px",
              color: "#e2e8f0",
              cursor: "pointer",
              "text-align": "left",
              "font-family": "sans-serif",
            }}
          >
            <svg
              width={THUMB_SIZE}
              height={THUMB_SIZE}
              viewBox={`${-def.size.width / 2 - 20} ${-def.size.height / 2 - 20} ${def.size.width + 40} ${def.size.height + 40}`}
              style={{ "flex-shrink": 0 }}
              aria-hidden="true"
            >
              <Generic configuration={def} />
            </svg>
            <div
              style={{
                display: "flex",
                "flex-direction": "column",
                gap: "4px",
                "min-width": 0,
              }}
            >
              <span style={{ "font-size": "13px", "font-weight": "600" }}>
                {def.displayName}
              </span>
              <Show when={def.description}>
                {(d) => (
                  <span
                    style={{
                      "font-size": "11px",
                      "line-height": "1.4",
                      color: "#94a3b8",
                    }}
                  >
                    {d()}
                  </span>
                )}
              </Show>
            </div>
          </button>
        )}
      </For>
    </div>
  );
}
