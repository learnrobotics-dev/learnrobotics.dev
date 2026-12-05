import type {
  Cable,
  Circuit,
  ConfigFieldSpec,
  DeviceRegistry,
  HardwareElement,
  HardwareKind,
  PinId,
  Uuid,
  WorldPosition,
} from "./types.js";
import { newUuid } from "./uuid.js";

/**
 * All helpers are pure: `(circuit, ...args) => newCircuit`. No throws
 * on invalid input — the resulting circuit may fail `validateCircuit`
 * (that's the contract: mutate first, validate second). Direct writes
 * to the circuit outside these helpers are discouraged; use these so
 * element.connections and cable endpoints stay in sync.
 */

export function createCircuit(): Circuit {
  return { version: 1, elements: {}, cables: {} };
}

export interface PlaceElementResult {
  circuit: Circuit;
  id: Uuid;
}

export function placeElement(
  circuit: Circuit,
  kind: HardwareKind,
  position: WorldPosition,
  idGen: () => Uuid = newUuid,
): PlaceElementResult {
  const id = idGen();
  const element: HardwareElement = {
    kind,
    position: { x: position.x, y: position.y },
    config: {},
    connections: {},
  };
  return {
    circuit: {
      ...circuit,
      elements: { ...circuit.elements, [id]: element },
    },
    id,
  };
}

/**
 * `placeElement` + fill the new element's `config` with defaults from
 * the kind's `DeviceConfiguration.configFields`. Fields with
 * `defaultAllocator: "next-can-id"` get the lowest positive integer
 * not already used by another element of the same kind.
 */
export function placeElementWithDefaults(
  circuit: Circuit,
  registry: DeviceRegistry,
  kind: HardwareKind,
  position: WorldPosition,
  idGen: () => Uuid = newUuid,
): PlaceElementResult {
  const { circuit: afterPlace, id } = placeElement(
    circuit,
    kind,
    position,
    idGen,
  );
  const def = registry[kind];
  if (!def?.configFields || def.configFields.length === 0) {
    return { circuit: afterPlace, id };
  }
  const config: Record<string, string> = {};
  for (const field of def.configFields) {
    const value = defaultFor(field, afterPlace, kind);
    if (value !== undefined) config[field.id] = value;
  }
  if (Object.keys(config).length === 0) return { circuit: afterPlace, id };
  const el = afterPlace.elements[id]!;
  return {
    circuit: {
      ...afterPlace,
      elements: { ...afterPlace.elements, [id]: { ...el, config } },
    },
    id,
  };
}

function defaultFor(
  field: ConfigFieldSpec,
  circuit: Circuit,
  kind: HardwareKind,
): string | undefined {
  if (field.defaultAllocator === "next-can-id") {
    return String(nextAvailableCanId(circuit, kind, field.id));
  }
  return field.default;
}

/**
 * Lowest positive integer not already used by any element of `kind`
 * on `circuit`. Scans `element.config[fieldId]` (default `"canId"`).
 * Starts from 1 — CAN ID 0 is often reserved as broadcast in FRC.
 */
export function nextAvailableCanId(
  circuit: Circuit,
  kind: HardwareKind,
  fieldId: string = "canId",
): number {
  const used = new Set<number>();
  for (const el of Object.values(circuit.elements)) {
    if (el.kind !== kind) continue;
    const raw = el.config[fieldId];
    if (raw === undefined) continue;
    const n = Number(raw);
    if (Number.isFinite(n) && Number.isInteger(n) && n >= 0) used.add(n);
  }
  let candidate = 1;
  while (used.has(candidate)) candidate++;
  return candidate;
}

/**
 * Move an element to a new world position. Every cable attached to the
 * element is updated so its endpoint waypoint follows the pin:
 *
 * - **Both endpoints on the moved element** (self-cable): translate all
 *   waypoints by the delta so the whole wire moves with the device.
 * - **One endpoint on the moved element, cable has >=3 waypoints**:
 *   shift the endpoint waypoint plus the adjacent intermediate waypoint
 *   on the aligned axis, preserving orthogonality of the first segment.
 * - **One endpoint, cable has exactly 2 waypoints**: shift the endpoint.
 *   If the new segment is no longer orthogonal, insert one elbow at
 *   `(newEndpoint.x, otherEndpoint.y)` so the wire becomes a clean L
 *   rather than a diagonal.
 *
 * The result still passes `validateCircuit` for the moved element's
 * cables as long as the input was valid.
 */
