import { CONFIG } from "../../config.js";
import { allLessons } from "../../model/schema.js";
import { readToolsWithoutGetItem } from "../tools/read.js";
import { proposeAnswerAnyTool } from "../tools/propose.js";
import { submitFindingAnyTool } from "../tools/submit.js";
import type { AgentDef, Scope } from "../types.js";
import { aggregateDistractors } from "./aggregate.js";
import { ITEMS_PROMPT_VERSION, ITEMS_SYSTEM, itemsUserPrompt } from "./prompt.js";

function batches<T>(xs: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += size) out.push(xs.slice(i, i + size));
  return out;
}

export const itemsAgent: AgentDef = {
  id: "items",
  promptVersion: ITEMS_PROMPT_VERSION,
  checkIds: ["key-not-recoverable", "distractor-implausible", "item-weak-distractors"],
  submitCheckIds: ["distractor-implausible"],
  blind: true,
  maxTurns: CONFIG.itemsMaxTurns,
  system: ITEMS_SYSTEM,
  tools: [...readToolsWithoutGetItem, proposeAnswerAnyTool, submitFindingAnyTool],
  buildScopes: (course) =>
    allLessons(course).flatMap((l): Scope[] =>
      batches(l.items.map((i) => i.id), CONFIG.itemsBatchSize).map((itemIds) => ({ kind: "items", lessonId: l.id, itemIds })),
    ),
  userPrompt: itemsUserPrompt,
  postProcess: aggregateDistractors,
};
