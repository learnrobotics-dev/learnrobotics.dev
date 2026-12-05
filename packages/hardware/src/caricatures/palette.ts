import type {
  Cable,
  Circuit,
  DeviceRegistry,
  PinConfiguration,
  PinKind,
} from "../types.js";

// Caricature palette. Per `docs/agent-output/plans/README.md`, palette
// files are the only place `#` literals live. These are v0 defaults —
// swap for `@learnrobotics/themes` CSS vars once a stable pin-colour
// surface is exposed from that package.

export const DEVICE_BODY_FILL = "#1f2937"; // slate-800
export const DEVICE_BODY_STROKE = "#64748b"; // slate-500
export const DEVICE_LABEL_FILL = "#e2e8f0"; // slate-200

export const WIRE_STROKE = "#94a3b8"; // slate-400
export const PIN_STROKE = "#0f172a"; // slate-900

export const PIN_KIND_COLOUR: Record<PinKind, string> = {
  power: "#ef4444", // red-500
  ground: "#0f172a", // slate-900
  can: "#eab308", // yellow-500 (CAN L default; CAN H overrides)
  pwm: "#22c55e", // green-500
  motor: "#f97316", // orange-500
  signal: "#60a5fa", // blue-400
};

// Conventional CAN wire colours — real-world robotics harnesses use
// green for CAN H and yellow for CAN L. Exported so device files can
// set `PinConfiguration.color` without inlining hex literals.
export const CAN_H_COLOUR = "#22c55e"; // green-500
export const CAN_L_COLOUR = "#eab308"; // yellow-500

// PWM signal wire — white/light on the dark canvas so it reads as an
// active signal and doesn't collide with the CAN green/yellow pair.
export const PWM_COLOUR = "#f1f5f9"; // slate-100

export const PIN_LABEL_FILL = "#cbd5e1"; // slate-300

/**
 * Resolve the stroke colour for a cable: look up the left endpoint's
 * pin (canonical ordering makes this deterministic) and return its
 * `color` override or the `PinKind` palette entry. Falls back to
 * `WIRE_STROKE` when either endpoint can't be resolved (dangling
 * cable, unknown kind). Both endpoints usually share a pin kind for
 * valid circuits; the validator warns via `PIN_KIND_MISMATCH` when
 * they don't.
 */
export function cableColor(
  cable: Cable,
  circuit: Circuit,
  registry: DeviceRegistry,
): string {
  const pin = leftPinConfig(cable, circuit, registry);
  if (!pin) return WIRE_STROKE;
  return pin.color ?? PIN_KIND_COLOUR[pin.kind];
}

/**
 * Stroke style for a cable: colour from the left endpoint's pin, plus
 * a dash pattern when the cable connects to a ground pin (either end).
 * The dash pattern is a schematic convention that visually distinguishes
 * return/ground current from supply/signal lines.
 */
export interface CableStyle {
  color: string;
  dashArray?: string;
}

export function cableStyle(
  cable: Cable,
  circuit: Circuit,
  registry: DeviceRegistry,
): CableStyle {
  const color = cableColor(cable, circuit, registry);
  const leftKind = leftPinConfig(cable, circuit, registry)?.kind;
  const rightKind = rightPinConfig(cable, circuit, registry)?.kind;
  const dashArray =
    leftKind === "ground" || rightKind === "ground" ? "6 4" : undefined;
  return { color, dashArray };
}

function leftPinConfig(
  cable: Cable,
  circuit: Circuit,
  registry: DeviceRegistry,
): PinConfiguration | undefined {
  return pinConfig(circuit, registry, cable.left.element, cable.left.pin);
}

function rightPinConfig(
  cable: Cable,
  circuit: Circuit,
  registry: DeviceRegistry,
): PinConfiguration | undefined {
  return pinConfig(circuit, registry, cable.right.element, cable.right.pin);
}

function pinConfig(
  circuit: Circuit,
  registry: DeviceRegistry,
  elementId: string,
  pinId: string,
): PinConfiguration | undefined {
  const el = circuit.elements[elementId];
  if (!el) return undefined;
  const def = registry[el.kind];
  if (!def) return undefined;
  return def.pins.find((p) => p.id === pinId);
}