export function moveElement(
  circuit: Circuit,
  id: Uuid,
  to: WorldPosition,
): Circuit {
  const el = circuit.elements[id];
  if (!el) return circuit;
  const dx = to.x - el.position.x;
  const dy = to.y - el.position.y;
  if (dx === 0 && dy === 0) return circuit;

  const nextElements: Record<Uuid, HardwareElement> = {
    ...circuit.elements,
    [id]: { ...el, position: { x: to.x, y: to.y } },
  };

  const nextCables: Record<Uuid, Cable> = { ...circuit.cables };
  for (const [cableId, cable] of Object.entries(circuit.cables)) {
    const leftOn = cable.left.element === id;
    const rightOn = cable.right.element === id;
    if (!leftOn && !rightOn) continue;

    let waypoints = cable.waypoints;
    if (leftOn && rightOn) {
      waypoints = waypoints.map((w) => ({ x: w.x + dx, y: w.y + dy }));
    } else if (leftOn) {
      waypoints = shiftCableEndpoint(waypoints, "left", dx, dy);
    } else {
      waypoints = shiftCableEndpoint(waypoints, "right", dx, dy);
    }
    nextCables[cableId] = { ...cable, waypoints };
  }

  return { ...circuit, elements: nextElements, cables: nextCables };
}

/**
 * Translate a cable endpoint by (dx, dy) and repair orthogonality of
 * the adjacent segment when possible. Pure — returns a new array.
 */
export function shiftCableEndpoint(
  waypoints: WorldPosition[],
  end: "left" | "right",
  dx: number,
  dy: number,
): WorldPosition[] {
  if (waypoints.length === 0) return [];
  if (dx === 0 && dy === 0) {
    return waypoints.map((w) => ({ x: w.x, y: w.y }));
  }
  const next = waypoints.map((w) => ({ x: w.x, y: w.y }));
  const endIdx = end === "left" ? 0 : next.length - 1;
  const adjIdx = end === "left" ? 1 : next.length - 2;
  const originalEnd = waypoints[endIdx]!;
  next[endIdx] = { x: originalEnd.x + dx, y: originalEnd.y + dy };

  if (waypoints.length < 2) return next;

  if (waypoints.length >= 3) {
    // Intermediate waypoint adjacent — shift on the perpendicular axis
    // so the first segment stays orthogonal.
    const originalAdj = waypoints[adjIdx]!;
    if (originalEnd.y === originalAdj.y) {
      next[adjIdx] = { x: originalAdj.x, y: originalAdj.y + dy };
    } else if (originalEnd.x === originalAdj.x) {
      next[adjIdx] = { x: originalAdj.x + dx, y: originalAdj.y };
    }
    // else: original segment was diagonal already — don't repair.
    return next;
  }

  // 2-waypoint cable: the adjacent waypoint is the other endpoint, which
  // we must not move. Insert one elbow so the wire stays orthogonal.
  const newEnd = next[endIdx]!;
  const other = next[end === "left" ? 1 : 0]!;
  const stillOrthogonal = newEnd.x === other.x || newEnd.y === other.y;
  if (stillOrthogonal) return next;

  const elbow = { x: newEnd.x, y: other.y };
  if (end === "left") {
    next.splice(1, 0, elbow);
  } else {
    next.splice(next.length - 1, 0, elbow);
  }
  return next;
}

export function removeElement(circuit: Circuit, id: Uuid): Circuit {
  if (!circuit.elements[id]) return circuit;
  const touching = Object.entries(circuit.cables)
    .filter(([, c]) => c.left.element === id || c.right.element === id)
    .map(([cableId]) => cableId);
  let result = circuit;
  for (const cableId of touching) {
    result = removeCable(result, cableId);
  }
  const nextElements = { ...result.elements };
  delete nextElements[id];
  return { ...result, elements: nextElements };
}

export interface ConnectCableResult {
  circuit: Circuit;
  id: Uuid;
}

/**
 * Wire two pins together. Endpoints are re-ordered to canonical form
 * (`left.element <= right.element` lex, tie-break by pin id); if the
 * swap happens, `waypoints` is reversed too.
 *
 * Doesn't guard against self-connections, bad kinds, non-orthogonal
 * segments, or mismatched endpoint anchors — `validateCircuit` catches
 * those. Does canonicalize waypoints (drop zero-length + collinear
 * segments).
 */
