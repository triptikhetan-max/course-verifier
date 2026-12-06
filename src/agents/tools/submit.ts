import { z } from "zod";
import { CONFIG } from "../../config.js";
import type { Evidence } from "../../model/finding.js";
import { allLessons, type SourceRef } from "../../model/schema.js";
import { CHECK_IDS } from "../../model/checks.js";
import { findItem, findLesson } from "./lookup.js";
import { rejectClaim } from "./reject.js";
import { findSpan, narrow, normalise } from "./span.js";
import { makeFinding } from "./verdicts.js";
import { defineTool, ok, type ToolContext, type ToolDef } from "./types.js";

const EvidenceRef = z
  .strictObject({
    blockId: z.string().optional().describe("Id of the content block the quote comes from, as returned by getLesson."),
    itemId: z.string().optional().describe("Id of the assessment item the quote comes from; quote the item stem."),
    objectiveId: z.string().optional().describe("Id of the objective the quote comes from."),
    quote: z.string().describe("A verbatim span copied from the referenced block, item stem, or objective text."),
  })
  .refine((r) => [r.blockId, r.itemId, r.objectiveId].filter(Boolean).length === 1, {
    message: "name exactly one of blockId, itemId, objectiveId",
  });

export const SubmitInput = z.strictObject({
  checkId: z.enum(CHECK_IDS).describe("Which check this finding belongs to; must be one your instructions assign you."),
  lessonId: z.string().optional().describe("Id of the lesson the finding is about."),
  itemId: z.string().optional().describe("Id of the assessment item the finding is about, when it is about one item."),
  claim: z.string().describe("One sentence saying what is wrong, in your own words."),
  evidence: z.array(EvidenceRef).describe("One entry per supporting quote; at least one is required."),
});

export type SubmitInputType = z.infer<typeof SubmitInput>;

/** Resolve an evidence reference to the text it points at and its sourceRef. */
function resolve(ctx: ToolContext, ref: z.infer<typeof EvidenceRef>): { text: string; sourceRef: SourceRef } | undefined {
  for (const lesson of allLessons(ctx.course)) {
    if (ref.blockId) {
      const b = lesson.content.find((x) => x.id === ref.blockId);
      if (b) return { text: b.text, sourceRef: b.sourceRef };
    }
    if (ref.itemId) {
      const it = lesson.items.find((x) => x.id === ref.itemId);
      if (it) return { text: it.stem, sourceRef: it.sourceRef };
    }
    if (ref.objectiveId) {
      const o = lesson.objectives.find((x) => x.id === ref.objectiveId);
      if (o) return { text: o.text, sourceRef: o.sourceRef };
    }
  }
  if (ref.objectiveId) {
    const o = ctx.course.objectives.find((x) => x.id === ref.objectiveId);
    if (o) return { text: o.text, sourceRef: o.sourceRef };
  }
  return undefined;
}

/** An agent scoped to one lesson, or to items inside one, means that lesson when it omits the id. */
function withScopeDefaults(ctx: ToolContext, input: SubmitInputType): SubmitInputType {
  const scope = ctx.scope;
  if (input.lessonId !== undefined || scope.kind === "course") return input;
  return { ...input, lessonId: scope.lessonId };
}

/** An agent may only speak about its own check family and its own slice of the course. */
function checkScope(ctx: ToolContext, input: SubmitInputType): string | undefined {
  if (!ctx.allowedCheckIds.includes(input.checkId)) return `checkId ${input.checkId} is outside this agent's family`;
  const scope = ctx.scope;
  if (scope.kind === "lesson" && input.lessonId !== scope.lessonId) {
    return `lessonId ${input.lessonId ?? "(none)"} is outside this agent's scope (lesson ${scope.lessonId})`;
  }
  if (scope.kind === "items") {
    if (input.lessonId !== undefined && input.lessonId !== scope.lessonId) {
      return `lessonId ${input.lessonId} is outside this agent's scope (lesson ${scope.lessonId})`;
    }
    if (input.itemId === undefined || !scope.itemIds.includes(input.itemId)) {
      return `itemId ${input.itemId ?? "(none)"} is outside this agent's scope (items ${scope.itemIds.join(",")})`;
    }
  }
  return undefined;
}

/** The finding's own lessonId / itemId must name real course objects, and agree with each other. */
function checkTarget(ctx: ToolContext, input: SubmitInputType): string | undefined {
  if (input.lessonId !== undefined && !findLesson(ctx.course, input.lessonId)) return `unknown lessonId ${input.lessonId}`;
  if (input.itemId === undefined) return undefined;
  const hit = findItem(ctx.course, input.itemId);
  if (!hit) return `unknown itemId ${input.itemId}`;
  if (input.lessonId !== undefined && hit.lesson.id !== input.lessonId) {
    return `item ${input.itemId} does not belong to lesson ${input.lessonId}`;
  }
  return undefined;
}

export const submitFindingTool: ToolDef<SubmitInputType> = {
  name: "submitFinding",
  description:
    "Propose a finding. Every evidence entry must name exactly one of blockId, itemId, objectiveId and carry a verbatim quote from that text. Severity is assigned by the verifier, not by you.",
  schema: SubmitInput,
  handler: (raw, ctx) => {
    const input = withScopeDefaults(ctx, raw);
    if (input.claim.trim() === "") return rejectClaim(ctx, input.checkId, input.claim, "a finding needs a non-empty claim");
    if (input.evidence.length === 0) return rejectClaim(ctx, input.checkId, input.claim, "a finding needs at least one evidence entry");
    const scopeError = checkScope(ctx, input);
    if (scopeError) return rejectClaim(ctx, input.checkId, input.claim, scopeError);
    const targetError = checkTarget(ctx, input);
    if (targetError) return rejectClaim(ctx, input.checkId, input.claim, targetError);
    const evidence: Evidence[] = [];
    for (const ref of input.evidence) {
      if (normalise(ref.quote).length < CONFIG.minQuoteChars) {
        return rejectClaim(ctx, input.checkId, input.claim, `quote too short; quote at least ${CONFIG.minQuoteChars} characters`);
      }
      const target = resolve(ctx, ref);
      if (!target) return rejectClaim(ctx, input.checkId, input.claim, `evidence reference ${JSON.stringify({ ...ref, quote: undefined })} does not exist`);
      const span = findSpan(target.text, ref.quote);
      if (!span) return rejectClaim(ctx, input.checkId, input.claim, `quote not found verbatim in the referenced text: "${ref.quote}"`);
      // Store the source's own text, not the model's retyping of it.
      evidence.push({ sourceRef: narrow(target.sourceRef, target.text, span), quote: target.text.slice(span.start, span.end) });
    }
    const finding = makeFinding(input.checkId, {
      ...(input.lessonId !== undefined ? { lessonId: input.lessonId } : {}),
      ...(input.itemId !== undefined ? { itemId: input.itemId } : {}),
      claim: input.claim,
      evidence,
    });
    ctx.sink.findings.push(finding);
    return ok({ accepted: true, severity: finding.severity });
  },
};

export const submitFindingAnyTool = defineTool(submitFindingTool);
