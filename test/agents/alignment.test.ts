import { describe, expect, it } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { importFolder } from "../../src/importers/folder/index.js";
import { alignmentAgent } from "../../src/agents/alignment/index.js";
import { runAgentLoop } from "../../src/agents/runtime/loop.js";
import { fakeClient } from "../helpers/fakeClient.js";
import { makeCtx } from "../helpers/ctx.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtures = path.join(here, "..", "fixtures");

describe("alignment agent", () => {
  it("builds one lesson scope per lesson", async () => {
    const { course } = await importFolder(path.join(fixtures, "misaligned-course"));
    expect(alignmentAgent.buildScopes(course)).toEqual([
      { kind: "lesson", lessonId: "M1" },
      { kind: "lesson", lessonId: "M2" },
    ]);
  });

  it("is not blind and exposes the read tools plus submitFinding", () => {
    expect(alignmentAgent.blind).toBe(false);
    expect(alignmentAgent.tools.map((t) => t.name)).toEqual(["listLessons", "getLesson", "getItem", "searchCourse", "submitFinding"]);
  });

  it("turns a scripted run into a blocking finding through the verdict table", async () => {
    const { course } = await importFolder(path.join(fixtures, "misaligned-course"));
    const scope = { kind: "lesson" as const, lessonId: "M1" };
    const client = fakeClient([
      { kind: "tools", calls: [{ name: "getLesson", input: { lessonId: "M1" } }] },
      {
        kind: "tools",
        calls: [
          {
            name: "submitFinding",
            input: {
              checkId: "assessed-not-taught",
              lessonId: "M1",
              itemId: "M1.i1",
              claim: "M1.i1 tests semicolons; the lesson only teaches subjects",
              evidence: [{ itemId: "M1.i1", quote: "Which sentence uses a semicolon correctly?" }],
            },
          },
        ],
      },
      { kind: "end", text: "done" },
    ]);
    const ctx = makeCtx(course, { scope, allowedCheckIds: alignmentAgent.checkIds });
    const result = await runAgentLoop({
      client,
      model: "fake",
      effort: "low",
      maxTokens: 1000,
      maxTurns: alignmentAgent.maxTurns,
      system: alignmentAgent.system,
      userPrompt: alignmentAgent.userPrompt(scope),
      tools: alignmentAgent.tools,
      ctx,
      onUsage: () => {},
      shouldStop: () => false,
    });
    expect(result.status).toBe("completed");
    expect(ctx.sink.findings).toHaveLength(1);
    expect(ctx.sink.findings[0]?.checkId).toBe("assessed-not-taught");
    expect(ctx.sink.findings[0]?.severity).toBe("blocking");
    expect(client.requests[0]!.system).toContain("submitFinding");
    expect(alignmentAgent.userPrompt(scope)).toContain("M1");
  });
});
