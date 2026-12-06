import { describe, expect, it } from "vitest";
import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { CONFIG } from "../../src/config.js";
import { loadRubric, rubricPathFromRepo } from "../../src/agents/science/rubric.js";

describe("rubric", () => {
  it("loads the shipped rubric with unique keys and a threshold inside 1..3", async () => {
    const r = await loadRubric(rubricPathFromRepo(CONFIG.rubricPath));
    expect(r.keys.length).toBeGreaterThanOrEqual(4);
    expect(new Set(r.keys.map((k) => k.id)).size).toBe(r.keys.length);
    expect(r.failBelow).toBeGreaterThanOrEqual(1);
    expect(r.failBelow).toBeLessThanOrEqual(3);
    expect(r.keys.some((k) => k.counting)).toBe(true);
    for (const k of r.keys) expect(k.question.length).toBeGreaterThan(20);
  });

  it("rejects a rubric with a duplicate key", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "rubric-"));
    const file = path.join(dir, "bad.json");
    await writeFile(file, JSON.stringify({ version: 1, failBelow: 2, keys: [{ id: "a", question: "q".repeat(30), counting: false }, { id: "a", question: "q".repeat(30), counting: true }] }));
    await expect(loadRubric(file)).rejects.toThrow("duplicate");
  });
});
