import { describe, expect, it } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CONFIG } from "../../src/config.js";
import { importFolder } from "../../src/importers/folder/index.js";
import { itemsAgent } from "../../src/agents/items/index.js";
import { aggregateDistractors } from "../../src/agents/items/aggregate.js";
import { runAgentLoop } from "../../src/agents/runtime/loop.js";
import { makeFinding } from "../../src/agents/tools/verdicts.js";
import { makeCtx } from "../helpers/ctx.js";
import { fakeClient } from "../helpers/fakeClient.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtures = path.join(here, "..", "fixtures");
const ref = { file: "lessons/B1.md", start: 0, end: 5 };

describe("items agent", () => {
  it("batches each lesson's items into items scopes", async () => {
    const { course } = await importFolder(path.join(fixtures, "bad-items"));
    const scopes = itemsAgent.buildScopes(course);
    expect(scopes.every((s) => s.kind === "items")).toBe(true);
    const ids = scopes.flatMap((s) => (s.kind === "items" ? s.itemIds : []));
    expect(ids).toEqual(["B1.i1", "B1.i2", "B1.i3", "B1.i4"]);
    for (const s of scopes) if (s.kind === "items") expect(s.itemIds.length).toBeLessThanOrEqual(CONFIG.itemsBatchSize);
  });

  it("is blind, owns the items check ids, and never names the key in its prompt", () => {
    expect(itemsAgent.blind).toBe(true);
    expect(itemsAgent.checkIds).toEqual(["key-not-recoverable", "distractor-implausible", "item-weak-distractors"]);
    // key-not-recoverable belongs to proposeAnswer, so the generic tool must not accept it.
    expect(itemsAgent.submitCheckIds).toEqual(["distractor-implausible"]);
    expect(itemsAgent.tools.map((t) => t.name)).toEqual(["listLessons", "getLesson", "searchCourse", "proposeAnswer", "submitFinding"]);
    const text = itemsAgent.system + itemsAgent.userPrompt({ kind: "items", lessonId: "L1", itemIds: ["L1.i1"] });
    expect(text.toLowerCase()).not.toContain("keyid");
    expect(text.toLowerCase()).not.toContain("correct answer is");
  });

  it("collapses two implausible distractors on one item into one finding and drops singles", () => {
    const d = (itemId: string, opt: string, sourceRef = ref) =>
      makeFinding("distractor-implausible", { lessonId: "B1", itemId, claim: `option ${opt}`, evidence: [{ sourceRef, quote: "stem text" }] });
    const other = makeFinding("key-not-recoverable", { lessonId: "B1", itemId: "B1.i1", claim: "x", evidence: [] });
    const out = aggregateDistractors([d("B1.i1", "A"), d("B1.i1", "C", { ...ref, start: 6, end: 11 }), d("B1.i2", "A"), other]);
    expect(out.map((f) => f.checkId)).toEqual(["key-not-recoverable", "item-weak-distractors"]);
    const weak = out.find((f) => f.checkId === "item-weak-distractors")!;
    expect(weak.itemId).toBe("B1.i1");
    expect(weak.evidence).toHaveLength(2);
    expect(weak.message).toContain("option A");
    expect(weak.message).toContain("option C");
  });

  it("merges two distractors that quote the same stem span into one evidence entry", () => {
    const d = (opt: string) =>
      makeFinding("distractor-implausible", { lessonId: "B1", itemId: "B1.i1", claim: `option ${opt}`, evidence: [{ sourceRef: ref, quote: "stem text" }] });
    const out = aggregateDistractors([d("A"), d("C")]);
    const weak = out.find((f) => f.checkId === "item-weak-distractors")!;
    expect(weak.evidence).toHaveLength(1);
    expect(weak.message).toBe("Two or more distractors judged implausible: option A; option C");
  });

  it("runs a scripted blind pass through the runtime and keeps only aggregated findings", async () => {
    const { course } = await importFolder(path.join(fixtures, "clean-course"));
    const scope = { kind: "items" as const, lessonId: "L1", itemIds: ["L1.i1"] };
    const quote = "The subject of a sentence is the noun or pronoun that performs the action.";
    const client = fakeClient([
      { kind: "tools", calls: [{ name: "getLesson", input: { lessonId: "L1" } }] },
      { kind: "tools", calls: [{ name: "proposeAnswer", input: { itemId: "L1.i1", optionId: "A", blockId: "L1.b1", quote, supported: true } }] },
      {
        kind: "tools",
        calls: [
          { name: "submitFinding", input: { checkId: "distractor-implausible", itemId: "L1.i1", claim: "option C is a verb, not a noun", evidence: [{ itemId: "L1.i1", quote: "what is the subject?" }] } },
          { name: "submitFinding", input: { checkId: "distractor-implausible", itemId: "L1.i1", claim: "option D is a preposition", evidence: [{ itemId: "L1.i1", quote: "what is the subject?" }] } },
        ],
      },
      { kind: "end", text: "done" },
    ]);
    const ctx = makeCtx(course, { blind: true, scope, allowedCheckIds: itemsAgent.checkIds });
    const result = await runAgentLoop({ client, model: "fake", effort: "low", maxTokens: 1000, maxTurns: itemsAgent.maxTurns, system: itemsAgent.system, userPrompt: itemsAgent.userPrompt(scope), tools: itemsAgent.tools, ctx, onUsage: () => {}, shouldStop: () => false });
    expect(result.status).toBe("completed");
    const lessonView = client.requests[1]!.messages.at(-1)!;
    expect(JSON.stringify(lessonView.content)).not.toContain("keyId");
    const out = itemsAgent.postProcess!(ctx.sink.findings);
    expect(out.map((f) => f.checkId).sort()).toEqual(["item-weak-distractors", "key-not-recoverable"]);
  });

  it("fills in the scope's lesson on a finding submitted without a lessonId", async () => {
    const { course } = await importFolder(path.join(fixtures, "clean-course"));
    const scope = { kind: "items" as const, lessonId: "L1", itemIds: ["L1.i1"] };
    const client = fakeClient([
      { kind: "tools", calls: [{ name: "getLesson", input: { lessonId: "L1" } }] },
      {
        kind: "tools",
        calls: [
          { name: "submitFinding", input: { checkId: "distractor-implausible", itemId: "L1.i1", claim: "option C is a verb, not a noun", evidence: [{ itemId: "L1.i1", quote: "what is the subject?" }] } },
        ],
      },
      { kind: "end", text: "done" },
    ]);
    const ctx = makeCtx(course, { blind: true, scope, allowedCheckIds: itemsAgent.submitCheckIds ?? itemsAgent.checkIds });
    const result = await runAgentLoop({ client, model: "fake", effort: "low", maxTokens: 1000, maxTurns: itemsAgent.maxTurns, system: itemsAgent.system, userPrompt: itemsAgent.userPrompt(scope), tools: itemsAgent.tools, ctx, onUsage: () => {}, shouldStop: () => false });
    expect(result.status).toBe("completed");
    expect(ctx.sink.findings).toHaveLength(1);
    expect(ctx.sink.findings[0]?.lessonId).toBe("L1");
  });

  it("refuses a key-not-recoverable finding sent through the generic submit tool", async () => {
    const { course } = await importFolder(path.join(fixtures, "clean-course"));
    const scope = { kind: "items" as const, lessonId: "L1", itemIds: ["L1.i1"] };
    const client = fakeClient([
      { kind: "tools", calls: [{ name: "getLesson", input: { lessonId: "L1" } }] },
      {
        kind: "tools",
        calls: [
          { name: "submitFinding", input: { checkId: "key-not-recoverable", itemId: "L1.i1", claim: "no block supports the key", evidence: [{ itemId: "L1.i1", quote: "what is the subject?" }] } },
        ],
      },
      { kind: "end", text: "done" },
    ]);
    const ctx = makeCtx(course, { blind: true, scope, allowedCheckIds: itemsAgent.submitCheckIds ?? itemsAgent.checkIds });
    await runAgentLoop({ client, model: "fake", effort: "low", maxTokens: 1000, maxTurns: itemsAgent.maxTurns, system: itemsAgent.system, userPrompt: itemsAgent.userPrompt(scope), tools: itemsAgent.tools, ctx, onUsage: () => {}, shouldStop: () => false });
    expect(ctx.sink.findings).toEqual([]);
    expect(ctx.sink.rejections.map((r) => r.checkId)).toEqual(["key-not-recoverable"]);
    expect(ctx.sink.rejections[0]?.reason).toContain("outside this agent's family");
  });
});
