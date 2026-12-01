import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { AiOutlineReload } from "solid-icons/ai/AiOutlineReload";
import { AiOutlineExport } from "solid-icons/ai/AiOutlineExport";
import { AiOutlineDelete } from "solid-icons/ai/AiOutlineDelete";
import { ActionsMenu } from "./ActionsMenu";

const meta = {
  title: "Components/ActionsMenu",
  component: ActionsMenu,
} satisfies Meta<typeof ActionsMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    label: "More actions",
    items: [
      { id: "reset", label: "Reset to starter", run: () => {} },
      { id: "export", label: "Export", run: () => {} },
    ],
  },
};

export const WithIcons: Story = {
  args: {
    label: "Editor actions",
    items: [
      {
        id: "reset",
        label: "Reset to starter",
        icon: <AiOutlineReload />,
        run: () => {},
      },
      {
        id: "export",
        label: "Export",
        icon: <AiOutlineExport />,
        run: () => {},
      },
      {
        id: "delete",
        label: "Delete project",
        icon: <AiOutlineDelete />,
        run: () => {},
      },
    ],
  },
};

export const WithDisabledItem: Story = {
  args: {
    label: "More",
    items: [
      { id: "a", label: "Available action", run: () => {} },
      { id: "b", label: "Not yet implemented", disabled: true, run: () => {} },
    ],
  },
};
