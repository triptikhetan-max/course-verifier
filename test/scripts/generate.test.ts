import { describe, expect, it } from "vitest";
import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type Anthropic from "@anthropic-ai/sdk";
import { generateCourse, LESSON_TOOL_NAME } from "../../scripts/lib/generate.js";
import { OUTLINE, lessonsInOrder } from "../../scripts/lib/outline.js";
import { importFolder } from "../../src/importers/folder/index.js";
import { fakeClient, type ScriptedTurn } from "../helpers/fakeClient.js";

const outlineLesson = (id: string) => lessonsInOrder(OUTLINE).find((l) => l.id === id)!;

/** A one-unit outline holding exactly the named lessons, so a test can pick its own dependencies. */
const outlineOf = (...ids: string[]) => ({ ...OUTLINE, units: [{ ...OUTLINE.units[0]!, lessons: ids.map(outlineLesson) }] });

function collectMinItems(node: unknown, found: number[] = []): number[] {
  if (Array.isArray(node)) {
    for (const child of node) collectMinItems(child, found);
  } else if (node !== null && typeof node === "object") {
    for (const [key, value] of Object.entries(node)) {
      if (key === "minItems" && typeof value === "number") found.push(value);
      collectMinItems(value, found);
    }
  }
  return found;
}

function lessonTurn(id: string): ScriptedTurn {
  const o = outlineLesson(id);
  return {
    kind: "tools",
    calls: [
      {
        name: LESSON_TOOL_NAME,
        input: {
          content: [
            { kind: "text", text: `${o.topic}: a rule stated plainly, with one example sentence that shows it in use.` },
            { kind: "example", text: `Worked example for ${o.topic}. We read the sentence, apply the rule, and pick the form the rule requires.` },
          ],
          items: o.itemAngles.map((angle, i) => ({
            stem: `Item ${i + 1} on ${angle}: which choice completes the text correctly?`,
            options: [
              { id: "A", text: `choice one ${i}` },
              { id: "B", text: `choice two ${i}` },
              { id: "C", text: `choice three ${i}` },
              { id: "D", text: `choice four ${i}` },
            ],
            keyId: "B",
            rationale: `Explains why B fits the ${angle} rule.`,
          })),
        },
      },
    ],
  };
}

