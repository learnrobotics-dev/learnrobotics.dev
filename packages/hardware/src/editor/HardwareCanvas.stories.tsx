import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { HardwareCanvas } from "./HardwareCanvas.jsx";
import { DEVICES } from "../registry.js";
import { basicDrivetrain } from "../fixtures.js";

const meta = {
  title: "Hardware/HardwareCanvas",
  component: HardwareCanvas,
  parameters: { layout: "fullscreen" },
  render: (args) => (
    <div style={{ width: "100vw", height: "100vh" }}>
      <HardwareCanvas {...args} />
    </div>
  ),
} satisfies Meta<typeof HardwareCanvas>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Blank: Story = {
  args: {
    registry: DEVICES,
  },
};

export const SeededDrivetrain: Story = {
  args: {
    registry: DEVICES,
    initial: basicDrivetrain(),
  },
};