export function connectCable(
  circuit: Circuit,
  left: PinId,
  right: PinId,
  waypoints: WorldPosition[],
  idGen: () => Uuid = newUuid,
): ConnectCableResult {
  const id = idGen();
  const { left: l, right: r, swapped } = canonicalEndpoints(left, right);
  const ordered = swapped ? [...waypoints].reverse() : [...waypoints];
  const cable: Cable = {
    left: { element: l.element, pin: l.pin },
    right: { element: r.element, pin: r.pin },
    waypoints: canonicalizeWaypoints(ordered),
  };

  let elements = circuit.elements;
  elements = withCableAttached(elements, id, cable.left);
  elements = withCableAttached(elements, id, cable.right);

  return {
    circuit: {
      ...circuit,
      elements,
      cables: { ...circuit.cables, [id]: cable },
    },
    id,
  };
}

export function removeCable(circuit: Circuit, cableId: Uuid): Circuit {
  const cable = circuit.cables[cableId];
  if (!cable) return circuit;
  let elements = circuit.elements;
  elements = withCableDetached(elements, cableId, cable.left);
  elements = withCableDetached(elements, cableId, cable.right);
  const nextCables = { ...circuit.cables };
  delete nextCables[cableId];
  return { ...circuit, elements, cables: nextCables };
}

// ---- Geometry helpers -----------------------------------------------------

/**
 * Collapse zero-length and collinear segments. Preserves endpoints.
 * Non-orthogonal input is *not* repaired — `validateCircuit` surfaces it.
 */
export function canonicalizeWaypoints(
  waypoints: WorldPosition[],
): WorldPosition[] {
  if (waypoints.length < 2) {
    return waypoints.map((w) => ({ x: w.x, y: w.y }));
  }
  const out: WorldPosition[] = [{ x: waypoints[0]!.x, y: waypoints[0]!.y }];
  for (let i = 1; i < waypoints.length; i++) {
    const cur = waypoints[i]!;
    const last = out[out.length - 1]!;
    if (last.x === cur.x && last.y === cur.y) continue;
    if (out.length >= 2) {
      const prev = out[out.length - 2]!;
      const sameX = prev.x === last.x && last.x === cur.x;
      const sameY = prev.y === last.y && last.y === cur.y;
      if (sameX || sameY) {
        out[out.length - 1] = { x: cur.x, y: cur.y };
        continue;
      }
    }
    out.push({ x: cur.x, y: cur.y });
  }
  return out;
}

export interface CanonicalEndpoints {
  left: PinId;
  right: PinId;
  swapped: boolean;
}

export function canonicalEndpoints(a: PinId, b: PinId): CanonicalEndpoints {
  if (a.element < b.element) return { left: a, right: b, swapped: false };
  if (a.element > b.element) return { left: b, right: a, swapped: true };
  if (a.pin <= b.pin) return { left: a, right: b, swapped: false };
  return { left: b, right: a, swapped: true };
}

/** World position of a pin on an instance — element center + pin offset. */
export function pinWorldPosition(
  circuit: Circuit,
  registry: DeviceRegistry,
  ref: PinId,
): WorldPosition | undefined {
  const el = circuit.elements[ref.element];
  if (!el) return undefined;
  const def = registry[el.kind];
  if (!def) return undefined;
  const pin = def.pins.find((p) => p.id === ref.pin);
  if (!pin) return undefined;
  const local = effectivePinLocal(pin.position, el.flipH, el.flipV);
  return {
    x: el.position.x + local.x,
    y: el.position.y + local.y,
  };
}

/** Pin local position after applying the element's flip flags. */
export function effectivePinLocal(
  position: WorldPosition,
  flipH?: boolean,
  flipV?: boolean,
): WorldPosition {
  return {
    x: flipH ? -position.x : position.x,
    y: flipV ? -position.y : position.y,
  };
}

/** Pin side after applying the element's flip flags. */
export function effectivePinSide<T extends string | undefined>(
  side: T,
  flipH?: boolean,
  flipV?: boolean,
): T {
  if (flipH) {
    if (side === "left") return "right" as T;
    if (side === "right") return "left" as T;
  }
  if (flipV) {
    if (side === "top") return "bottom" as T;
    if (side === "bottom") return "top" as T;
  }
  return side;
}

// ---- Internal -------------------------------------------------------------

function withCableAttached(
  elements: Record<Uuid, HardwareElement>,
  cableId: Uuid,
  pin: PinId,
): Record<Uuid, HardwareElement> {
  const el = elements[pin.element];
  if (!el) return elements;
  const list = el.connections[pin.pin] ?? [];
  return {
    ...elements,
    [pin.element]: {
      ...el,
      connections: { ...el.connections, [pin.pin]: [...list, cableId] },
    },
  };
}

