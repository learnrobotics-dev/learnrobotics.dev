import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { AutosaveIndicator } from "./AutosaveIndicator";

const meta = {
  title: "Components/AutosaveIndicator",
  component: AutosaveIndicator,
} satisfies Meta<typeof AutosaveIndicator>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Idle: Story = {
  args: { savedAt: null, dirtyAt: null },
};

export const Saving: Story = {
  args: { savedAt: Date.now() - 10_000, dirtyAt: Date.now() },
};

export const Saved: Story = {
  args: { savedAt: Date.now(), dirtyAt: Date.now() - 1_000 },
};
