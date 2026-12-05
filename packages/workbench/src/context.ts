import { createContext, useContext, type Accessor } from "solid-js";
import type { DropZone, PanelLayout, PanelRegistry } from "./types";

export type ActiveDrop = {
  readonly stackId: string;
  readonly zone: DropZone;
};

export type WorkbenchContextValue = {
  /** Reactive accessor for the registry. Callers MUST call this each read
   * (don't destructure once at mount) — the caller passes a memoized
   * registry whose reference changes whenever any content/title thunk
   * does, and stale-destructured consumers render dead thunks. */
  readonly registry: Accessor<PanelRegistry>;
  /** Reactive accessor for the current layout, so children can compute the next tree. */
  readonly layout: Accessor<PanelLayout>;
  /** Emit a new layout to the parent. */
  readonly applyLayout: (next: PanelLayout) => void;
  /** Written by the hovered TabStack, read by the top-level dragEnd handler. */
  readonly activeDrop: Accessor<ActiveDrop | null>;
  readonly setActiveDrop: (next: ActiveDrop | null) => void;
};

export const WorkbenchContext = createContext<WorkbenchContextValue | null>(
  null,
);

export function useWorkbench(): WorkbenchContextValue {
  const ctx = useContext(WorkbenchContext);
  if (!ctx) {
    throw new Error(
      "useWorkbench() must be called from inside <Workbench>.",
    );
  }
  return ctx;
}
