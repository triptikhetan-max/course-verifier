import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { CONFIG, type Effort } from "./config.js";
import { importFolder } from "./importers/folder/index.js";
import { importImscc } from "./importers/imscc/index.js";
import { runDeterministic } from "./checks/deterministic/index.js";
import { alignmentAgent } from "./agents/alignment/index.js";
import { itemsAgent } from "./agents/items/index.js";
import { coverageAgent } from "./agents/coverage/index.js";
import { scienceAgent } from "./agents/science/index.js";
import type { AgentDef } from "./agents/types.js";
import type { MessagesClient } from "./agents/runtime/client.js";
import { ResultCache } from "./agents/runtime/cache.js";
import { runAgents } from "./orchestrator/index.js";
import { buildReport, type Report } from "./report/build.js";
import { renderMarkdown } from "./report/markdown.js";

export const AGENT_FAMILIES: Record<string, AgentDef> = { alignment: alignmentAgent, items: itemsAgent, coverage: coverageAgent, science: scienceAgent };

export type VerifyOptions = {
  input: string;
  outDir: string;
  cacheDir: string;
  checks: string[];
  budgetTokens: number;
  model: string;
  effort: Effort;
  /** How many agent scopes run at once; a test with one scripted client needs 1. */
  concurrency?: number;
};

/** A cartridge is recognised by extension only, case-insensitively; anything else is a folder. */
function isCartridge(input: string): boolean {
  const lower = input.toLowerCase();
  return CONFIG.cartridgeExtensions.some((ext) => lower.endsWith(ext));
}

async function importAny(input: string) {
  return isCartridge(input) ? importImscc(input) : importFolder(input);
}

export async function runVerify(o: VerifyOptions, client: MessagesClient): Promise<Report> {
  const { course, warnings } = await importAny(o.input);
  const deterministic = runDeterministic(course);
  const agents = o.checks.map((name) => {
    const a = AGENT_FAMILIES[name];
    if (!a) throw new Error(`unknown check family ${name}; known: ${Object.keys(AGENT_FAMILIES).join(", ")}`);
    return a;
  });
  const agentRun = await runAgents({
    course,
    agents,
    client,
    cache: new ResultCache(o.cacheDir),
    model: o.model,
    effort: o.effort,
    budgetTokens: o.budgetTokens,
    concurrency: o.concurrency ?? CONFIG.concurrency,
    retries: CONFIG.apiRetries,
    retryBaseMs: CONFIG.retryBaseMs,
  });
  const report = buildReport({
    course,
    findings: [...deterministic, ...agentRun.findings],
    skips: agentRun.skips,
    importerWarnings: warnings,
    usage: agentRun.usage,
    diagnostics: {
      rejections: agentRun.rejections,
      toolErrors: agentRun.toolErrors,
      runWarnings: agentRun.warnings,
      cacheHits: agentRun.cacheHits,
    },
  });
  await mkdir(o.outDir, { recursive: true });
  await writeFile(path.join(o.outDir, "report.json"), JSON.stringify(report, null, 2), "utf8");
  await writeFile(path.join(o.outDir, "report.md"), renderMarkdown(report), "utf8");
  return report;
}
