import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { MessagesClient } from "../src/agents/runtime/client.js";
import { CONFIG } from "../src/config.js";
import { runVerify } from "../src/verify.js";

const fixtures = fileURLToPath(new URL("../test/fixtures/", import.meta.url));
const demoOutput = path.resolve(CONFIG.outDir, "demo");
const localOnly: MessagesClient = {
  async create() {
    throw new Error("The demo must run without model calls.");
  },
};

const examples = [
  { fixture: "clean-course", expected: "PASS" },
  { fixture: "bad-items", expected: "FAIL" },
] as const;

for (const { fixture, expected } of examples) {
  const outDir = path.join(demoOutput, fixture);
  const report = await runVerify(
    {
      input: path.join(fixtures, fixture),
      outDir,
      cacheDir: path.join(demoOutput, "cache"),
      checks: [],
      budgetTokens: CONFIG.defaultBudgetTokens,
      model: CONFIG.defaultModel,
      effort: CONFIG.defaultEffort,
    },
    localOnly,
  );

  assert.equal(report.verdict, expected, fixture);
  console.log(`${fixture}: ${report.verdict} (${report.counts.blocking} blocking, ${report.counts.advisory} advisory)`);
  console.log(path.join(outDir, "report.md"));
}
