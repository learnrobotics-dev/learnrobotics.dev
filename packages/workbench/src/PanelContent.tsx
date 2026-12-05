import { Show } from "solid-js";
import { useWorkbench } from "./context";

export function PanelContent(props: { readonly tabId: string }) {
  const ctx = useWorkbench();
  const entry = () => ctx.registry()[props.tabId];
  return (
    <Show
      when={entry()}
      // `keyed` is load-bearing: without it, Show's non-keyed `condition`
      // memo only fires on truthy↔falsy transitions, so switching from one
      // registered tab to another (both truthy entries) never re-invokes
      // this children function, leaving stale content JSX in the DOM.
      keyed
      fallback={
        <div
          data-testid={`wb-missing-${props.tabId}`}
          class="flex h-full flex-col items-center justify-center gap-1 p-4 text-xs italic text-foreground-muted"
        >
          <span>No panel registered for</span>
          <code class="not-italic">{props.tabId}</code>
        </div>
      }
    >
      {(e) => e.content()}
    </Show>
  );
}
