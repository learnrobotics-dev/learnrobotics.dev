import { Switch, Match } from "solid-js";
import { AiFillCheckCircle } from "solid-icons/ai/AiFillCheckCircle";
import { AiOutlineCheckCircle } from "solid-icons/ai/AiOutlineCheckCircle";

export type LessonStatus = "todo" | "in-progress" | "done" | "placement-passed";

export function StatusIcon(props: { status: LessonStatus; class?: string }) {
  const base = () => `shrink-0 text-base ${props.class ?? ""}`;
  return (
    <Switch>
      <Match when={props.status === "done"}>
        <AiFillCheckCircle class={`${base()} text-diagnostic-success`} />
      </Match>
      <Match when={props.status === "placement-passed"}>
        <AiFillCheckCircle class={`${base()} text-accent-primary`} />
      </Match>
      <Match when={props.status === "in-progress"}>
        <AiFillCheckCircle class={`${base()} text-diagnostic-warning`} />
      </Match>
      <Match when={props.status === "todo"}>
        <AiOutlineCheckCircle class={`${base()} text-foreground-subtle`} />
      </Match>
    </Switch>
  );
}

export type StatusLabels = Record<LessonStatus, string>;

export const defaultStatusLabels: StatusLabels = {
  done: "Completed",
  "placement-passed": "Passed placement",
  "in-progress": "In progress",
  todo: "Not started",
};

export function statusLabel(
  status: LessonStatus,
  labels: StatusLabels = defaultStatusLabels,
): string {
  return labels[status];
}
