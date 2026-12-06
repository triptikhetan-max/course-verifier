import { describe, expect, it } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { importFolder } from "../../src/importers/folder/index.js";
import { type ToolContext } from "../../src/agents/tools/types.js";
import { submitFindingAnyTool, submitFindingTool } from "../../src/agents/tools/submit.js";
import { makeCtx } from "../helpers/ctx.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtures = path.join(here, "..", "fixtures");

async function ctxFor(name: string, overrides: Parameters<typeof makeCtx>[1] = {}): Promise<ToolContext> {
  const { course } = await importFolder(path.join(fixtures, name));
  return makeCtx(course, overrides);
}

describe("submitFinding", () => {
  it("stores a finding when the quote is verbatim", async () => {
    const ctx = await ctxFor("clean-course");
    const r = submitFindingTool.handler(
      {
        checkId: "taught-not-assessed",
        lessonId: "L1",
        claim: "O1 has no item",
        evidence: [{ objectiveId: "O1", quote: "Identify the subject of a sentence" }],
      },
      ctx,
    );
    expect(r.ok).toBe(true);
    expect(ctx.sink.findings).toHaveLength(1);
    expect(ctx.sink.findings[0]?.severity).toBe("advisory");
    expect(ctx.sink.findings[0]?.evidence[0]?.sourceRef.file).toBe("lessons/L1.md");
  });

  it("rejects a quote that is not in the referenced text, then drops the repeat", async () => {
    const ctx = await ctxFor("clean-course");
    const input = {
      checkId: "stated-not-taught" as const,
      lessonId: "L1",
      claim: "O1 not taught",
      evidence: [{ blockId: "L1.b1", quote: "this sentence is invented" }],
    };
    const first = submitFindingTool.handler(input, ctx);
    expect(first.ok).toBe(false);
    expect(first.ok ? "" : first.error).toContain("not found verbatim");
    const second = submitFindingTool.handler(input, ctx);
    expect(second.ok).toBe(false);
    expect(ctx.sink.findings).toHaveLength(0);
    expect(ctx.sink.rejections).toHaveLength(2);
    expect(ctx.sink.rejections[1]?.dropped).toBe(true);
  });

  it("rejects an unknown check id at the schema boundary", async () => {
    const ctx = await ctxFor("clean-course");
    const r = submitFindingAnyTool.run({ checkId: "made-up", claim: "x", evidence: [{ objectiveId: "O1", quote: "Identify" }] }, ctx);
    expect(r.ok).toBe(false);
  });

  it("rejects an empty claim", async () => {
    const ctx = await ctxFor("clean-course");
    const evidence = [{ objectiveId: "O1", quote: "Identify the subject of a sentence" }];
    const r = submitFindingTool.handler({ checkId: "stated-not-taught", claim: "  ", evidence }, ctx);
    expect(r.ok).toBe(false);
    expect(ctx.sink.rejections[0]?.reason).toContain("non-empty claim");
  });

  it("rejects a finding with no evidence", async () => {
    const ctx = await ctxFor("clean-course");
    const r = submitFindingTool.handler({ checkId: "stated-not-taught", claim: "x", evidence: [] }, ctx);
    expect(r.ok).toBe(false);
  });
  it("rejects evidence that names two references at once", async () => {
    const ctx = await ctxFor("clean-course");
    const evidence = [{ blockId: "L1.b1", itemId: "L1.i1", quote: "the noun or pronoun that performs the action" }];
    const r = submitFindingAnyTool.run({ checkId: "stated-not-taught", claim: "two refs", evidence }, ctx);
    expect(r.ok).toBe(false);
  });

  it("rejects a lessonId that does not exist", async () => {
    const ctx = await ctxFor("clean-course");
    const evidence = [{ objectiveId: "O1", quote: "Identify the subject of a sentence" }];
    const r = submitFindingTool.handler({ checkId: "stated-not-taught", lessonId: "ZZ", claim: "bad lesson", evidence }, ctx);
    expect(r.ok).toBe(false);
    expect(ctx.sink.rejections[0]?.reason).toContain("unknown lessonId ZZ");
  });

  it("rejects an itemId that belongs to a different lesson", async () => {
    const ctx = await ctxFor("clean-course");
    const evidence = [{ objectiveId: "O1", quote: "Identify the subject of a sentence" }];
    const r = submitFindingTool.handler({ checkId: "assessed-not-taught", lessonId: "L1", itemId: "L2.i1", claim: "wrong lesson", evidence }, ctx);
    expect(r.ok).toBe(false);
    expect(ctx.sink.rejections[0]?.reason).toContain("does not belong to lesson L1");
  });

  it("rejects a quote that is too short to identify anything", async () => {
    const ctx = await ctxFor("clean-course");
    const r = submitFindingTool.handler({ checkId: "stated-not-taught", claim: "tiny quote", evidence: [{ objectiveId: "O1", quote: "Ide" }] }, ctx);
    expect(r.ok).toBe(false);
    expect(ctx.sink.rejections[0]?.reason).toContain("quote too short");
  });

  it("accepts a quote that differs only in case and whitespace", async () => {
    const ctx = await ctxFor("clean-course");
    const evidence = [{ objectiveId: "O1", quote: "  identify   THE subject\n of a sentence " }];
    const r = submitFindingTool.handler({ checkId: "taught-not-assessed", lessonId: "L1", claim: "O1 has no item", evidence }, ctx);
    expect(r.ok).toBe(true);
    expect(ctx.sink.findings).toHaveLength(1);
  });

  it("accepts a curly-quoted quote against straight-quoted source text", async () => {
    const ctx = await ctxFor("clean-course");
    const evidence = [{ blockId: "L1.b1", quote: "In \u201CThe dog barks\u201D, the subject is \u201Cdog\u201D." }];
    const r = submitFindingTool.handler({ checkId: "stated-not-taught", lessonId: "L1", claim: "curly quotes", evidence }, ctx);
    expect(r.ok).toBe(true);
    expect(ctx.sink.findings).toHaveLength(1);
  });

  it("stores the source's own casing and narrows the sourceRef to the quoted span", async () => {
    const ctx = await ctxFor("clean-course");
    const block = ctx.course.units[0]!.lessons[0]!.content[0]!;
    const evidence = [{ blockId: "L1.b1", quote: "THE NOUN OR PRONOUN" }];
    const r = submitFindingTool.handler({ checkId: "stated-not-taught", lessonId: "L1", claim: "casing", evidence }, ctx);
    expect(r.ok).toBe(true);
    const stored = ctx.sink.findings[0]!.evidence[0]!;
    expect(stored.quote).toBe("the noun or pronoun");
    expect(stored.sourceRef.start).toBeGreaterThan(block.sourceRef.start);
    expect(stored.sourceRef.end).toBeLessThan(block.sourceRef.end);
  });

  it("rejects a checkId outside the agent's family", async () => {
    const ctx = await ctxFor("clean-course", { allowedCheckIds: ["stated-not-taught"] });
    const evidence = [{ objectiveId: "O1", quote: "Identify the subject of a sentence" }];
    const r = submitFindingTool.handler({ checkId: "taught-not-assessed", lessonId: "L1", claim: "wrong family", evidence }, ctx);
    expect(r.ok).toBe(false);
    expect(ctx.sink.rejections[0]?.reason).toContain("outside this agent's family");
  });

  it("defaults a missing lessonId to the lesson in scope", async () => {
    const ctx = await ctxFor("clean-course", { scope: { kind: "lesson", lessonId: "L1" } });
    const evidence = [{ objectiveId: "O1", quote: "Identify the subject of a sentence" }];
    const r = submitFindingTool.handler({ checkId: "taught-not-assessed", claim: "no lessonId given", evidence }, ctx);
    expect(r.ok).toBe(true);
    expect(ctx.sink.findings[0]?.lessonId).toBe("L1");
  });

  it("rejects a lessonId outside the lesson in scope", async () => {
    const ctx = await ctxFor("clean-course", { scope: { kind: "lesson", lessonId: "L1" } });
    const evidence = [{ objectiveId: "O2", quote: "Choose the verb that agrees with the subject" }];
    const r = submitFindingTool.handler({ checkId: "taught-not-assessed", lessonId: "L2", claim: "other lesson", evidence }, ctx);
    expect(r.ok).toBe(false);
    expect(ctx.sink.rejections[0]?.reason).toContain("outside this agent's scope (lesson L1)");
  });

  it("rejects an item outside an items scope, and one that is missing", async () => {
    const scope = { kind: "items" as const, lessonId: "L1", itemIds: ["L1.i1"] };
    const ctx = await ctxFor("clean-course", { scope });
    const evidence = [{ objectiveId: "O2", quote: "Choose the verb that agrees with the subject" }];
    const other = submitFindingTool.handler({ checkId: "assessed-not-taught", itemId: "L2.i1", claim: "other item", evidence }, ctx);
    expect(other.ok).toBe(false);
    const missing = submitFindingTool.handler({ checkId: "assessed-not-taught", claim: "no item", evidence }, ctx);
    expect(missing.ok).toBe(false);
    expect(ctx.sink.rejections.map((r) => r.reason)).toEqual([
      "itemId L2.i1 is outside this agent's scope (items L1.i1)",
      "itemId (none) is outside this agent's scope (items L1.i1)",
    ]);
  });

  it("checks an item quote against the stem only, not the options", async () => {
    const ctx = await ctxFor("clean-course");
    const evidence = [{ itemId: "L2.i1", quote: "The list of names ___ on the desk." }];
    const stem = submitFindingTool.handler({ checkId: "assessed-not-taught", itemId: "L2.i1", claim: "stem quote", evidence }, ctx);
    expect(stem.ok).toBe(true);
    const optionEvidence = [{ itemId: "L2.i1", quote: "sits sat are" }];
    const option = submitFindingTool.handler(
      { checkId: "assessed-not-taught", itemId: "L2.i1", claim: "option quote", evidence: optionEvidence },
      ctx,
    );
    expect(option.ok).toBe(false);
    expect(ctx.sink.rejections[0]?.reason).toContain("not found verbatim");
  });

  it("accepts a corrected resubmission of a claim whose first quote was rejected", async () => {
    const ctx = await ctxFor("clean-course");
    const base = { checkId: "stated-not-taught" as const, lessonId: "L1", claim: "O1 not taught" };
    const first = submitFindingTool.handler({ ...base, evidence: [{ blockId: "L1.b1", quote: "this sentence is invented" }] }, ctx);
    expect(first.ok).toBe(false);
    const second = submitFindingTool.handler({ ...base, evidence: [{ blockId: "L1.b1", quote: "the noun or pronoun that performs the action" }] }, ctx);
    expect(second.ok).toBe(true);
    expect(ctx.sink.findings).toHaveLength(1);
    expect(ctx.sink.rejections).toHaveLength(1);
  });
});
