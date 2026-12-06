import { CONFIG } from "../../config.js";
import { allLessons } from "../../model/schema.js";
import { readTools } from "../tools/read.js";
import { submitAssumedConceptAnyTool } from "../tools/assume.js";
import type { AgentDef } from "../types.js";
import { COVERAGE_PROMPT_VERSION, COVERAGE_SYSTEM, coverageUserPrompt } from "./prompt.js";

export const coverageAgent: AgentDef = {
  id: "coverage",
  promptVersion: COVERAGE_PROMPT_VERSION,
  checkIds: ["assumed-before-introduced"],
  // Defensive only: this agent has no submitFinding tool, so nothing consults this list.
  submitCheckIds: [],
  blind: false,
  maxTurns: CONFIG.coverageMaxTurns,
  system: COVERAGE_SYSTEM,
  tools: [...readTools, submitAssumedConceptAnyTool],
  buildScopes: (course) =>
    allLessons(course)
      .filter((l) => l.prerequisites.length === 0)
      .map((l) => ({ kind: "lesson", lessonId: l.id })),
  userPrompt: coverageUserPrompt,
};
