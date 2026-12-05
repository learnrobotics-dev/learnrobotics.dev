import {
  For,
  Show,
  createEffect,
  createSignal,
  onCleanup,
  onMount,
} from "solid-js";
import { createStore, produce } from "solid-js/store";
import type {
  Circuit,
  DeviceRegistry,
  HardwareKind,
  PinKind,
  Uuid,
  WorldPosition,
} from "../types.js";
import {
  moveElement,
  placeElementWithDefaults,
  removeElement,
} from "../circuit.js";
import { PIN_KIND_COLOUR } from "../caricatures/palette.js";
import { routeCircuit } from "../routing.js";
import {
  CircuitPreview,
  computeContentBounds,
  type Camera,
  type ElementContextMenuEvent,
} from "../caricatures/CircuitPreview.jsx";
import { Palette } from "./Palette.jsx";

const PIN_KIND_LABEL: Record<PinKind, string> = {
  power: "Power",
  ground: "Ground",
  can: "CAN",
  pwm: "PWM",
  motor: "Motor Power",
  signal: "Signal",
};

export interface HardwareCanvasProps {
  registry: DeviceRegistry;
  /**
   * Seed circuit. Copied into local state on mount; parent-driven
   * updates after mount are not reflected (v0 — add store sync later
   * if lessons need to drive edits).
   */
  initial?: Circuit;
  /**
   * Fires on every user-initiated edit (place, drag, config, flip,
   * delete). Does NOT fire from the internal auto-routing loop, so
   * subscribers can safely persist without being woken up by routing
   * output.
   */
  onChange?: (next: Circuit) => void;
}

interface MenuState {
  id: Uuid;
  screen: { x: number; y: number };
}

