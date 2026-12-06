import { readFileSync } from "node:fs";
import { CONFIG } from "../../config.js";
import { allLessons } from "../../model/schema.js";
import { readToolsWithoutGetItem } from "../tools/read.js";
import { makeScoreRubricAnyTool } from "../tools/score.js";
import type { AgentDef } from "../types.js";
import { RubricSchema, rubricHash, rubricPathFromRepo, type Rubric } from "./rubric.js";
import { SCIENCE_PROMPT_VERSION, makeScienceSystem, scienceUserPrompt } from "./prompt.js";

export function makeScienceAgent(rubric: Rubric): AgentDef {
  return {
    id: "science",
    // The rubric is part of the prompt, so any rubric edit must invalidate cached runs too,
    // whether or not whoever made it remembered to bump the rubric's own version.
    promptVersion: SCIENCE_PROMPT_VERSION * CONFIG.promptVersionStride + rubricHash(rubric),
    checkIds: ["science-rubric", "science-rubric-low-confidence"],
    submitCheckIds: [],
    blind: false,
    maxTurns: CONFIG.scienceMaxTurns,
    system: makeScienceSystem(rubric),
    tools: [...readToolsWithoutGetItem, makeScoreRubricAnyTool(rubric)],
    // A lesson with no content block has nothing to quote, so every score would be rejected.
    buildScopes: (course) => allLessons(course).filter((l) => l.content.length > 0).map((l) => ({ kind: "lesson", lessonId: l.id })),
    userPrompt: scienceUserPrompt,
  };
}

/** The default agent reads the repo rubric once at module load; the family list needs a value, not a promise. */
function loadDefaultRubric(): Rubric {
  const file = rubricPathFromRepo(CONFIG.rubricPath);
  const parsed = RubricSchema.safeParse(JSON.parse(readFileSync(file, "utf8")));
  if (!parsed.success) throw new Error(`${file}: invalid rubric: ${parsed.error.message}`);
  return parsed.data;
}

export const scienceAgent: AgentDef = makeScienceAgent(loadDefaultRubric());
