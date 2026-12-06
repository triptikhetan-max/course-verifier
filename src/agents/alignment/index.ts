import { CONFIG } from "../../config.js";
import { allLessons } from "../../model/schema.js";
import { readTools } from "../tools/read.js";
import { submitFindingAnyTool } from "../tools/submit.js";
import type { AgentDef } from "../types.js";
import { ALIGNMENT_PROMPT_VERSION, ALIGNMENT_SYSTEM, alignmentUserPrompt } from "./prompt.js";

export const alignmentAgent: AgentDef = {
  id: "alignment",
  promptVersion: ALIGNMENT_PROMPT_VERSION,
  checkIds: ["stated-not-taught", "taught-not-assessed", "assessed-not-taught"],
  blind: false,
  maxTurns: CONFIG.alignmentMaxTurns,
  system: ALIGNMENT_SYSTEM,
  tools: [...readTools, submitFindingAnyTool],
  buildScopes: (course) => allLessons(course).map((l) => ({ kind: "lesson", lessonId: l.id })),
  userPrompt: alignmentUserPrompt,
};
