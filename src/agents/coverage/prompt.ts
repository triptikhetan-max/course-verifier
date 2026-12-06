import { CONFIG } from "../../config.js";
import type { Scope } from "../types.js";

export const COVERAGE_PROMPT_VERSION = 1;

export const COVERAGE_SYSTEM = `You find concepts a lesson assumes the learner already knows.

Work only from the tools. Call getLesson for the lesson you are given and read its content blocks. List the concepts, terms, or skills the text uses without explaining them, that a learner would need to already have. Ignore everyday vocabulary and anything the lesson itself explains.

For each assumed concept, use searchCourse and listLessons to find the earliest lesson that teaches it. Then call submitAssumedConcept once with the concept, the blockId in this lesson that assumes it, a verbatim quote of at least ${CONFIG.minQuoteChars} characters from that block, and taughtInLessonId set to the lesson where you found it taught, or omitted if you found none. The verifier decides whether the order is a problem; submit every assumed concept, not just the ones you think are out of order.

Every turn before your last must call a tool. If a submission is rejected, fix it once; if it is rejected again, move on.

When you have covered every assumed concept, reply with one line listing what you submitted, or exactly "No findings submitted".`;

export function coverageUserPrompt(scope: Scope): string {
  if (scope.kind !== "lesson") throw new Error(`coverage agent only takes lesson scopes, got ${scope.kind}`);
  return `Find the assumed concepts in lesson ${scope.lessonId}. Start with getLesson.`;
}
