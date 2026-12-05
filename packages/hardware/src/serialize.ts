import type {
  Cable,
  Circuit,
  DeviceRegistry,
  HardwareElement,
  PinId,
  Uuid,
  WorldPosition,
} from "./types.js";
import { validateCircuit, type Issue } from "./validation.js";

/**
 * Deterministic round-trip format. Keys sorted inside every object,
 * waypoint coords rounded to one decimal. Same circuit saved twice
 * produces byte-identical JSON — matters for diffs and cache keys.
 */
export function toJSON(circuit: Circuit): string {
  const normalized = {
    version: circuit.version,
    elements: sortedRecord(circuit.elements, normalizeElement),
    cables: sortedRecord(circuit.cables, normalizeCable),
  };
  return JSON.stringify(normalized, null, 2);
}

export type ParseResult =
  | { ok: true; circuit: Circuit; issues: Issue[] }
  | { ok: false; error: string };

/**
 * Parse + shape-check + full `validateCircuit` against the given registry.
 * `ok: false` only on structural failures (malformed JSON, wrong shape).
 * `ok: true` with non-empty `issues` means the document round-trips but
 * contains errors/warnings the caller should surface.
 */
export function fromJSON(raw: string, registry: DeviceRegistry): ParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    return { ok: false, error: `Invalid JSON: ${(err as Error).message}` };
  }
  const shaped = asCircuit(parsed);
  if (!shaped.ok) return { ok: false, error: shaped.error };
  const issues = validateCircuit(shaped.circuit, registry);
  return { ok: true, circuit: shaped.circuit, issues };
}

// ---- Shape checking -------------------------------------------------------

type ShapeResult =
  { ok: true; circuit: Circuit } | { ok: false; error: string };

function asCircuit(value: unknown): ShapeResult {
  if (!isObject(value))
    return { ok: false, error: "circuit must be an object" };
  if (value.version !== 1) {
    return {
      ok: false,
      error: `unsupported circuit version: ${JSON.stringify(value.version)}`,
    };
  }
  if (!isObject(value.elements)) {
    return { ok: false, error: "circuit.elements must be an object" };
  }
  if (!isObject(value.cables)) {
    return { ok: false, error: "circuit.cables must be an object" };
  }
  const elements: Record<Uuid, HardwareElement> = {};
  for (const [id, raw] of Object.entries(value.elements)) {
    const el = asElement(raw);
    if (!el.ok) return { ok: false, error: `elements[${id}]: ${el.error}` };
    elements[id] = el.element;
  }
  const cables: Record<Uuid, Cable> = {};
  for (const [id, raw] of Object.entries(value.cables)) {
    const c = asCable(raw);
    if (!c.ok) return { ok: false, error: `cables[${id}]: ${c.error}` };
    cables[id] = c.cable;
  }
  return { ok: true, circuit: { version: 1, elements, cables } };
}

function asElement(
  value: unknown,
): { ok: true; element: HardwareElement } | { ok: false; error: string } {
  if (!isObject(value))
    return { ok: false, error: "element must be an object" };
  if (typeof value.kind !== "string") {
    return { ok: false, error: "element.kind must be a string" };
  }
  const position = asPosition(value.position);
  if (!position.ok) return { ok: false, error: `position: ${position.error}` };
  if (!isObject(value.connections)) {
    return { ok: false, error: "element.connections must be an object" };
  }
  const connections: Record<string, Uuid[]> = {};
  for (const [pin, ids] of Object.entries(value.connections)) {
    if (!Array.isArray(ids) || ids.some((id) => typeof id !== "string")) {
      return { ok: false, error: `connections[${pin}] must be string[]` };
    }
    connections[pin] = ids as string[];
  }
  return {
    ok: true,
    element: {
      kind: value.kind as HardwareElement["kind"],
      position: position.value,
      config: {},
      connections,
    },
  };
}

function asCable(
  value: unknown,
): { ok: true; cable: Cable } | { ok: false; error: string } {
  if (!isObject(value)) return { ok: false, error: "cable must be an object" };
  const left = asPinId(value.left);
  if (!left.ok) return { ok: false, error: `left: ${left.error}` };
  const right = asPinId(value.right);
  if (!right.ok) return { ok: false, error: `right: ${right.error}` };
  if (!Array.isArray(value.waypoints)) {
    return { ok: false, error: "waypoints must be an array" };
  }
  const waypoints: WorldPosition[] = [];
  for (let i = 0; i < value.waypoints.length; i++) {
    const w = asPosition(value.waypoints[i]);
    if (!w.ok) return { ok: false, error: `waypoints[${i}]: ${w.error}` };
    waypoints.push(w.value);
  }
  return {
    ok: true,
    cable: { left: left.value, right: right.value, waypoints },
  };
}

function asPinId(
  value: unknown,
): { ok: true; value: PinId } | { ok: false; error: string } {
  if (!isObject(value)) return { ok: false, error: "must be an object" };
  if (typeof value.element !== "string") {
    return { ok: false, error: "element must be a string" };
  }
  if (typeof value.pin !== "string") {
    return { ok: false, error: "pin must be a string" };
  }
  return { ok: true, value: { element: value.element, pin: value.pin } };
}

function asPosition(
  value: unknown,
): { ok: true; value: WorldPosition } | { ok: false; error: string } {
  if (!isObject(value)) return { ok: false, error: "must be an object" };
  if (typeof value.x !== "number" || typeof value.y !== "number") {
    return { ok: false, error: "must have numeric x and y" };
  }
  return { ok: true, value: { x: value.x, y: value.y } };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// ---- Normalization for deterministic output -------------------------------

function sortedRecord<V, Out>(
  record: Record<string, V>,
  normalize: (v: V) => Out,
): Record<string, Out> {
  const out: Record<string, Out> = {};
  for (const key of Object.keys(record).sort()) {
    out[key] = normalize(record[key]!);
  }
  return out;
}

function normalizeElement(el: HardwareElement) {
  const connections: Record<string, Uuid[]> = {};
  for (const key of Object.keys(el.connections).sort()) {
    connections[key] = [...el.connections[key]!].sort();
  }
  return {
    kind: el.kind,
    position: roundPosition(el.position),
    config: {},
    connections,
  };
}

function normalizeCable(cable: Cable) {
  return {
    left: { element: cable.left.element, pin: cable.left.pin },
    right: { element: cable.right.element, pin: cable.right.pin },
    waypoints: cable.waypoints.map(roundPosition),
  };
}

function roundPosition(p: WorldPosition): WorldPosition {
  return { x: round1(p.x), y: round1(p.y) };
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}
