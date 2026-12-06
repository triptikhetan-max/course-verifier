import { describe, expect, it } from "vitest";
import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AGENT_FAMILIES, runVerify } from "../src/verify.js";
import { fakeClient } from "./helpers/fakeClient.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtures = path.join(here, "fixtures");

describe("runVerify", () => {
  it("imports, checks, runs agents, and writes both report files", async () => {
    const out = await mkdtemp(path.join(os.tmpdir(), "vout-"));
    const cacheDir = await mkdtemp(path.join(os.tmpdir(), "vcache-"));
    // Each lesson run reads before it answers: a run that calls no tool is an error, not a pass.
    const look = (lessonId: string) => ({ kind: "tools" as const, calls: [{ name: "getLesson", input: { lessonId } }] });
    const client = fakeClient([look("M1"), { kind: "end", text: "m1" }, look("M2"), { kind: "end", text: "m2" }]);
    const report = await runVerify(
      { input: path.join(fixtures, "misaligned-course"), outDir: out, cacheDir, checks: ["alignment"], budgetTokens: 10_000, model: "fake", effort: "low", concurrency: 1 },
      client,
    );
    expect(report.verdict).toBe("FAIL");
    expect(report.counts.byCheck["course-objective-untaught"]).toBe(1);
    expect((await stat(path.join(out, "report.json"))).isFile()).toBe(true);
    const md = await readFile(path.join(out, "report.md"), "utf8");
    expect(md).toContain("# Verdict: FAIL");
    expect(report.skips).toEqual([]);
    expect(client.requests).toHaveLength(4);
  });

  it("runs only deterministic checks when no agent family is selected", async () => {
    const out = await mkdtemp(path.join(os.tmpdir(), "vout-"));
    const cacheDir = await mkdtemp(path.join(os.tmpdir(), "vcache-"));
    const client = fakeClient([]);
    const report = await runVerify(
      { input: path.join(fixtures, "clean-course"), outDir: out, cacheDir, checks: [], budgetTokens: 10_000, model: "fake", effort: "low" },
      client,
    );
    expect(report.verdict).toBe("PASS");
    expect(client.requests).toHaveLength(0);
  });

  it("verifies a Common Cartridge with deterministic checks only", async () => {
    const { sampleCartridge } = await import("./helpers/cartridge.js");
    const dir = await mkdtemp(path.join(os.tmpdir(), "cc-"));
    const file = path.join(dir, "sample.imscc");
    await writeFile(file, sampleCartridge());
    const out = await mkdtemp(path.join(os.tmpdir(), "vout-"));
    const cacheDir = await mkdtemp(path.join(os.tmpdir(), "vcache-"));
    const report = await runVerify({ input: file, outDir: out, cacheDir, checks: [], budgetTokens: 1, model: "fake", effort: "low" }, fakeClient([]));
    expect(report.verdict).toBe("PASS");
    expect(report.objectivesInferred).toBe(true);
    const md = await readFile(path.join(out, "report.md"), "utf8");
    expect(md).toContain("objectives were inferred");
  });

  it("knows all four families in the spec order", () => {
    expect(Object.keys(AGENT_FAMILIES)).toEqual(["alignment", "items", "coverage", "science"]);
  });

  // The items family builds one scope per lesson, so concurrency 1 keeps them off one another's script.
  it("runs the items family in blind mode end to end with a fake client", async () => {
    const out = await mkdtemp(path.join(os.tmpdir(), "vout-"));
    const cacheDir = await mkdtemp(path.join(os.tmpdir(), "vcache-"));
    const quote = "The subject of a sentence is the noun or pronoun that performs the action.";
    const client = fakeClient([
      { kind: "tools", calls: [{ name: "getLesson", input: { lessonId: "L1" } }] },
      { kind: "tools", calls: [{ name: "proposeAnswer", input: { itemId: "L1.i1", optionId: "A", blockId: "L1.b1", quote, supported: true } }] },
      { kind: "end", text: "done" },
      { kind: "tools", calls: [{ name: "getLesson", input: { lessonId: "L2" } }] },
      { kind: "end", text: "No findings submitted" },
    ]);
    const report = await runVerify(
      { input: path.join(fixtures, "clean-course"), outDir: out, cacheDir, checks: ["items"], budgetTokens: 10_000, model: "fake", effort: "low", concurrency: 1 },
      client,
    );
    expect(report.counts.byCheck["key-not-recoverable"]).toBe(1);
    expect(report.verdict).toBe("PASS WITH ADVISORIES");
    for (const req of client.requests) expect(JSON.stringify(req.messages)).not.toContain("keyId");
  });
});
