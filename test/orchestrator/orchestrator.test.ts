import { describe, expect, it } from "vitest";
import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CONFIG } from "../../src/config.js";
import { importFolder } from "../../src/importers/folder/index.js";
import { alignmentAgent } from "../../src/agents/alignment/index.js";
import { ResultCache } from "../../src/agents/runtime/cache.js";
import { runAgents } from "../../src/orchestrator/index.js";
import { fakeClient, type ScriptedTurn } from "../helpers/fakeClient.js";
import type { Finding } from "../../src/model/finding.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtures = path.join(here, "..", "fixtures");

const submitM1: ScriptedTurn = {
  kind: "tools",
  calls: [
    {
      name: "submitFinding",
      input: {
        checkId: "assessed-not-taught",
        lessonId: "M1",
        itemId: "M1.i1",
        claim: "semicolon item in a subjects lesson",
        evidence: [{ itemId: "M1.i1", quote: "Which sentence uses a semicolon correctly?" }],
      },
    },
  ],
};

/** A harmless read turn. A run that never calls a tool is an error, so completing runs need one. */
const look = (lessonId: string): ScriptedTurn => ({ kind: "tools", calls: [{ name: "getLesson", input: { lessonId } }] });

async function setup() {
  const { course } = await importFolder(path.join(fixtures, "misaligned-course"));
  const cache = new ResultCache(await mkdtemp(path.join(os.tmpdir(), "vorch-")));
  return { course, cache };
}

const base = { model: "fake", effort: "low" as const, concurrency: 1, retries: 0, retryBaseMs: 0 };

describe("runAgents", () => {
  it("runs one scope per lesson, collects findings, and reports usage", async () => {
    const { course, cache } = await setup();
    const client = fakeClient([submitM1, { kind: "end", text: "m1" }, look("M2"), { kind: "end", text: "m2" }]);
    const r = await runAgents({ ...base, course, cache, client, agents: [alignmentAgent], budgetTokens: 10_000 });
    expect(r.findings.map((f) => f.checkId)).toEqual(["assessed-not-taught"]);
    expect(r.skips).toEqual([]);
    expect(r.warnings).toEqual([]);
    expect(r.usage.inputTokens).toBe(400);
    expect(r.usage.outputTokens).toBe(200);
  });

  it("skips scopes once the budget is spent", async () => {
    const { course, cache } = await setup();
    const client = fakeClient([look("M1"), { kind: "end", text: "m1" }]);
    const r = await runAgents({ ...base, course, cache, client, agents: [alignmentAgent], budgetTokens: 250 });
    expect(client.requests).toHaveLength(2);
    expect(r.skips).toEqual([{ agentId: "alignment", scope: "lesson M2", reason: "budget" }]);
  });

  it("retries an API error then records the skip", async () => {
    const { course, cache } = await setup();
    const client = fakeClient([
      { kind: "throw", error: new Error("boom") },
      { kind: "throw", error: new Error("boom") },
      look("M2"),
      { kind: "end", text: "m2" },
    ]);
    const r = await runAgents({ ...base, retries: 1, course, cache, client, agents: [alignmentAgent], budgetTokens: 10_000 });
    expect(r.skips).toEqual([{ agentId: "alignment", scope: "lesson M1", reason: "error: boom" }]);
    expect(client.requests).toHaveLength(4);
  });

  it("does not retry a non-retryable error", async () => {
    const { course, cache } = await setup();
    const truncated: ScriptedTurn = { kind: "stop", stopReason: "max_tokens", text: "half a th" };
    const client = fakeClient([truncated, truncated]);
    const r = await runAgents({ ...base, retries: 2, course, cache, client, agents: [alignmentAgent], budgetTokens: 10_000 });
    // One request per lesson: a retry would have cost three on the first lesson alone.
    expect(client.requests).toHaveLength(2);
    expect(r.skips.map((s) => s.reason)).toEqual(["error: truncated: max_tokens", "error: truncated: max_tokens"]);
  });

  it("keeps the findings of a run that then hits the turn cap", async () => {
    const { course, cache } = await setup();
    const filler = Array.from({ length: CONFIG.alignmentMaxTurns - 1 }, () => look("M1"));
    const client = fakeClient([submitM1, ...filler, look("M2"), { kind: "end", text: "m2" }]);
    const r = await runAgents({ ...base, course, cache, client, agents: [alignmentAgent], budgetTokens: 1_000_000 });
    expect(r.findings.map((f) => f.checkId)).toEqual(["assessed-not-taught"]);
    expect(r.skips).toEqual([{ agentId: "alignment", scope: "lesson M1", reason: "turn cap" }]);
  });

  it("warns but keeps its findings when the cache cannot be written", async () => {
    const { course } = await setup();
    const file = path.join(await mkdtemp(path.join(os.tmpdir(), "vorch-")), "not-a-dir");
    await writeFile(file, "", "utf8");
    const cache = new ResultCache(path.join(file, "cache"));
    const client = fakeClient([submitM1, { kind: "end", text: "m1" }, look("M2"), { kind: "end", text: "m2" }]);
    const r = await runAgents({ ...base, course, cache, client, agents: [alignmentAgent], budgetTokens: 10_000 });
    expect(r.findings.map((f) => f.checkId)).toEqual(["assessed-not-taught"]);
    expect(r.skips).toEqual([]);
    expect(r.warnings).toHaveLength(2);
    expect(r.warnings[0]).toContain("cache write failed for alignment lesson M1:");
  });

  it("collects rejections from every run", async () => {
    const { course, cache } = await setup();
    const badQuote: ScriptedTurn = {
      kind: "tools",
      calls: [
        {
          name: "submitFinding",
          input: { checkId: "assessed-not-taught", lessonId: "M1", itemId: "M1.i1", claim: "invented", evidence: [{ itemId: "M1.i1", quote: "words that are not in the stem" }] },
        },
      ],
    };
    const client = fakeClient([badQuote, { kind: "end", text: "m1" }, look("M2"), { kind: "end", text: "m2" }]);
    const r = await runAgents({ ...base, course, cache, client, agents: [alignmentAgent], budgetTokens: 10_000 });
    expect(r.findings).toEqual([]);
    expect(r.rejections.map((x) => x.claim)).toEqual(["invented"]);
    expect(r.toolErrors).toEqual([]);
  });

  it("replays from cache on a second run without calling the client", async () => {
    const { course, cache } = await setup();
    const first = fakeClient([submitM1, { kind: "end", text: "m1" }, look("M2"), { kind: "end", text: "m2" }]);
    await runAgents({ ...base, course, cache, client: first, agents: [alignmentAgent], budgetTokens: 10_000 });
    const second = fakeClient([]);
    const r = await runAgents({ ...base, course, cache, client: second, agents: [alignmentAgent], budgetTokens: 10_000 });
    expect(second.requests).toHaveLength(0);
    expect(r.findings).toHaveLength(1);
    expect(r.cacheHits).toBe(2);
  });

  it("applies an agent's postProcess to the findings of each run before storing them", async () => {
    const { course, cache } = await setup();
    const client = fakeClient([submitM1, { kind: "end", text: "m1" }, look("M2"), { kind: "end", text: "m2" }]);
    const relabel = { ...alignmentAgent, id: "relabel", postProcess: (fs: Finding[]) => fs.map((f) => ({ ...f, message: `PP ${f.message}` })) };
    const r = await runAgents({ ...base, course, cache, client, agents: [relabel], budgetTokens: 10_000 });
    expect(r.findings).toHaveLength(1);
    expect(r.findings[0]!.message.startsWith("PP ")).toBe(true);
  });
});