export function HardwareCanvas(props: HardwareCanvasProps) {
  const seedCircuit = props.initial ?? { version: 1, elements: {}, cables: {} };
  const [circuit, setCircuit] = createStore<Circuit>(seedCircuit);
  const [armed, setArmed] = createSignal<HardwareKind | undefined>(undefined);
  const [menu, setMenu] = createSignal<MenuState | undefined>(undefined);
  const [hoveredCableId, setHoveredCableId] = createSignal<Uuid | undefined>();
  // Camera is owned here (not inside CircuitPreview) so it rides the
  // same recordable state stream as the circuit itself. Pause → user
  // pans → play: reassigning `camera` snaps the view back to the
  // recorded value.
  const [camera, setCamera] = createSignal<Camera>(
    computeContentBounds(seedCircuit, props.registry),
  );
  const handleFocus = () =>
    setCamera(computeContentBounds(circuit, props.registry));

  // Routing scheduler. Every user edit calls `scheduleRoute()` which
  // bumps the counter; the effect runs libavoid once per tick, and if
  // further edits land during the async run it loops until stable.
  // `setCircuit` from the router itself does NOT bump the counter, so
  // the output doesn't re-trigger routing.
  const [routeTick, setRouteTick] = createSignal(0);
  let latestTick = 0;
  let inFlight = false;

  const scheduleRoute = () => setRouteTick((t) => t + 1);

  // User-edit mutator — writes to the local store AND notifies the
  // caller. Keep routing's `setCircuit(next)` writes raw so onChange
  // doesn't fire on every pathfind pass (which would thrash a
  // debounced persistence layer like ProjectPersist).
  type SetCircuit = typeof setCircuit;
  const applyUserEdit: SetCircuit = ((...args: Parameters<SetCircuit>) => {
    (setCircuit as (...a: Parameters<SetCircuit>) => void)(...args);
    props.onChange?.(circuit);
  }) as SetCircuit;

  const runRouting = async () => {
    inFlight = true;
    try {
      while (true) {
        const target = latestTick;
        try {
          const next = await routeCircuit(circuit, props.registry);
          setCircuit(next);
        } catch (err) {
          console.error("Auto-route failed:", err);
        }
        if (latestTick === target) break;
      }
    } finally {
      inFlight = false;
    }
  };

  createEffect(() => {
    const tick = routeTick();
    if (tick === 0) return;
    latestTick = tick;
    if (inFlight) return;
    void runRouting();
  });

  const handleKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      setArmed(undefined);
      setMenu(undefined);
    }
  };
  onMount(() => {
    window.addEventListener("keydown", handleKey);
    // Route the seeded circuit once so lessons always open with a tidy
    // layout. Skip when empty to avoid the WASM load for a blank canvas.
    if (Object.keys(circuit.cables).length > 0) scheduleRoute();
  });
  onCleanup(() => window.removeEventListener("keydown", handleKey));

  const handleBackgroundClick = (world: WorldPosition) => {
    setMenu(undefined);
    const kind = armed();
    if (!kind) return;
    const { circuit: next } = placeElementWithDefaults(
      circuit,
      props.registry,
      kind,
      world,
    );
    applyUserEdit(next);
    scheduleRoute();
  };

  const handleElementConfigChange = (
    id: Uuid,
    fieldId: string,
    value: string,
  ) => {
    applyUserEdit(
      produce((c) => {
        const el = c.elements[id];
        if (!el) return;
        if (value === "") delete el.config[fieldId];
        else el.config[fieldId] = value;
      }),
    );
    // Config changes don't affect routing geometry, so no scheduleRoute.
  };

  const handleElementDragCommit = (id: Uuid, to: WorldPosition) => {
    applyUserEdit(moveElement(circuit, id, to));
    scheduleRoute();
  };

  const handleElementContextMenu = (e: ElementContextMenuEvent) => {
    setMenu({ id: e.id, screen: e.screen });
  };

  const flipElement = (id: Uuid, axis: "H" | "V") => {
    applyUserEdit(
      produce((c) => {
        const el = c.elements[id];
        if (!el) return;
        if (axis === "H") el.flipH = !el.flipH;
        else el.flipV = !el.flipV;
      }),
    );
    setMenu(undefined);
    scheduleRoute();
  };

  const deleteElementAction = (id: Uuid) => {
    applyUserEdit(removeElement(circuit, id));
    setMenu(undefined);
    scheduleRoute();
  };

  return (
    <div
      data-role="hardware-builder"
      style={{
        display: "flex",
        "flex-direction": "row",
        width: "100%",
        height: "100%",
        background: "#0b1120",
      }}
    >
      <Palette
        registry={props.registry}
        armed={armed()}
        onPick={(kind) => setArmed((prev) => (prev === kind ? undefined : kind))}
      />
      <div style={{ flex: 1, position: "relative" }}>
        <CircuitPreview
          circuit={circuit}
          registry={props.registry}
          camera={camera()}
          onCameraChange={setCamera}
          onBackgroundClick={handleBackgroundClick}
          backgroundCursor={armed() ? "crosshair" : undefined}
          onElementDragCommit={handleElementDragCommit}
          onElementContextMenu={handleElementContextMenu}
          onElementConfigChange={handleElementConfigChange}
          onHoverCableChange={setHoveredCableId}
        />
        <HintBanner armed={armed()} />
        <WireInfoBar
          circuit={circuit}
          registry={props.registry}
          hoveredCableId={hoveredCableId()}
        />
        <FocusButton onFocus={handleFocus} />
        <Show when={menu()}>
          {(m) => (
            <ContextMenu
              x={m().screen.x}
              y={m().screen.y}
              onClose={() => setMenu(undefined)}
              actions={[
                {
                  label: "Flip Horizontal",
                  run: () => flipElement(m().id, "H"),
                },
                {
                  label: "Flip Vertical",
                  run: () => flipElement(m().id, "V"),
                },
                {
                  label: "Delete",
                  run: () => deleteElementAction(m().id),
                  destructive: true,
                },
              ]}
            />
          )}
        </Show>
      </div>
    </div>
  );
}

