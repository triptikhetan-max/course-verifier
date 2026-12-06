import { z } from "zod";
import { CONFIG } from "../../config.js";
import type { CheckId } from "../../model/checks.js";
import type { Rubric } from "../science/rubric.js";
import { findLesson } from "./lookup.js";
import { rejectClaim } from "./reject.js";
import { findSpan, narrow, normalise } from "./span.js";
import { makeFinding } from "./verdicts.js";
import { defineTool, ok, type ToolContext, type ToolDef } from "./types.js";

const HIGH: CheckId = "science-rubric";
const LOW: CheckId = "science-rubric-low-confidence";
const MAX_SCORE = 3;

export const ScoreInput = z.strictObject({
  key: z.string().describe("The rubric key you are scoring, exactly as listed in your instructions."),
  score: z.literal([0, 1, 2, 3]).describe("0 to 3 as defined by the key's question."),
  blockId: z.string().describe("Id of the content block in this lesson that best shows why you gave this score."),
  quote: z.string().describe("A verbatim span from that block supporting the score."),
});

export type ScoreInputType = z.infer<typeof ScoreInput>;

/**
 * The model scores; code decides. A score below the rubric's threshold becomes an advisory
 * finding, with low confidence when the key is counting-style. One score per key per run.
 */
export function makeScoreRubricTool(rubric: Rubric): ToolDef<ScoreInputType> {
  return {
    name: "scoreRubric",
    description: "Score one rubric key for the lesson you were given, citing the block and a verbatim quote that justify the score. Call it once per key.",
    schema: ScoreInput,
    handler: (input, ctx: ToolContext) => {
      const claim = `${input.key}: scored ${input.score}/${MAX_SCORE}`;
      const key = rubric.keys.find((k) => k.id === input.key);
      const checkId = key?.counting ? LOW : HIGH;
      const reject = (reason: string, advice?: string) => rejectClaim(ctx, checkId, claim, reason, advice);
      if (!key) return reject(`unknown rubric key ${input.key}`, "Use only the keys in your instructions.");
      if (!ctx.allowedCheckIds.includes(checkId)) return reject(`checkId ${checkId} is outside this agent's family`, "Do not resubmit it.");
      if (ctx.scope.kind !== "lesson") return reject("this tool only works for a lesson scope", "Do not resubmit it.");
      if (ctx.sink.scoredRubricKeys.includes(key.id)) return reject(`key ${key.id} already scored`, "Do not resubmit it.");
      const lesson = findLesson(ctx.course, ctx.scope.lessonId);
      if (!lesson) return reject(`unknown scope lesson ${ctx.scope.lessonId}`, "Do not resubmit it.");
      const block = lesson.content.find((b) => b.id === input.blockId);
      if (!block) return reject(`blockId ${input.blockId} is not in lesson ${lesson.id}`);
      if (normalise(input.quote).length < CONFIG.minQuoteChars) return reject(`quote too short; quote at least ${CONFIG.minQuoteChars} characters`);
      const span = findSpan(block.text, input.quote);
      if (!span) return reject(`quote not found verbatim in block ${input.blockId}`);
      ctx.sink.scoredRubricKeys.push(key.id);
      // The reply says nothing about the threshold: a model that learns it would score to it.
      if (input.score >= rubric.failBelow) return ok({ recorded: true });
      ctx.sink.findings.push(
        makeFinding(checkId, {
          lessonId: lesson.id,
          claim,
          evidence: [{ sourceRef: narrow(block.sourceRef, block.text, span), quote: block.text.slice(span.start, span.end) }],
        }),
      );
      return ok({ recorded: true });
    },
  };
}

export function makeScoreRubricAnyTool(rubric: Rubric) {
  return defineTool(makeScoreRubricTool(rubric));
}
