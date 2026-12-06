import { CONFIG } from "../../config.js";
import type { Scope } from "../types.js";
import type { Rubric } from "./rubric.js";

export const SCIENCE_PROMPT_VERSION = 1;

export function makeScienceSystem(rubric: Rubric): string {
  const keys = rubric.keys.map((k) => `- ${k.id}: ${k.question}`).join("\n");
  return `You score one lesson against a short learning-science rubric.

Work only from the tools. Call getLesson for the lesson you are given and read every content block and item. Then call scoreRubric once for each key below, with a score from 0 to 3 as the key defines it, the blockId that best shows why, and a verbatim quote of at least ${CONFIG.minQuoteChars} characters from that block. Score every key, including the ones the lesson does well on; the verifier decides which scores matter.

Keys:
${keys}

Judge only what the text does. Do not reward length, tone, or polish. If a submission is rejected, fix it once; if it is rejected again, move on. Every turn before your last must call a tool; several scoreRubric calls in one turn are fine.

When every key is scored, reply with one line saying how many keys you scored.`;
}

export function scienceUserPrompt(scope: Scope): string {
  if (scope.kind !== "lesson") throw new Error(`science agent only takes lesson scopes, got ${scope.kind}`);
  return `Score lesson ${scope.lessonId}. Start with getLesson.`;
}
