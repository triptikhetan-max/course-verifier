import { describe, expect, it } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { importFolder } from "../../src/importers/folder/index.js";
import { coverageAgent } from "../../src/agents/coverage/index.js";
import { runAgentLoop } from "../../src/agents/runtime/loop.js";
import { makeCtx } from "../helpers/ctx.js";
import { fakeClient } from "../helpers/fakeClient.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtures = path.join(here, "..", "fixtures");

describe("coverage agent", () => {
  it("scopes only lessons that declare no prerequisites", async () => {
    const { course } = await importFolder(path.join(fixtures, "clean-course"));
    expect(coverageAgent.buildScopes(course)).toEqual([{ kind: "lesson", lessonId: "L1" }]);
    const mis = await importFolder(path.join(fixtures, "misaligned-course"));
    expect(coverageAgent.buildScopes(mis.course)).toEqual([{ kind: "lesson", lessonId: "M2" }]);
  });

  it("is not blind and exposes the read tools plus submitAssumedConcept only", () => {
    expect(coverageAgent.blind).toBe(false);
    expect(coverageAgent.checkIds).toEqual(["assumed-before-introduced"]);
    expect(coverageAgent.tools.map((t) => t.name)).toEqual(["listLessons", "getLesson", "getItem", "searchCourse", "submitAssumedConcept"]);
  });

  it("turns a scripted run into an advisory through the runtime", async () => {
    const { course } = await importFolder(path.join(fixtures, "misaligned-course"));
    const scope = { kind: "lesson" as const, lessonId: "M2" };
    const client = fakeClient([
      { kind: "tools", calls: [{ name: "getLesson", input: { lessonId: "M2" } }] },
      { kind: "tools", calls: [{ name: "searchCourse", input: { query: "independent clause" } }] },
      { kind: "tools", calls: [{ name: "submitAssumedConcept", input: { concept: "independent clause", blockId: "M2.b1", quote: "joins two independent clauses" } }] },
      { kind: "end", text: "done" },
    ]);
    const ctx = makeCtx(course, { scope, allowedCheckIds: coverageAgent.checkIds });
    const result = await runAgentLoop({ client, model: "fake", effort: "low", maxTokens: 1000, maxTurns: coverageAgent.maxTurns, system: coverageAgent.system, userPrompt: coverageAgent.userPrompt(scope), tools: coverageAgent.tools, ctx, onUsage: () => {}, shouldStop: () => false });
    expect(result.status).toBe("completed");
    expect(ctx.sink.findings.map((f) => f.checkId)).toEqual(["assumed-before-introduced"]);
    expect(ctx.sink.findings[0]?.message).toContain("taught nowhere");
  });
});
