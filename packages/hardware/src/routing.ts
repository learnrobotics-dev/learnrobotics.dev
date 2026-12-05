import { AvoidLib } from "libavoid-js";
import type {
  Cable,
  Circuit,
  DeviceRegistry,
  PinConfiguration,
  PinId,
  PinSide,
  Uuid,
  WorldPosition,
} from "./types.js";
import {
  canonicalEndpoints,
  canonicalizeWaypoints,
  effectivePinSide,
  pinWorldPosition,
} from "./circuit.js";

/**
 * Orthogonal connector routing via libavoid-js (WASM). Pure async
 * surface — no DOM, no Solid. The caller (web app or Storybook) is
 * responsible for supplying the .wasm asset URL on first load.
 *
 * Routing strategy: every wire leaves its pin with a fixed-length
 * straight stub perpendicular to the device edge (`STUB_LENGTH`), then
 * libavoid routes the rest between the stub endpoints. The stub is
 * static — not computed by libavoid — so wires always visibly originate
 * from the pin edge before any obstacle avoidance kicks in.
 */

const STUB_LENGTH = 15;
/**
 * libavoid keeps wires at least this far from any device body. Must
 * stay larger than `IDEAL_NUDGING_DISTANCE` — otherwise libavoid
 * produces diagonal joins where a nudged connector can't fit in the
 * shape buffer channel.
 */
const SHAPE_BUFFER_DISTANCE = 15;
/** Minimum separation between parallel wires. */
const IDEAL_NUDGING_DISTANCE = 10;

let loadPromise: Promise<void> | null = null;

export async function loadAvoid(wasmUrl?: string): Promise<void> {
  if (!loadPromise) {
    loadPromise = AvoidLib.load(wasmUrl).catch((err) => {
      loadPromise = null;
      throw err;
    });
  }
  return loadPromise;
}

export function avoidReady(): boolean {
  return AvoidLib.avoidLib !== undefined;
}

/**
 * Re-route every cable in the circuit using libavoid's orthogonal
 * router with nudging. Devices become obstacles; existing cable
 * waypoints are discarded. Returns a new Circuit; `elements` and cable
 * endpoints are unchanged, only `cables[*].waypoints` is rewritten.
 */
export async function routeCircuit(
  circuit: Circuit,
  registry: DeviceRegistry,
  wasmUrl?: string,
): Promise<Circuit> {
  if (!avoidReady()) await loadAvoid(wasmUrl);
  const Avoid = AvoidLib.getInstance();

  const router = new Avoid.Router(Avoid.RouterFlag.OrthogonalRouting);
  router.setRoutingParameter(
    Avoid.RoutingParameter.shapeBufferDistance,
    SHAPE_BUFFER_DISTANCE,
  );
  router.setRoutingParameter(
    Avoid.RoutingParameter.idealNudgingDistance,
    IDEAL_NUDGING_DISTANCE,
  );
  // Nudge parallel runs apart so two wires never share a channel.
  router.setRoutingOption(
    Avoid.RoutingOption.nudgeOrthogonalSegmentsConnectedToShapes,
    true,
  );
  router.setRoutingOption(
    Avoid.RoutingOption.nudgeOrthogonalTouchingColinearSegments,
    true,
  );
  router.setRoutingOption(
    Avoid.RoutingOption.nudgeSharedPathsWithCommonEndPoint,
    true,
  );
  router.setRoutingOption(
    Avoid.RoutingOption.performUnifyingNudgingPreprocessingStep,
    true,
  );
  router.setRoutingOption(
    Avoid.RoutingOption.penaliseOrthogonalSharedPathsAtConnEnds,
    true,
  );

  try {
    // Add every element as an obstacle so wires route around it.
    for (const el of Object.values(circuit.elements)) {
      const def = registry[el.kind];
      if (!def) continue;
      router.addShape({
        x: el.position.x - def.size.width / 2,
        y: el.position.y - def.size.height / 2,
        width: def.size.width,
        height: def.size.height,
      });
    }

    interface PendingCable {
      cableId: Uuid;
      cable: Cable;
      pinA: WorldPosition;
      stubA: WorldPosition;
      sideA: PinSide | undefined;
      pinB: WorldPosition;
      stubB: WorldPosition;
      sideB: PinSide | undefined;
      conn: ReturnType<typeof router.addConnector>;
    }

    const pending: PendingCable[] = [];
    for (const [cableId, cable] of Object.entries(circuit.cables)) {
      const endA = resolveStub(circuit, registry, cable.left);
      const endB = resolveStub(circuit, registry, cable.right);
      if (!endA || !endB) continue; // dangling — leave cable unchanged below
      const conn = router.addConnector(
        {
          x: endA.stub.x,
          y: endA.stub.y,
          directions: sideToConnDir(Avoid, endA.side),
        },
        {
          x: endB.stub.x,
          y: endB.stub.y,
          directions: sideToConnDir(Avoid, endB.side),
        },
      );
      pending.push({
        cableId,
        cable,
        pinA: endA.pin,
        stubA: endA.stub,
        sideA: endA.side,
        pinB: endB.pin,
        stubB: endB.stub,
        sideB: endB.side,
        conn,
      });
    }

    router.processTransaction();

    const nextCables: Record<Uuid, Cable> = { ...circuit.cables };
    for (const p of pending) {
      const route = p.conn.displayRoute();
      // route is [stubA, ..., stubB] — prepend the actual pin position
      // on each side so the committed polyline starts/ends at the pin.
      let waypoints: WorldPosition[] = [
        p.pinA,
        ...route.map((pt) => ({ x: pt.x, y: pt.y })),
        p.pinB,
      ];
      // libavoid nudges free-point endpoints by small fractional offsets
      // perpendicular to the connector direction — this slants the first
      // and last segments off the stub axis. Snap them back to orthogonal
      // using the pin side as the axis hint.
      waypoints = snapStubOrthogonal(waypoints, "left", p.sideA);
      waypoints = snapStubOrthogonal(waypoints, "right", p.sideB);
      const canonical = canonicalizeWaypoints(waypoints);
      nextCables[p.cableId] = { ...p.cable, waypoints: canonical };
    }

    return { ...circuit, cables: nextCables };
  } finally {
    router.delete();
  }
}

