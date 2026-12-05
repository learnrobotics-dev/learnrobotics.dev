import { createSignal } from "solid-js";
import {
  DragDropProvider,
  DragDropSensors,
  DragOverlay,
  type DragEvent,
} from "@thisbeyond/solid-dnd";
import { WorkbenchContext, type ActiveDrop } from "./context";
import type { PanelLayout, PanelRegistry } from "./types";
import { applyDrop } from "./tree";
import { LayoutNode } from "./LayoutNode";

export type WorkbenchProps = {
  readonly layout: PanelLayout;
  readonly registry: PanelRegistry;
  readonly onLayoutChange?: (next: PanelLayout) => void;
};

export function Workbench(props: WorkbenchProps) {
  const [activeDrop, setActiveDrop] = createSignal<ActiveDrop | null>(null);

  const emit = (next: PanelLayout) => {
    if (props.onLayoutChange) props.onLayoutChange(next);
  };

  const handleDragEnd = (event: DragEvent) => {
    const drop = activeDrop();
    const data = event.draggable.data as
      | { sourceStackId?: string; tabId?: string }
      | undefined;
    if (!drop || !data?.sourceStackId || !data?.tabId) {
      setActiveDrop(null);
      return;
    }
    const next = applyDrop(props.layout, data.sourceStackId, data.tabId, {
      stackId: drop.stackId,
      zone: drop.zone,
    });
    if (next !== props.layout) emit(next);
    setActiveDrop(null);
  };

  return (
    <WorkbenchContext.Provider
      value={{
        registry: () => props.registry,
        layout: () => props.layout,
        applyLayout: emit,
        activeDrop,
        setActiveDrop,
      }}
    >
      <DragDropProvider onDragEnd={handleDragEnd}>
        <DragDropSensors />
        <div
          data-testid="wb-root"
          class="relative flex h-full min-h-0 w-full min-w-0"
        >
          <LayoutNode node={props.layout} />
        </div>
        <DragOverlay>
          {(active) => {
            const data = (active?.data ?? {}) as { tabId?: string };
            const raw = data.tabId
              ? props.registry[data.tabId]?.title
              : undefined;
            const title =
              (typeof raw === "function" ? (raw as () => string)() : raw) ??
              data.tabId ??
              "";
            return (
              <div class="pointer-events-none inline-flex items-center gap-1.5 border border-accent-primary/60 bg-background px-3 py-1 text-xs text-foreground shadow-lg">
                {title}
              </div>
            );
          }}
        </DragOverlay>
      </DragDropProvider>
    </WorkbenchContext.Provider>
  );
}