function withCableDetached(
  elements: Record<Uuid, HardwareElement>,
  cableId: Uuid,
  pin: PinId,
): Record<Uuid, HardwareElement> {
  const el = elements[pin.element];
  if (!el) return elements;
  const list = el.connections[pin.pin];
  if (!list) return elements;
  const idx = list.indexOf(cableId);
  if (idx === -1) return elements;
  const next = [...list.slice(0, idx), ...list.slice(idx + 1)];
  let nextConnections: Record<string, Uuid[]>;
  if (next.length === 0) {
    nextConnections = { ...el.connections };
    delete nextConnections[pin.pin];
  } else {
    nextConnections = { ...el.connections, [pin.pin]: next };
  }
  return {
    ...elements,
    [pin.element]: { ...el, connections: nextConnections },
  };
}

/**
 * Column assignments for `autoLayoutCircuit`. Devices flow left to
 * right: power source → distribution → control → actuation. Same-column
 * devices stack vertically.
 */
const AUTO_LAYOUT_COLUMN: Record<HardwareKind, number> = {
  battery: 0,
  pdh: 1,
  "systemcore-simple": 1,
  "pwm-motor-controller": 2,
  "dc-motor": 3,
};

const AUTO_LAYOUT_COLUMN_GAP = 160;
const AUTO_LAYOUT_ROW_GAP = 60;

/**
 * Rewrite every element's position into a tidy column layout, then
 * reseed each cable's waypoints with a trivial L so the auto-router has
 * something orthogonal to canonicalize. Pure — caller is expected to
 * run libavoid afterward to produce the final wire geometry.
 */
export function autoLayoutCircuit(
  circuit: Circuit,
  registry: DeviceRegistry,
): Circuit {
  type Entry = { id: Uuid; element: HardwareElement; width: number; height: number };
  const columns = new Map<number, Entry[]>();

  for (const [id, element] of Object.entries(circuit.elements)) {
    const def = registry[element.kind];
    if (!def) continue;
    const col = AUTO_LAYOUT_COLUMN[element.kind] ?? 0;
    const bucket = columns.get(col) ?? [];
    bucket.push({ id, element, width: def.size.width, height: def.size.height });
    columns.set(col, bucket);
  }

  const sortedCols = [...columns.keys()].sort((a, b) => a - b);

  // Column x-centers: pack column widths left to right, then shift the
  // whole run so it centers on world origin.
  const colX = new Map<number, number>();
  let xCursor = 0;
  for (const col of sortedCols) {
    const widest = Math.max(...columns.get(col)!.map((e) => e.width));
    colX.set(col, xCursor + widest / 2);
    xCursor += widest + AUTO_LAYOUT_COLUMN_GAP;
  }
  const shiftX = -(xCursor - AUTO_LAYOUT_COLUMN_GAP) / 2;
  for (const [col, x] of colX) colX.set(col, x + shiftX);

  const nextPositions = new Map<Uuid, WorldPosition>();
  for (const col of sortedCols) {
    const bucket = columns.get(col)!;
    const totalHeight =
      bucket.reduce((sum, e) => sum + e.height, 0) +
      AUTO_LAYOUT_ROW_GAP * Math.max(0, bucket.length - 1);
    let yCursor = -totalHeight / 2;
    for (const entry of bucket) {
      nextPositions.set(entry.id, {
        x: colX.get(col)!,
        y: yCursor + entry.height / 2,
      });
      yCursor += entry.height + AUTO_LAYOUT_ROW_GAP;
    }
  }

  const nextElements: Record<Uuid, HardwareElement> = {};
  for (const [id, element] of Object.entries(circuit.elements)) {
    const pos = nextPositions.get(id);
    nextElements[id] = pos ? { ...element, position: pos } : element;
  }

  const withNewPositions: Circuit = {
    ...circuit,
    elements: nextElements,
    cables: circuit.cables,
  };

  const nextCables: Record<Uuid, Cable> = {};
  for (const [cableId, cable] of Object.entries(circuit.cables)) {
    const from = pinWorldPosition(withNewPositions, registry, cable.left);
    const to = pinWorldPosition(withNewPositions, registry, cable.right);
    if (!from || !to) {
      nextCables[cableId] = cable;
      continue;
    }
    const seed =
      from.x === to.x || from.y === to.y
        ? [from, to]
        : [from, { x: to.x, y: from.y }, to];
    nextCables[cableId] = { ...cable, waypoints: canonicalizeWaypoints(seed) };
  }

  return { ...withNewPositions, cables: nextCables };
}