/**
 * Compute a routed polyline for a single new cable between two pins,
 * treating every existing cable + device as context so libavoid nudges
 * the new wire away from them. Returns the polyline in `left → right`
 * order (per `canonicalEndpoints`), ready to pass to `connectCable`.
 */
export async function routeNewCable(
  circuit: Circuit,
  registry: DeviceRegistry,
  from: PinId,
  to: PinId,
  wasmUrl?: string,
): Promise<WorldPosition[]> {
  if (!avoidReady()) await loadAvoid(wasmUrl);
  const Avoid = AvoidLib.getInstance();

  const { left, right, swapped } = canonicalEndpoints(from, to);
  const endA = resolveStub(circuit, registry, left);
  const endB = resolveStub(circuit, registry, right);
  if (!endA || !endB) return [];

  const router = new Avoid.Router(Avoid.RouterFlag.OrthogonalRouting);
  router.setRoutingParameter(
    Avoid.RoutingParameter.shapeBufferDistance,
    SHAPE_BUFFER_DISTANCE,
  );
  router.setRoutingParameter(
    Avoid.RoutingParameter.idealNudgingDistance,
    IDEAL_NUDGING_DISTANCE,
  );
  // Nudge parallel runs apart so two wires never share a channel.
  router.setRoutingOption(
    Avoid.RoutingOption.nudgeOrthogonalSegmentsConnectedToShapes,
    true,
  );
  router.setRoutingOption(
    Avoid.RoutingOption.nudgeOrthogonalTouchingColinearSegments,
    true,
  );
  router.setRoutingOption(
    Avoid.RoutingOption.nudgeSharedPathsWithCommonEndPoint,
    true,
  );
  router.setRoutingOption(
    Avoid.RoutingOption.performUnifyingNudgingPreprocessingStep,
    true,
  );
  router.setRoutingOption(
    Avoid.RoutingOption.penaliseOrthogonalSharedPathsAtConnEnds,
    true,
  );

  try {
    for (const el of Object.values(circuit.elements)) {
      const def = registry[el.kind];
      if (!def) continue;
      router.addShape({
        x: el.position.x - def.size.width / 2,
        y: el.position.y - def.size.height / 2,
        width: def.size.width,
        height: def.size.height,
      });
    }

    for (const cable of Object.values(circuit.cables)) {
      const a = resolveStub(circuit, registry, cable.left);
      const b = resolveStub(circuit, registry, cable.right);
      if (!a || !b) continue;
      router.addConnector(
        { x: a.stub.x, y: a.stub.y, directions: sideToConnDir(Avoid, a.side) },
        { x: b.stub.x, y: b.stub.y, directions: sideToConnDir(Avoid, b.side) },
      );
    }

    const newConn = router.addConnector(
      {
        x: endA.stub.x,
        y: endA.stub.y,
        directions: sideToConnDir(Avoid, endA.side),
      },
      {
        x: endB.stub.x,
        y: endB.stub.y,
        directions: sideToConnDir(Avoid, endB.side),
      },
    );

    router.processTransaction();

    const route = newConn.displayRoute();
    const waypoints: WorldPosition[] = [
      endA.pin,
      ...route.map((pt) => ({ x: pt.x, y: pt.y })),
      endB.pin,
    ];
    const canonical = canonicalizeWaypoints(waypoints);
    // canonical is in left→right order already because we routed from
    // the canonicalized `left` to `right`. If the caller passed args in
    // the opposite order, they get canonical order back — connectCable
    // reorders anyway, so this is fine either way.
    if (swapped) {
      // Caller's original "from" was our "right"; return in their order.
      return canonical.slice().reverse();
    }
    return canonical;
  } finally {
    router.delete();
  }
}

