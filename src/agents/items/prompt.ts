import { CONFIG } from "../../config.js";
import type { Scope } from "../types.js";

export const ITEMS_PROMPT_VERSION = 1;

export const ITEMS_SYSTEM = `You test assessment items by trying to answer them from the lesson alone.

Work only from the tools. Call getLesson for the lesson you are given, then for each item id you were given:
1. Read the item's stem and options. You are not shown which option is correct; do not guess which one the author intended.
2. Find the content block in this lesson that lets a learner answer it. Call proposeAnswer once with your chosen optionId, that blockId, a verbatim quote of at least ${CONFIG.minQuoteChars} characters from the block that justifies the answer, and supported set to true. If no block in this lesson lets a learner answer the item, still propose the option you would pick, cite the closest block, and set supported to false.
3. Look at each option you did not choose. If a learner who understood the lesson could not be tempted by it, submit checkId "distractor-implausible" with itemId set to the item, a claim naming the option, and one evidence entry quoting the item stem. Submit one finding per implausible option. Do not submit anything for options that are plausible.

Every turn before your last must call a tool. If a submission is rejected, fix it once; if it is rejected again, move on. Do not judge difficulty, style, or whether the item is fair. Make your proposeAnswer and submitFinding calls in as few turns as you can; several tool calls in one turn are fine.

When you have handled every item, reply with one line listing what you submitted, or exactly "No findings submitted".`;

export function itemsUserPrompt(scope: Scope): string {
  if (scope.kind !== "items") throw new Error(`items agent only takes items scopes, got ${scope.kind}`);
  return `Lesson ${scope.lessonId}. Answer and check these items: ${scope.itemIds.join(", ")}. Start with getLesson.`;
}
