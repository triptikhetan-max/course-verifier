import { describe, expect, it } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CONFIG } from "../../src/config.js";
import { importFolder } from "../../src/importers/folder/index.js";
import { makeScienceAgent, scienceAgent } from "../../src/agents/science/index.js";
import type { Rubric } from "../../src/agents/science/rubric.js";
import type { Course } from "../../src/model/schema.js";
import { runAgentLoop } from "../../src/agents/runtime/loop.js";
import { makeCtx } from "../helpers/ctx.js";
import { fakeClient } from "../helpers/fakeClient.js";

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

const ref = { file: "c.md", start: 0, end: 1 };

/** A two-lesson course whose second lesson has items but no content block to quote. */
function courseWithAnEmptyLesson(): Course {
  const lesson = (id: string, content: Course["units"][number]["lessons"][number]["content"]) => ({
    id,
    title: id,
    objectives: [{ id: `${id}.o1`, text: "Objective", sourceRef: ref }],
    prerequisites: [],
    content,
    items: [],
  });
  return {
    id: "c1",
    title: "C1",
    source: "folder",
    objectivesInferred: false,
    objectives: [],
    units: [{ id: "U1", title: "U1", lessons: [lesson("L1", [{ id: "L1.b1", kind: "text", text: "Some text.", sourceRef: ref }]), lesson("L2", [])] }],
  };
}

describe("science agent", () => {
  it("scopes every lesson, is not blind, has no submitFinding, and lists the rubric keys in its prompt", async () => {
    const { course } = await importFolder(path.join(fixtures, "clean-course"));
    const agent = makeScienceAgent(rubric);
    expect(agent.buildScopes(course)).toEqual([{ kind: "lesson", lessonId: "L1" }, { kind: "lesson", lessonId: "L2" }]);
    expect(agent.blind).toBe(false);
    expect(agent.checkIds).toEqual(["science-rubric", "science-rubric-low-confidence"]);
    expect(agent.submitCheckIds).toEqual([]);
    expect(agent.tools.map((t) => t.name)).toEqual(["listLessons", "getLesson", "searchCourse", "scoreRubric"]);
    expect(agent.maxTurns).toBe(CONFIG.scienceMaxTurns);
    expect(agent.system).toContain("rule-before-example");
    expect(agent.system).toContain("How many examples?");
  });

  it("ships a default agent built from the repo rubric", () => {
    expect(scienceAgent.id).toBe("science");
    expect(scienceAgent.system).toContain("retrieval-practice");
  });

  it("builds no scope for a lesson with no content block to quote", () => {
    const agent = makeScienceAgent(rubric);
    expect(agent.buildScopes(courseWithAnEmptyLesson())).toEqual([{ kind: "lesson", lessonId: "L1" }]);
  });

  it("changes its prompt version when a rubric question changes, not only its version field", () => {
    const first = rubric.keys[0]!;
    const edited: Rubric = { ...rubric, keys: [{ ...first, question: `${first.question} Judge the wording too.` }, ...rubric.keys.slice(1)] };
    expect(makeScienceAgent(edited).promptVersion).not.toBe(makeScienceAgent(rubric).promptVersion);
  });

  it("turns a scripted run into one advisory through the runtime", async () => {
    const { course } = await importFolder(path.join(fixtures, "clean-course"));
    const agent = makeScienceAgent(rubric);
    const scope = { kind: "lesson" as const, lessonId: "L1" };
    const quote = "The subject of a sentence is the noun or pronoun that performs the action.";
    const client = fakeClient([
      { kind: "tools", calls: [{ name: "getLesson", input: { lessonId: "L1" } }] },
      {
        kind: "tools",
        calls: [
          { name: "scoreRubric", input: { key: "rule-before-example", score: 3, blockId: "L1.b1", quote } },
          { name: "scoreRubric", input: { key: "example-count", score: 1, blockId: "L1.b1", quote } },
        ],
      },
      { kind: "end", text: "scored 2 keys, 1 below threshold" },
    ]);
    const ctx = makeCtx(course, { scope, allowedCheckIds: agent.checkIds });
    const result = await runAgentLoop({ client, model: "fake", effort: "low", maxTokens: 1000, maxTurns: agent.maxTurns, system: agent.system, userPrompt: agent.userPrompt(scope), tools: agent.tools, ctx, onUsage: () => {}, shouldStop: () => false });
    expect(result.status).toBe("completed");
    expect(ctx.sink.findings.map((f) => f.checkId)).toEqual(["science-rubric-low-confidence"]);
    expect(ctx.sink.scoredRubricKeys).toEqual(["rule-before-example", "example-count"]);
  });
});