// ---- Internal -------------------------------------------------------------

interface ResolvedStub {
  pin: WorldPosition;
  stub: WorldPosition;
  side: PinSide | undefined;
}

function resolveStub(
  circuit: Circuit,
  registry: DeviceRegistry,
  ref: PinId,
): ResolvedStub | null {
  const pin = pinWorldPosition(circuit, registry, ref);
  if (!pin) return null;
  const el = circuit.elements[ref.element]!;
  const def = registry[el.kind]!;
  const pinDef = def.pins.find((p) => p.id === ref.pin) as
    | PinConfiguration
    | undefined;
  const side = effectivePinSide(pinDef?.side, el.flipH, el.flipV);
  const stub = stubPosition(pin, side);
  return { pin, stub, side };
}

/**
 * If the first (or last) segment is diagonal — which happens when
 * libavoid applies a fractional nudge to a free-point endpoint — insert
 * one elbow to restore orthogonality, keeping the first segment on the
 * pin's side axis. This also guarantees the mandatory pin stub is a
 * clean straight segment.
 */
function snapStubOrthogonal(
  waypoints: WorldPosition[],
  end: "left" | "right",
  side: PinSide | undefined,
): WorldPosition[] {
  if (waypoints.length < 2) return waypoints;
  const idx = end === "left" ? 0 : waypoints.length - 1;
  const neighborIdx = end === "left" ? 1 : waypoints.length - 2;
  const pin = waypoints[idx]!;
  const neighbor = waypoints[neighborIdx]!;
  if (pin.x === neighbor.x || pin.y === neighbor.y) return waypoints;
  // Place the elbow so the segment adjacent to the pin stays on the
  // side axis (horizontal for left/right sides, vertical for top/bottom).
  const elbow: WorldPosition =
    side === "top" || side === "bottom"
      ? { x: pin.x, y: neighbor.y }
      : { x: neighbor.x, y: pin.y };
  const next = waypoints.slice();
  if (end === "left") next.splice(1, 0, elbow);
  else next.splice(next.length - 1, 0, elbow);
  return next;
}

function stubPosition(
  pin: WorldPosition,
  side: PinSide | undefined,
): WorldPosition {
  switch (side) {
    case "left":
      return { x: pin.x - STUB_LENGTH, y: pin.y };
    case "right":
      return { x: pin.x + STUB_LENGTH, y: pin.y };
    case "top":
      return { x: pin.x, y: pin.y - STUB_LENGTH };
    case "bottom":
      return { x: pin.x, y: pin.y + STUB_LENGTH };
    default:
      return { x: pin.x, y: pin.y };
  }
}

function sideToConnDir(
  Avoid: ReturnType<typeof AvoidLib.getInstance>,
  side: PinSide | undefined,
): number {
  switch (side) {
    case "left":
      return Avoid.ConnDirFlag.ConnDirLeft;
    case "right":
      return Avoid.ConnDirFlag.ConnDirRight;
    case "top":
      return Avoid.ConnDirFlag.ConnDirUp;
    case "bottom":
      return Avoid.ConnDirFlag.ConnDirDown;
    default:
      return Avoid.ConnDirFlag.ConnDirAll;
  }
}
