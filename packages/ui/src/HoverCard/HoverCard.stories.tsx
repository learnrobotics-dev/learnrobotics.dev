import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { HoverCard } from "./HoverCard";

const meta = {
  title: "Components/HoverCard",
  component: HoverCard,
} satisfies Meta<typeof HoverCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: () => (
    <div class="p-16">
      <HoverCard content={() => <>Hover popover content.</>}>
        {(ref) => (
          <button
            ref={ref}
            type="button"
            class="rounded border border-background-offset px-3 py-1.5 text-sm hover:bg-background-offset"
          >
            Hover me
          </button>
        )}
      </HoverCard>
    </div>
  ),
};

export const RichContent: Story = {
  render: () => (
    <div class="p-16">
      <HoverCard
        placement="right"
        content={() => (
          <>
            <span class="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-foreground-muted">
              Definition
            </span>
            <span class="block text-foreground-muted">
              A hover popover that portals to document.body so it never clips.
            </span>
          </>
        )}
      >
        {(ref) => (
          <span
            ref={ref}
            class="underline decoration-dotted underline-offset-4"
          >
            hover card
          </span>
        )}
      </HoverCard>
    </div>
  ),
};
