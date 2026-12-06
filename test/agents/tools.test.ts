import { describe, expect, it } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { importFolder } from "../../src/importers/folder/index.js";
import { type AnyTool, type ToolContext } from "../../src/agents/tools/types.js";
import { readTools } from "../../src/agents/tools/read.js";
import { submitFindingAnyTool } from "../../src/agents/tools/submit.js";
import { makeCtx } from "../helpers/ctx.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtures = path.join(here, "..", "fixtures");

async function ctxFor(name: string, overrides: Parameters<typeof makeCtx>[1] = {}): Promise<ToolContext> {
  const { course } = await importFolder(path.join(fixtures, name));
  return makeCtx(course, overrides);
}

function tool(name: string): AnyTool {
  const t = readTools.find((x) => x.name === name);
  if (!t) throw new Error(`no tool ${name}`);
  return t;
}

describe("read tools", () => {
  it("listLessons returns ids, titles, and objectives", async () => {
    const ctx = await ctxFor("clean-course");
    const r = tool("listLessons").run({}, ctx);
    expect(r.ok).toBe(true);
    const parsed = JSON.parse(r.ok ? r.content : "[]") as Array<{ id: string }>;
    expect(parsed.map((l) => l.id)).toEqual(["L1", "L2"]);
  });

  it("getLesson returns blocks and items with keys when not blind", async () => {
    const ctx = await ctxFor("clean-course");
    const r = tool("getLesson").run({ lessonId: "L1" }, ctx);
    const parsed = JSON.parse(r.ok ? r.content : "{}") as { items: Array<{ keyId?: string }> };
    expect(parsed.items[0]?.keyId).toBe("B");
  });

  it("getLesson and getItem strip the key and rationale in blind mode", async () => {
    const ctx = await ctxFor("clean-course", { blind: true });
    const lesson = tool("getLesson").run({ lessonId: "L1" }, ctx);
    expect(lesson.ok ? lesson.content : "").not.toContain("keyId");
    const item = tool("getItem").run({ itemId: "L1.i1" }, ctx);
    expect(item.ok ? item.content : "").not.toContain("keyId");
    expect(item.ok ? item.content : "").not.toContain("rationale");
  });

  it("getLesson errors on an unknown id", async () => {
    const ctx = await ctxFor("clean-course");
    const r = tool("getLesson").run({ lessonId: "ZZ" }, ctx);
    expect(r.ok).toBe(false);
  });

  it("searchCourse finds a phrase in a block", async () => {
    const ctx = await ctxFor("clean-course");
    const r = tool("searchCourse").run({ query: "nearest noun" }, ctx);
    const parsed = JSON.parse(r.ok ? r.content : "[]") as Array<{ lessonId: string; blockId?: string }>;
    expect(parsed[0]?.lessonId).toBe("L2");
    expect(parsed[0]?.blockId).toBe("L2.b1");
  });
});

/** strict tool use rejects these keywords, so no tool schema may carry one. */
const FORBIDDEN_SCHEMA_KEYWORDS = ["minLength", "maxLength", "pattern", "minimum", "maximum", "format"];

describe("tool input schemas", () => {
  it("stay inside the strict-mode-safe subset of JSON Schema", () => {
    for (const t of [...readTools, submitFindingAnyTool]) {
      const json = JSON.stringify(t.jsonSchema);
      for (const keyword of FORBIDDEN_SCHEMA_KEYWORDS) {
        expect(json, `${t.name} uses ${keyword}`).not.toContain(keyword);
      }
    }
  });
});
