import { describe, expect, it } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { importFolder } from "../../src/importers/folder/index.js";
import { makeScoreRubricTool } from "../../src/agents/tools/score.js";
import type { Rubric } from "../../src/agents/science/rubric.js";
import { makeCtx } from "../helpers/ctx.js";
import { defineTool } from "../../src/agents/tools/types.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtures = path.join(here, "..", "fixtures");

const rubric: Rubric = {
  version: 1,
  failBelow: 2,
  keys: [
    { id: "rule-before-example", question: "Is the rule stated before examples? Score 0 to 3.", counting: false },
    { id: "example-count", question: "How many examples? 3 for two or more.", counting: true },
  ],
};
const tool = makeScoreRubricTool(rubric);
const allowed = ["science-rubric", "science-rubric-low-confidence"] as const;
const quote = "The subject of a sentence is the noun or pronoun that performs the action.";

async function ctx() {
  const { course } = await importFolder(path.join(fixtures, "clean-course"));
  return makeCtx(course, { scope: { kind: "lesson", lessonId: "L1" }, allowedCheckIds: allowed });
}

describe("scoreRubric", () => {
  it("records a passing score with no finding", async () => {
    const c = await ctx();
    const r = tool.handler({ key: "rule-before-example", score: 3, blockId: "L1.b1", quote }, c);
    expect(r.ok).toBe(true);
    expect(c.sink.findings).toEqual([]);
    expect(c.sink.scoredRubricKeys).toEqual(["rule-before-example"]);
  });

  it("turns a score below threshold into a high-confidence advisory for a normal key", async () => {
    const c = await ctx();
    tool.handler({ key: "rule-before-example", score: 1, blockId: "L1.b1", quote }, c);
    expect(c.sink.findings).toHaveLength(1);
    const f = c.sink.findings[0]!;
    expect(f.checkId).toBe("science-rubric");
    expect(f.severity).toBe("advisory");
    expect(f.confidence).toBe("high");
    expect(f.lessonId).toBe("L1");
    expect(f.message).toContain("rule-before-example");
    expect(f.message).toContain("1/3");
    expect(f.evidence[0]?.quote).toBe(quote);
  });

  it("uses the low-confidence id for a counting-style key", async () => {
    const c = await ctx();
    tool.handler({ key: "example-count", score: 0, blockId: "L1.b1", quote }, c);
    expect(c.sink.findings[0]?.checkId).toBe("science-rubric-low-confidence");
    expect(c.sink.findings[0]?.confidence).toBe("low");
  });

  it("rejects an unknown key, a repeat key, a block outside the lesson, a short quote, and a non-lesson scope", async () => {
    const c = await ctx();
    expect(tool.handler({ key: "nope", score: 3, blockId: "L1.b1", quote }, c).ok).toBe(false);
    tool.handler({ key: "rule-before-example", score: 3, blockId: "L1.b1", quote }, c);
    expect(tool.handler({ key: "rule-before-example", score: 2, blockId: "L1.b1", quote }, c).ok).toBe(false);
    expect(tool.handler({ key: "example-count", score: 3, blockId: "L2.b1", quote: "A singular subject takes a singular verb." }, c).ok).toBe(false);
    expect(tool.handler({ key: "example-count", score: 3, blockId: "L1.b1", quote: "short" }, c).ok).toBe(false);
    expect(c.sink.rejections).toHaveLength(4);
    const { course } = await importFolder(path.join(fixtures, "clean-course"));
    const courseCtx = makeCtx(course, { scope: { kind: "course" }, allowedCheckIds: allowed });
    expect(tool.handler({ key: "rule-before-example", score: 3, blockId: "L1.b1", quote }, courseCtx).ok).toBe(false);
  });

  it("never tells the model where the threshold is", async () => {
    const c = await ctx();
    const pass = tool.handler({ key: "rule-before-example", score: 3, blockId: "L1.b1", quote }, c);
    const fail = tool.handler({ key: "example-count", score: 0, blockId: "L1.b1", quote }, c);
    for (const r of [pass, fail]) {
      expect(r.ok).toBe(true);
      const content = r.ok ? r.content : "";
      expect(content).not.toContain("belowThreshold");
      expect(content).not.toContain(String(rubric.failBelow));
    }
  });

  it("rejects a key whose checkId the agent may not use", async () => {
    const { course } = await importFolder(path.join(fixtures, "clean-course"));
    const c = makeCtx(course, { scope: { kind: "lesson", lessonId: "L1" }, allowedCheckIds: ["science-rubric"] });
    expect(tool.handler({ key: "example-count", score: 0, blockId: "L1.b1", quote }, c).ok).toBe(false);
    expect(c.sink.findings).toEqual([]);
  });

  it("serialises to a strict-safe schema with score restricted to 0..3", () => {
    const sealed = defineTool(tool);
    const s = JSON.stringify(sealed.jsonSchema);
    for (const bad of ["minLength", "maxLength", "pattern", "minimum", "maximum", "format", "maxItems"]) expect(s).not.toContain(bad);
    // zod 4 emits a multi-value literal as an enum; an anyOf of consts is also strict-safe.
    expect(s.includes('"enum":[0,1,2,3]') || s.includes('"const":3')).toBe(true);
  });
});
