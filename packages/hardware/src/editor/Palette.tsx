import { For } from "solid-js";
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
 * preview sourced from the registry. No store coupling — caller passes
 * `registry` + `armed` + `onPick`. Styled minimally; the embedding app
 * decides chrome.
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
        "min-width": "140px",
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
              "align-items": "center",
              gap: "8px",
              padding: "6px 8px",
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
              "font-size": "12px",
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
            <span>{def.displayName}</span>
          </button>
        )}
      </For>
    </div>
  );
}
