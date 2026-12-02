import type { Preview } from "storybook-solidjs-vite";
import {
  themeDecorator,
  themeGlobalTypes,
} from "@learnrobotics/themes/storybook";
import "~/styles.css";
import "./preview.css";

export const globalTypes = themeGlobalTypes;

const preview: Preview = {
  decorators: [themeDecorator],
  parameters: {
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
    a11y: {
      test: "todo",
    },
  },
};

export default preview;
