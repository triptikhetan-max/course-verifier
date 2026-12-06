import { describe, expect, it } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { importFolder } from "../../src/importers/folder/index.js";
import type { Course } from "../../src/model/schema.js";
import { proposeAnswerTool } from "../../src/agents/tools/propose.js";
import { makeCtx } from "../helpers/ctx.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtures = path.join(here, "..", "fixtures");

const scope = { kind: "items" as const, lessonId: "L1", itemIds: ["L1.i1"] };
const quote = "The subject of a sentence is the noun or pronoun that performs the action.";

async function ctx() {
  const { course } = await importFolder(path.join(fixtures, "clean-course"));
  return makeCtx(course, { blind: true, scope, allowedCheckIds: ["key-not-recoverable"] });
}

describe("proposeAnswer", () => {
  it("records a matching proposal and produces no finding", async () => {
    const c = await ctx();
    const r = proposeAnswerTool.handler({ itemId: "L1.i1", optionId: "B", blockId: "L1.b1", quote, supported: true }, c);
    expect(r.ok).toBe(true);
    expect(r.ok ? r.content : "").not.toContain("keyId");
    expect(c.sink.proposals["L1.i1"]).toBe("B");
    expect(c.sink.findings).toEqual([]);
  });

  it("produces a key-not-recoverable finding on a mismatch without revealing the key", async () => {
    const c = await ctx();
    const r = proposeAnswerTool.handler({ itemId: "L1.i1", optionId: "A", blockId: "L1.b1", quote, supported: true }, c);
    expect(r.ok).toBe(true);
    expect(JSON.stringify(r)).not.toContain('"B"');
    expect(c.sink.findings).toHaveLength(1);
    expect(c.sink.findings[0]?.checkId).toBe("key-not-recoverable");
    expect(c.sink.findings[0]?.severity).toBe("advisory");
    expect(c.sink.findings[0]?.itemId).toBe("L1.i1");
    expect(c.sink.findings[0]?.lessonId).toBe("L1");
    expect(c.sink.findings[0]?.evidence[0]?.quote).toBe(quote);
  });

  it("rejects an item outside the scope", async () => {
    const c = await ctx();
    const r = proposeAnswerTool.handler({ itemId: "L2.i1", optionId: "B", blockId: "L2.b1", quote: "A singular subject takes a singular verb.", supported: true }, c);
    expect(r.ok).toBe(false);
    expect(c.sink.rejections).toHaveLength(1);
  });

  it("rejects an unknown option, a block from another lesson, and a quote not in the block", async () => {
    const c = await ctx();
    expect(proposeAnswerTool.handler({ itemId: "L1.i1", optionId: "Z", blockId: "L1.b1", quote, supported: true }, c).ok).toBe(false);
    expect(proposeAnswerTool.handler({ itemId: "L1.i1", optionId: "B", blockId: "L2.b1", quote, supported: true }, c).ok).toBe(false);
    expect(proposeAnswerTool.handler({ itemId: "L1.i1", optionId: "B", blockId: "L1.b1", quote: "this text is not in the block", supported: true }, c).ok).toBe(false);
    expect(c.sink.findings).toEqual([]);
  });

  it("rejects a second proposal for the same item", async () => {
    const c = await ctx();
    proposeAnswerTool.handler({ itemId: "L1.i1", optionId: "B", blockId: "L1.b1", quote, supported: true }, c);
    const r = proposeAnswerTool.handler({ itemId: "L1.i1", optionId: "A", blockId: "L1.b1", quote, supported: true }, c);
    expect(r.ok).toBe(false);
    expect(c.sink.findings).toEqual([]);
  });

  it("emits the finding when the solver says the lesson supports no answer, even on a match", async () => {
    const c = await ctx();
    const r = proposeAnswerTool.handler({ itemId: "L1.i1", optionId: "B", blockId: "L1.b1", quote, supported: false }, c);
    expect(r.ok).toBe(true);
    expect(c.sink.findings).toHaveLength(1);
    expect(c.sink.findings[0]?.checkId).toBe("key-not-recoverable");
    expect(c.sink.findings[0]?.message).toContain("found no support in the lesson");
  });

  it("stays quiet when the key names no option at all", () => {
    const text = "A guard stands watch near the gate every night.";
    const sourceRef = { file: "lessons/K1.md", start: 0, end: text.length };
    const course: Course = {
      id: "keyless",
      title: "Keyless",
      source: "folder",
      objectivesInferred: false,
      objectives: [],
      units: [
        {
          id: "U1",
          title: "Unit",
          lessons: [
            {
              id: "K1",
              title: "Guards",
              objectives: [],
              prerequisites: [],
              content: [{ id: "K1.b1", kind: "text", text, sourceRef }],
              items: [
                {
                  id: "K1.i1",
                  stem: "Who stands watch?",
                  options: [{ id: "A", text: "a guard" }, { id: "B", text: "the gate" }],
                  keyId: "Z",
                  objectiveIds: [],
                  sourceRef,
                },
              ],
            },
          ],
        },
      ],
    };
    const c = makeCtx(course, { blind: true, scope: { kind: "items", lessonId: "K1", itemIds: ["K1.i1"] }, allowedCheckIds: ["key-not-recoverable"] });
    const r = proposeAnswerTool.handler({ itemId: "K1.i1", optionId: "A", blockId: "K1.b1", quote: "A guard stands watch", supported: true }, c);
    expect(r.ok).toBe(true);
    expect(c.sink.proposals["K1.i1"]).toBe("A");
    expect(c.sink.findings).toEqual([]);
  });
});
