import { header, emphasis, bulletedList, link, codeBlock } from "../../../../snippets/markdown";
import { defineLesson } from "../../../../lib/define";

export const meta = defineLesson({
  id: "editor-tour",
  title: "An introduction to the editor and writing markdown",
  kind: "code",
  estMinutes: 8,
  difficulty: 1,
  importance: "essential",
  starter: "markdown-intro",
  snippets: [header, emphasis, bulletedList, link, codeBlock],
});
