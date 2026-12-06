import { z } from "zod";
import { CONFIG } from "../../config.js";
import { allLessons } from "../../model/schema.js";
import { findLesson } from "./lookup.js";
import { rejectClaim } from "./reject.js";
import { findSpan, narrow, normalise } from "./span.js";
import { makeFinding } from "./verdicts.js";
import { defineTool, ok, type ToolDef } from "./types.js";

const CHECK_ID = "assumed-before-introduced" as const;

export const AssumeInput = z.strictObject({
  concept: z.string().describe("The concept this lesson assumes the learner already knows, in a few words."),
  blockId: z.string().describe("Id of the block in this lesson whose text assumes the concept."),
  quote: z.string().describe("A verbatim span from that block showing the assumption."),
  taughtInLessonId: z.string().optional().describe("Id of the lesson where you found the concept first taught. Omit if you found none."),
});

export type AssumeInputType = z.infer<typeof AssumeInput>;

/**
 * The model reports where a concept is assumed and where it found it taught; code decides whether
 * that order is a problem. Taught in this lesson or an earlier one is fine — a lesson may explain
 * a concept and lean on it in the same breath. Taught in a later lesson, or nowhere, is an
 * advisory finding.
 */
export const submitAssumedConceptTool: ToolDef<AssumeInputType> = {
  name: "submitAssumedConcept",
  description:
    "Report one concept this lesson assumes, quoting the block that assumes it, and the lesson where you found it first taught if any. The verifier decides whether the order is a problem.",
  schema: AssumeInput,
  handler: (input, ctx) => {
    if (ctx.scope.kind !== "lesson") return rejectClaim(ctx, CHECK_ID, input.concept, "this tool only works for a lesson scope");
    const lesson = findLesson(ctx.course, ctx.scope.lessonId);
    if (!lesson) return rejectClaim(ctx, CHECK_ID, input.concept, `unknown scope lesson ${ctx.scope.lessonId}`);
    const concept = normalise(input.concept);
    if (ctx.sink.submittedConcepts.includes(concept)) {
      return rejectClaim(ctx, CHECK_ID, input.concept, "concept already submitted", "Do not resubmit it.");
    }
    const block = lesson.content.find((b) => b.id === input.blockId);
    if (!block) return rejectClaim(ctx, CHECK_ID, input.concept, `blockId ${input.blockId} is not in lesson ${lesson.id}`);
    if (normalise(input.quote).length < CONFIG.minQuoteChars) {
      return rejectClaim(ctx, CHECK_ID, input.concept, `quote too short; quote at least ${CONFIG.minQuoteChars} characters`);
    }
    const span = findSpan(block.text, input.quote);
    if (!span) return rejectClaim(ctx, CHECK_ID, input.concept, `quote not found verbatim in block ${input.blockId}`);
    const order = allLessons(ctx.course).map((l) => l.id);
    const here = order.indexOf(lesson.id);
    let taughtAt = -1;
    if (input.taughtInLessonId !== undefined) {
      taughtAt = order.indexOf(input.taughtInLessonId);
      if (taughtAt < 0) return rejectClaim(ctx, CHECK_ID, input.concept, `unknown taughtInLessonId ${input.taughtInLessonId}`);
    }
    ctx.sink.submittedConcepts.push(concept);
    if (taughtAt >= 0 && taughtAt <= here) return ok({ recorded: true, problem: false });
    const claim =
      taughtAt < 0
        ? `"${input.concept}" is assumed in ${lesson.id} and taught nowhere in the course`
        : `"${input.concept}" is assumed in ${lesson.id} but taught later in ${input.taughtInLessonId}`;
    ctx.sink.findings.push(
      makeFinding(CHECK_ID, {
        lessonId: lesson.id,
        claim,
        evidence: [{ sourceRef: narrow(block.sourceRef, block.text, span), quote: block.text.slice(span.start, span.end) }],
      }),
    );
    return ok({ recorded: true, problem: true });
  },
};

export const submitAssumedConceptAnyTool = defineTool(submitAssumedConceptTool);
