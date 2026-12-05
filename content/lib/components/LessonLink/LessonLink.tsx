import { LessonLink as HeadlessLessonLink } from "@learnrobotics/ui";
import {
  useLessonLinkResolver,
  type LessonId,
} from "../../lesson-link";

/**
 * Cross-reference another lesson from within authored content. The `to`
 * prop is a `"unitSlug/chapterSlug/lessonSlug"` identifier typed against
 * the content tree's codegen'd `LessonId` union — unknown lessons fail
 * typecheck. At render, pulls title + href from the LessonLinkContext
 * mounted by the lesson route.
 */
export function LessonLink(props: { to: LessonId }) {
  const resolver = useLessonLinkResolver();

  if (!resolver) {
    throw new Error(
      `<LessonLink to="${props.to}"> rendered without a LessonLinkContext provider. ` +
        `Wrap the route in <LessonLinkContext.Provider value={...}>.`,
    );
  }

  const link = resolver.resolve(props.to);
  if (!link) {
    throw new Error(
      `<LessonLink to="${props.to}"> did not resolve to a lesson in the content index. ` +
        `The content tree may have been renamed; rerun codegen.`,
    );
  }

  return (
    <HeadlessLessonLink
      href={link.href}
      unitTitle={link.unitTitle}
      chapterTitle={link.chapterTitle}
      lessonTitle={link.lessonTitle}
    />
  );
}
