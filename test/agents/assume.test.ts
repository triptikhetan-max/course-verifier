import { describe, expect, it } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { importFolder } from "../../src/importers/folder/index.js";
import { submitAssumedConceptTool } from "../../src/agents/tools/assume.js";
import { makeCtx } from "../helpers/ctx.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtures = path.join(here, "..", "fixtures");
const allowed = ["assumed-before-introduced"] as const;

describe("submitAssumedConcept", () => {
  it("records nothing when the concept is taught earlier", async () => {
    const { course } = await importFolder(path.join(fixtures, "clean-course"));
    const c = makeCtx(course, { scope: { kind: "lesson", lessonId: "L2" }, allowedCheckIds: allowed });
    const r = submitAssumedConceptTool.handler({ concept: "subject of a sentence", blockId: "L2.b1", quote: "The subject decides, not the nearest noun.", taughtInLessonId: "L1" }, c);
    expect(r.ok).toBe(true);
    expect(c.sink.findings).toEqual([]);
  });

  it("produces an advisory when the concept is taught later", async () => {
    const { course } = await importFolder(path.join(fixtures, "misaligned-course"));
    const c = makeCtx(course, { scope: { kind: "lesson", lessonId: "M1" }, allowedCheckIds: allowed });
    const r = submitAssumedConceptTool.handler({ concept: "semicolon", blockId: "M1.b1", quote: "The subject is the noun that performs the action of the verb.", taughtInLessonId: "M2" }, c);
    expect(r.ok).toBe(true);
    expect(c.sink.findings).toHaveLength(1);
    expect(c.sink.findings[0]?.checkId).toBe("assumed-before-introduced");
    expect(c.sink.findings[0]?.lessonId).toBe("M1");
    expect(c.sink.findings[0]?.message).toContain("taught later in M2");
  });

  it("records nothing when the concept is taught in this very lesson", async () => {
    const { course } = await importFolder(path.join(fixtures, "clean-course"));
    const c = makeCtx(course, { scope: { kind: "lesson", lessonId: "L1" }, allowedCheckIds: allowed });
    const r = submitAssumedConceptTool.handler({ concept: "subject of a sentence", blockId: "L1.b1", quote: "the noun or pronoun that performs the action", taughtInLessonId: "L1" }, c);
    expect(r.ok).toBe(true);
    expect(c.sink.findings).toEqual([]);
  });

  it("produces an advisory when the concept is taught nowhere", async () => {
    const { course } = await importFolder(path.join(fixtures, "clean-course"));
    const c = makeCtx(course, { scope: { kind: "lesson", lessonId: "L1" }, allowedCheckIds: allowed });
    const r = submitAssumedConceptTool.handler({ concept: "parts of speech", blockId: "L1.b1", quote: "the noun or pronoun that performs the action" }, c);
    expect(r.ok).toBe(true);
    expect(c.sink.findings[0]?.message).toContain("taught nowhere");
  });

  it("rejects a second submission of the same concept in one run", async () => {
    const { course } = await importFolder(path.join(fixtures, "clean-course"));
    const c = makeCtx(course, { scope: { kind: "lesson", lessonId: "L1" }, allowedCheckIds: allowed });
    const input = { concept: "parts of speech", blockId: "L1.b1", quote: "the noun or pronoun that performs the action" };
    expect(submitAssumedConceptTool.handler(input, c).ok).toBe(true);
    const again = submitAssumedConceptTool.handler({ ...input, concept: "  Parts Of Speech " }, c);
    expect(again.ok).toBe(false);
    expect(c.sink.findings).toHaveLength(1);
    expect(c.sink.rejections[0]?.reason).toBe("concept already submitted");
  });

  it("rejects a block outside the scope lesson, an unknown taught lesson, and a bad quote", async () => {
    const { course } = await importFolder(path.join(fixtures, "clean-course"));
    const c = makeCtx(course, { scope: { kind: "lesson", lessonId: "L1" }, allowedCheckIds: allowed });
    expect(submitAssumedConceptTool.handler({ concept: "x", blockId: "L2.b1", quote: "The subject decides, not the nearest noun." }, c).ok).toBe(false);
    expect(submitAssumedConceptTool.handler({ concept: "x", blockId: "L1.b1", quote: "the noun or pronoun that performs the action", taughtInLessonId: "ZZ" }, c).ok).toBe(false);
    expect(submitAssumedConceptTool.handler({ concept: "x", blockId: "L1.b1", quote: "not in the block at all" }, c).ok).toBe(false);
    expect(c.sink.findings).toEqual([]);
    expect(c.sink.rejections).toHaveLength(3);
  });

  it("rejects when the scope is not a lesson", async () => {
    const { course } = await importFolder(path.join(fixtures, "clean-course"));
    const c = makeCtx(course, { scope: { kind: "course" }, allowedCheckIds: allowed });
    expect(submitAssumedConceptTool.handler({ concept: "x", blockId: "L1.b1", quote: "the noun or pronoun that performs the action" }, c).ok).toBe(false);
  });
});
