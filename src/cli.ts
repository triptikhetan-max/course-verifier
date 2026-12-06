import { parseArgs } from "node:util";
import { CONFIG, readEnvConfig } from "./config.js";
import { realClient } from "./agents/runtime/client.js";
import { exitCodeFor } from "./report/build.js";
import { AGENT_FAMILIES, runVerify } from "./verify.js";

const USAGE = `usage: pnpm verify <course-folder | course.imscc> [--checks alignment,items,coverage,science] [--out dir] [--budget tokens] [--cache dir]

Families: ${Object.keys(AGENT_FAMILIES).join(", ")}. Deterministic checks always run; --checks "" runs only those.
--budget is a stopping floor checked once per turn, not a hard ceiling: no new turn starts after
the total tokens spent reach it, so the turn already in flight can carry the run past it.
Env: ANTHROPIC_API_KEY (or an ant auth profile), VERIFIER_MODEL, VERIFIER_EFFORT.

Exit codes: 0 PASS or PASS WITH ADVISORIES, 2 FAIL or INCOMPLETE, 1 bad arguments or a crash.`;

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      checks: { type: "string", default: Object.keys(AGENT_FAMILIES).join(",") },
      out: { type: "string", default: CONFIG.outDir },
      budget: { type: "string", default: String(CONFIG.defaultBudgetTokens) },
      cache: { type: "string", default: CONFIG.cacheDir },
      help: { type: "boolean", default: false },
    },
  });
  const input = positionals[0];
  if (values.help || !input) {
    console.log(USAGE);
    process.exitCode = input ? 0 : 1;
    return;
  }
  const budgetTokens = Number(values.budget);
  if (!Number.isFinite(budgetTokens) || budgetTokens <= 0) throw new Error(`--budget must be a positive number, got ${values.budget}`);
  const env = readEnvConfig(process.env);
  const checks = values.checks.split(",").map((s) => s.trim()).filter((s) => s !== "");
  const report = await runVerify(
    { input, outDir: values.out, cacheDir: values.cache, checks, budgetTokens, model: env.model, effort: env.effort },
    realClient(),
  );
  const hits = report.diagnostics.cacheHits;
  const cached = hits > 0 ? ` ${hits} cache hit(s).` : "";
  console.log(`${report.verdict}: ${report.counts.blocking} blocking, ${report.counts.advisory} advisory.${cached} Report in ${values.out}/`);
  if (report.skips.length > 0) console.log(`${report.skips.length} agent run(s) skipped; see report.md`);
  process.exitCode = exitCodeFor(report.verdict);
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
});
