import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { Citation, CitationList, CitationsProvider } from "./Citation";

const meta = {
  title: "Components/Citation",
  component: Citation,
} satisfies Meta<typeof Citation>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Inline: Story = {
  render: () => (
    <CitationsProvider>
      <p>
        FRC was founded in 1992
        <Citation
          href="https://www.firstinspires.org/about/history"
          title="FIRST history"
          description="Timeline of FIRST Robotics Competition from its founding."
        />{" "}
        and has grown to include thousands of teams worldwide
        <Citation
          href="https://www.firstinspires.org/robotics/frc"
          title="FIRST Robotics Competition"
        />
        .
      </p>
      <CitationList />
    </CitationsProvider>
  ),
};

export const DedupedCitations: Story = {
  render: () => (
    <CitationsProvider>
      <p>
        Same source cited twice
        <Citation
          href="https://example.com/paper"
          title="A Paper"
          description="Referenced twice; the numbering should match."
        />{" "}
        later again
        <Citation
          href="https://example.com/paper"
          title="A Paper"
          description="Referenced twice; the numbering should match."
        />
        .
      </p>
      <CitationList />
    </CitationsProvider>
  ),
};
