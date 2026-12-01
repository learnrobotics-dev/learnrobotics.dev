import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { FIRST, FirstCopyright } from "./FIRST";

const meta = {
  title: "Components/FIRST",
  component: FIRST,
} satisfies Meta<typeof FIRST>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Mark: Story = {
  render: () => (
    <p>
      Hosted by <FIRST />. Not affiliated with <FIRST />.
    </p>
  ),
};

export const Copyright: Story = {
  render: () => <FirstCopyright class="text-xs text-foreground-subtle" />,
};
