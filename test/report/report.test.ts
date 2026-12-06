import { describe, expect, it } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { importFolder } from "../../src/importers/folder/index.js";
import { runDeterministic } from "../../src/checks/deterministic/index.js";
import { buildReport, exitCodeFor, type Diagnostics, type ReportInput } from "../../src/report/build.js";
import { renderMarkdown } from "../../src/report/markdown.js";
import type { Finding } from "../../src/model/finding.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtures = path.join(here, "..", "fixtures");

const NO_DIAGNOSTICS: Diagnostics = { rejections: [], toolErrors: [], runWarnings: [], cacheHits: 0 };

const EMPTY = { findings: [], skips: [], importerWarnings: [], usage: { inputTokens: 0, outputTokens: 0 }, diagnostics: NO_DIAGNOSTICS } satisfies Omit<ReportInput, "course">;

describe("report", () => {
  it("is PASS with no findings", async () => {
    const { course } = await importFolder(path.join(fixtures, "clean-course"));
    const r = buildReport({ ...EMPTY, course });
    expect(r.verdict).toBe("PASS");
    expect(r.counts.blocking).toBe(0);
    expect(renderMarkdown(r)).toContain("# Verdict: PASS");
  });

  it("is FAIL with a blocking finding and groups by lesson", async () => {
    const { course } = await importFolder(path.join(fixtures, "bad-items"));
    const findings = runDeterministic(course);
    const r = buildReport({ ...EMPTY, course, findings, skips: [{ agentId: "alignment", scope: "lesson B1", reason: "budget" }], importerWarnings: ["w1"], usage: { inputTokens: 10, outputTokens: 5 } });
    expect(r.verdict).toBe("FAIL");
    expect(r.lessons.map((l) => l.lessonId)).toEqual(["B1"]);
    expect(r.lessons[0]!.findings.length).toBe(findings.length);
    const md = renderMarkdown(r);
    expect(md).toContain("# Verdict: FAIL");
    expect(md).toContain("## Lesson B1");
    expect(md).toContain("item-clue-leak");
    expect(md).toContain("lessons/B1.md");
    expect(md).toContain("Skipped");
    expect(md).toContain("budget");
    expect(md).toContain("w1");
  });

  it("is PASS WITH ADVISORIES when only advisories exist", async () => {
    const { course } = await importFolder(path.join(fixtures, "clean-course"));
    const advisory: Finding = { checkId: "taught-not-assessed" as const, severity: "advisory" as const, confidence: "high" as const, lessonId: "L1", message: "m", evidence: [] };
    const r = buildReport({ ...EMPTY, course, findings: [advisory] });
    expect(r.verdict).toBe("PASS WITH ADVISORIES");
  });

  it("is INCOMPLETE when a scope was skipped and nothing was found", async () => {
    const { course } = await importFolder(path.join(fixtures, "clean-course"));
    const r = buildReport({ ...EMPTY, course, skips: [{ agentId: "alignment", scope: "lesson L1", reason: "turn cap" }] });
    expect(r.verdict).toBe("INCOMPLETE");
    expect(renderMarkdown(r)).toContain("1 scope(s) were not checked; see Skipped below.");
  });

  it("is FAIL when a blocking finding and a skip both exist", async () => {
    const { course } = await importFolder(path.join(fixtures, "bad-items"));
    const r = buildReport({ ...EMPTY, course, findings: runDeterministic(course), skips: [{ agentId: "alignment", scope: "lesson B1", reason: "turn cap" }] });
    expect(r.verdict).toBe("FAIL");
  });

  it("names the item the finding is about", async () => {
    const { course } = await importFolder(path.join(fixtures, "bad-items"));
    const md = renderMarkdown(buildReport({ ...EMPTY, course, findings: runDeterministic(course) }));
    expect(md).toContain("**item-clue-leak** on B1.i2 (blocking, high confidence)");
  });

  it("groups a lesson's findings by check, in order of first appearance", async () => {
    const { course } = await importFolder(path.join(fixtures, "clean-course"));
    const at = (checkId: Finding["checkId"], itemId: string): Finding => ({ checkId, severity: "advisory", confidence: "high", lessonId: "L1", itemId, message: checkId, evidence: [] });
    const findings = [at("taught-not-assessed", "a"), at("item-no-objective", "b"), at("taught-not-assessed", "c")];
    const md = renderMarkdown(buildReport({ ...EMPTY, course, findings }));
    const order = [...md.matchAll(/^- \*\*([a-z-]+)\*\* on ([a-z])/gm)].map((m) => `${m[1]!}:${m[2]!}`);
    expect(order).toEqual(["taught-not-assessed:a", "taught-not-assessed:c", "item-no-objective:b"]);
  });

  it("renders a diagnostics section with rejections", async () => {
    const { course } = await importFolder(path.join(fixtures, "clean-course"));
    const diagnostics: Diagnostics = {
      rejections: [{ checkId: "stated-not-taught", claim: "O1 never taught", reason: "quote not found verbatim", dropped: true }],
      toolErrors: ["tool getLesson threw: nope"],
      runWarnings: ["cache write failed for alignment lesson L1: EACCES"],
      cacheHits: 2,
    };
    const md = renderMarkdown(buildReport({ ...EMPTY, course, diagnostics }));
    expect(md).toContain("## Diagnostics");
    expect(md).toContain("Cache hits: 2");
    expect(md).toContain('- stated-not-taught "O1 never taught": quote not found verbatim (dropped)');
    expect(md).toContain("tool getLesson threw: nope");
    expect(md).toContain("cache write failed for alignment lesson L1: EACCES");
  });

  it("omits the diagnostics section when there is nothing to report", async () => {
    const { course } = await importFolder(path.join(fixtures, "clean-course"));
    expect(renderMarkdown(buildReport({ ...EMPTY, course }))).not.toContain("## Diagnostics");
  });

  it("exits 2 only for a verdict that did not clear the gate", () => {
    expect(exitCodeFor("FAIL")).toBe(2);
    expect(exitCodeFor("INCOMPLETE")).toBe(2);
    expect(exitCodeFor("PASS WITH ADVISORIES")).toBe(0);
    expect(exitCodeFor("PASS")).toBe(0);
  });

  it("states inferred objectives at the top", async () => {
    const { course } = await importFolder(path.join(fixtures, "clean-course"));
    const r = buildReport({ ...EMPTY, course: { ...course, objectivesInferred: true } });
    expect(renderMarkdown(r)).toContain("objectives were inferred");
  });
});
