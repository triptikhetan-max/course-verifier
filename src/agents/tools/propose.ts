import { z } from "zod";
import { CONFIG } from "../../config.js";
import { findItem } from "./lookup.js";
import { rejectClaim } from "./reject.js";
import { findSpan, narrow, normalise } from "./span.js";
import { makeFinding } from "./verdicts.js";
import { defineTool, ok, type ToolDef } from "./types.js";

const CHECK_ID = "key-not-recoverable" as const;

export const ProposeInput = z.strictObject({
  itemId: z.string().describe("Id of the item you are answering."),
  optionId: z.string().describe("Id of the option you believe is correct."),
  blockId: z.string().describe("Id of the content block in this lesson that justifies your answer."),
  quote: z.string().describe("A verbatim span from that block that supports the answer."),
  supported: z
    .boolean()
    .describe("false if no block in this lesson lets a learner answer this item; you must still choose an option"),
});

export type ProposeInputType = z.infer<typeof ProposeInput>;

/**
 * The blind solver's answer. The handler is the only place the key is consulted: the model never
 * sees it, and the response never echoes it. A mismatch, or an answer the model says the lesson
 * does not support, is an advisory finding with the block quote the model gave as its
 * justification.
 */
export const proposeAnswerTool: ToolDef<ProposeInputType> = {
  name: "proposeAnswer",
  description:
    "Record your answer to one item, with the content block and verbatim quote that justify it, and whether the lesson supports it at all. Call it once per item. You will not be told whether you were right.",
  schema: ProposeInput,
  handler: (input, ctx) => {
    const claim = `${input.itemId} -> ${input.optionId}`;
    const scope = ctx.scope;
    if (scope.kind !== "items" || !scope.itemIds.includes(input.itemId)) {
      return rejectClaim(ctx, CHECK_ID, claim, `itemId ${input.itemId} is outside this agent's scope`);
    }
    if (ctx.sink.proposals[input.itemId] !== undefined) {
      return rejectClaim(ctx, CHECK_ID, claim, `item ${input.itemId} already has a proposal`, "Do not resubmit it.");
    }
    const hit = findItem(ctx.course, input.itemId);
    if (!hit) return rejectClaim(ctx, CHECK_ID, claim, `unknown itemId ${input.itemId}`);
    const option = hit.item.options.find((o) => o.id === input.optionId);
    if (!option) return rejectClaim(ctx, CHECK_ID, claim, `unknown optionId ${input.optionId} for item ${input.itemId}`);
    const block = hit.lesson.content.find((b) => b.id === input.blockId);
    if (!block) return rejectClaim(ctx, CHECK_ID, claim, `blockId ${input.blockId} is not in lesson ${hit.lesson.id}`);
    if (normalise(input.quote).length < CONFIG.minQuoteChars) {
      return rejectClaim(ctx, CHECK_ID, claim, `quote too short; quote at least ${CONFIG.minQuoteChars} characters`);
    }
    const span = findSpan(block.text, input.quote);
    if (!span) return rejectClaim(ctx, CHECK_ID, claim, `quote not found verbatim in block ${input.blockId}`);
    ctx.sink.proposals[input.itemId] = input.optionId;
    // A key that names no option is the deterministic item-key-unresolved check's business; the
    // blind solver has nothing to disagree with, so it stays quiet.
    if (!hit.item.options.some((o) => o.id === hit.item.keyId)) return ok({ recorded: true });
    const chose = `chose ${option.id} "${option.text}" citing block ${block.id}`;
    if (!input.supported || option.id !== hit.item.keyId) {
      ctx.sink.findings.push(
        makeFinding(CHECK_ID, {
          lessonId: hit.lesson.id,
          itemId: hit.item.id,
          claim: input.supported ? `blind solver ${chose}` : `blind solver found no support in the lesson; ${chose}`,
          evidence: [{ sourceRef: narrow(block.sourceRef, block.text, span), quote: block.text.slice(span.start, span.end) }],
        }),
      );
    }
    return ok({ recorded: true });
  },
};

export const proposeAnswerAnyTool = defineTool(proposeAnswerTool);