function WireInfoBar(props: {
  circuit: Circuit;
  registry: DeviceRegistry;
  hoveredCableId: Uuid | undefined;
}) {
  const content = () => {
    const id = props.hoveredCableId;
    if (!id) return undefined;
    const cable = props.circuit.cables[id];
    if (!cable) return undefined;
    const describe = (
      element: Uuid,
      pin: string,
    ): { text: string; kind: PinKind | undefined } => {
      const el = props.circuit.elements[element];
      if (!el) return { text: `${element.slice(0, 6)}.${pin}`, kind: undefined };
      const def = props.registry[el.kind];
      const pinDef = def?.pins.find((p) => p.id === pin);
      const deviceLabel = def?.displayName ?? el.kind;
      const canId = el.config.canId;
      const suffix = canId ? ` #${canId}` : "";
      return {
        text: `${deviceLabel}${suffix} · ${pinDef?.label ?? pin}`,
        kind: pinDef?.kind,
      };
    };
    const left = describe(cable.left.element, cable.left.pin);
    const right = describe(cable.right.element, cable.right.pin);
    const signalKind: PinKind = left.kind ?? right.kind ?? "signal";
    return {
      left: left.text,
      right: right.text,
      signalKind,
      signalLabel: PIN_KIND_LABEL[signalKind],
    };
  };
  return (
    <Show when={content()}>
      {(info) => (
        <div
          style={{
            position: "absolute",
            bottom: "12px",
            left: "50%",
            transform: "translateX(-50%)",
            padding: "6px 14px",
            background: "#0f172a",
            border: "1px solid #334155",
            "border-radius": "6px",
            color: "#e2e8f0",
            "font-family": "sans-serif",
            "font-size": "12px",
            "pointer-events": "none",
            "box-shadow": "0 4px 12px rgba(0,0,0,0.35)",
            "white-space": "nowrap",
          }}
        >
          Wire connects <strong>{info().left}</strong> with{" "}
          <strong>{info().right}</strong> using{" "}
          <span style={{ color: PIN_KIND_COLOUR[info().signalKind as never] ?? "#e2e8f0" }}>
            {info().signalLabel}
          </span>
        </div>
      )}
    </Show>
  );
}

function FocusButton(props: { onFocus: () => void }) {
  return (
    <button
      type="button"
      onClick={props.onFocus}
      aria-label="Snap camera to fit all devices"
      title="Snap to fit"
      style={{
        position: "absolute",
        bottom: "12px",
        right: "12px",
        width: "40px",
        height: "40px",
        padding: "0",
        display: "flex",
        "align-items": "center",
        "justify-content": "center",
        background: "#0f172a",
        border: "1px solid #334155",
        "border-radius": "6px",
        "box-shadow": "0 4px 12px rgba(0,0,0,0.35)",
        color: "#e2e8f0",
        cursor: "pointer",
      }}
    >
      <svg
        width="20"
        height="20"
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M 4 7 V 4 H 7" />
        <path d="M 13 4 H 16 V 7" />
        <path d="M 16 13 V 16 H 13" />
        <path d="M 7 16 H 4 V 13" />
        <circle cx="10" cy="10" r="2" />
      </svg>
    </button>
  );
}

function HintBanner(props: { armed: HardwareKind | undefined }) {
  if (!props.armed) return null;
  return (
    <div
      style={{
        position: "absolute",
        top: "12px",
        left: "50%",
        transform: "translateX(-50%)",
        padding: "6px 12px",
        background: "#1e293b",
        border: "1px solid #334155",
        "border-radius": "6px",
        color: "#e2e8f0",
        "font-family": "sans-serif",
        "font-size": "12px",
        "pointer-events": "none",
      }}
    >
      Click to place {props.armed} — Esc to cancel
    </div>
  );
}

interface ContextMenuAction {
  label: string;
  run: () => void;
  destructive?: boolean;
}

function ContextMenu(props: {
  x: number;
  y: number;
  actions: ContextMenuAction[];
  onClose: () => void;
}) {
  let root!: HTMLDivElement;
  const onDocClick = (e: MouseEvent) => {
    if (root && !root.contains(e.target as Node)) props.onClose();
  };
  onMount(() => document.addEventListener("mousedown", onDocClick));
  onCleanup(() => document.removeEventListener("mousedown", onDocClick));
  return (
    <div
      ref={(el) => (root = el)}
      style={{
        position: "fixed",
        left: `${props.x}px`,
        top: `${props.y}px`,
        "min-width": "160px",
        background: "#0f172a",
        border: "1px solid #334155",
        "border-radius": "6px",
        "box-shadow": "0 8px 24px rgba(0,0,0,0.35)",
        padding: "4px",
        "font-family": "sans-serif",
        "font-size": "12px",
        "z-index": 50,
      }}
      role="menu"
    >
      <For each={props.actions}>
        {(action) => (
          <button
            type="button"
            onClick={action.run}
            style={{
              display: "block",
              width: "100%",
              padding: "6px 10px",
              background: "transparent",
              border: "none",
              color: action.destructive ? "#f87171" : "#e2e8f0",
              "text-align": "left",
              cursor: "pointer",
              "border-radius": "4px",
            }}
            onMouseEnter={(e) =>
              (e.currentTarget.style.background = action.destructive
                ? "#7f1d1d"
                : "#1e293b")
            }
            onMouseLeave={(e) =>
              (e.currentTarget.style.background = "transparent")
            }
            role="menuitem"
          >
            {action.label}
          </button>
        )}
      </For>
    </div>
  );
}