describe("generateCourse", () => {
  it("writes a folder-format course from scripted lessons that the importer accepts", async () => {
    const out = await mkdtemp(path.join(os.tmpdir(), "gen-"));
    const two = { ...OUTLINE, units: [{ ...OUTLINE.units[0]!, lessons: OUTLINE.units[0]!.lessons.slice(0, 2) }] };
    const client = fakeClient([lessonTurn("sec-boundaries"), lessonTurn("sec-agreement")]);
    const summary = await generateCourse({ client, outline: two, outDir: out, model: "fake" });
    expect(summary.lessons).toBe(2);
    expect(summary.items).toBe(6);
    expect(summary.warnings).toEqual([]);
    const { course } = await importFolder(out);
    expect(course.id).toBe("rw-foundations");
    const l2 = course.units[0]!.lessons[1]!;
    expect(l2.id).toBe("sec-agreement");
    expect(l2.prerequisites).toEqual(["sec-boundaries.obj"]);
    expect(l2.objectives[0]!.text).toBe(outlineLesson("sec-agreement").objective);
    expect(l2.items.map((i) => i.id)).toEqual(["sec-agreement.i1", "sec-agreement.i2", "sec-agreement.i3"]);
    expect(l2.items[0]!.objectiveIds).toEqual(["sec-agreement.obj"]);
    const manifest = JSON.parse(await readFile(path.join(out, "manifest.json"), "utf8")) as { objectives: unknown[]; units: Array<{ lessons: string[] }> };
    expect(manifest.objectives).toEqual([]);
    expect(manifest.units[0]!.lessons).toEqual(["sec-boundaries.json", "sec-agreement.json"]);
  });

  it("sends one strict tool named writeLesson and a prompt that carries the outline entry", async () => {
    const out = await mkdtemp(path.join(os.tmpdir(), "gen-"));
    const one = { ...OUTLINE, units: [{ ...OUTLINE.units[0]!, lessons: OUTLINE.units[0]!.lessons.slice(0, 1) }] };
    const client = fakeClient([lessonTurn("sec-boundaries")]);
    await generateCourse({ client, outline: one, outDir: out, model: "fake" });
    const req = client.requests[0]!;
    const tools = req.tools as Anthropic.Tool[];
    expect(tools).toHaveLength(1);
    expect(tools[0]!.name).toBe(LESSON_TOOL_NAME);
    expect(tools[0]!.strict).toBe(true);
    expect(JSON.stringify(req.messages)).toContain("Sentence boundaries");
    expect(JSON.stringify(req.messages)).toContain("comma splice");
  });

  // Two prerequisite-free lessons, so neither warning is the prerequisite skip below.
  it("records a warning and skips a lesson when the model returns no tool call or an invalid one", async () => {
    const out = await mkdtemp(path.join(os.tmpdir(), "gen-"));
    const two = outlineOf("sec-boundaries", "ii-central-idea");
    const bad: ScriptedTurn = { kind: "tools", calls: [{ name: LESSON_TOOL_NAME, input: { content: [], items: [{ stem: "x" }] } }] };
    const client = fakeClient([{ kind: "end", text: "I would rather not." }, bad]);
    const summary = await generateCourse({ client, outline: two, outDir: out, model: "fake" });
    expect(summary.lessons).toBe(0);
    expect(summary.warnings).toHaveLength(2);
    expect(summary.warnings[0]).toContain("sec-boundaries");
    expect(summary.warnings[1]).toContain("ii-central-idea");
  });

  it("skips a lesson whose prerequisite was not generated, and still writes an importable folder", async () => {
    const out = await mkdtemp(path.join(os.tmpdir(), "gen-"));
    const client = fakeClient([{ kind: "end", text: "I would rather not." }, lessonTurn("sec-agreement")]);
    const summary = await generateCourse({ client, outline: outlineOf("sec-boundaries", "sec-agreement"), outDir: out, model: "fake" });
    expect(summary.lessons).toBe(0);
    expect(summary.warnings).toHaveLength(2);
    expect(summary.warnings[1]).toBe("sec-agreement: skipped because prerequisite sec-boundaries was not generated");
    // The second scripted turn is never spent: the skip happens before the model is asked.
    expect(client.requests).toHaveLength(1);
    const { course } = await importFolder(out);
    expect(course.units).toEqual([]);
  });

  it("retries a thrown request and keeps the lesson that lands on the retry", async () => {
    const out = await mkdtemp(path.join(os.tmpdir(), "gen-"));
    const client = fakeClient([{ kind: "throw", error: new Error("overloaded") }, lessonTurn("sec-boundaries")]);
    const summary = await generateCourse({ client, outline: outlineOf("sec-boundaries"), outDir: out, model: "fake", retries: 2, retryBaseMs: 0 });
    expect(summary.lessons).toBe(1);
    expect(summary.warnings).toEqual([]);
    expect(client.requests).toHaveLength(2);
  });

  it("names truncation instead of blaming the model for calling no tool", async () => {
    const out = await mkdtemp(path.join(os.tmpdir(), "gen-"));
    const client = fakeClient([{ kind: "stop", stopReason: "max_tokens", text: "half a lesson" }]);
    const summary = await generateCourse({ client, outline: outlineOf("sec-boundaries"), outDir: out, model: "fake", retries: 0, retryBaseMs: 0 });
    expect(summary.lessons).toBe(0);
    expect(summary.warnings).toEqual(["sec-boundaries: truncated (max_tokens); raise generatorMaxTokens"]);
  });

  it("rejects a lesson whose options reuse an option id", async () => {
    const out = await mkdtemp(path.join(os.tmpdir(), "gen-"));
    const valid = lessonTurn("sec-boundaries") as { kind: "tools"; calls: Array<{ name: string; input: { items: Array<{ options: Array<{ id: string }> }> } }> };
    const input = structuredClone(valid.calls[0]!.input);
    input.items[0]!.options[0]!.id = "B";
    const client = fakeClient([{ kind: "tools", calls: [{ name: LESSON_TOOL_NAME, input }] }]);
    const summary = await generateCourse({ client, outline: outlineOf("sec-boundaries"), outDir: out, model: "fake" });
    expect(summary.lessons).toBe(0);
    expect(summary.warnings[0]).toContain("invalid lesson");
  });

  it("sends a tool schema free of the constraints the strict API rejects", async () => {
    const out = await mkdtemp(path.join(os.tmpdir(), "gen-"));
    const client = fakeClient([lessonTurn("sec-boundaries")]);
    await generateCourse({ client, outline: outlineOf("sec-boundaries"), outDir: out, model: "fake" });
    const schema = (client.requests[0]!.tools as Anthropic.Tool[])[0]!.input_schema;
    const text = JSON.stringify(schema);
    for (const banned of ["minLength", "maxLength", "pattern", "minimum", "maximum", "format", "maxItems"]) {
      expect(text).not.toContain(banned);
    }
    for (const value of collectMinItems(schema)) expect([0, 1]).toContain(value);
  });
});
