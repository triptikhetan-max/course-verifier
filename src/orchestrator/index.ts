import { createHash } from "node:crypto";
import { CONFIG, type Effort } from "../config.js";
import type { Finding } from "../model/finding.js";
import type { Course } from "../model/schema.js";
import type { MessagesClient } from "../agents/runtime/client.js";
import { runAgentLoop, type LoopResult } from "../agents/runtime/loop.js";
import type { ResultCache } from "../agents/runtime/cache.js";
import { createSink, type Rejection } from "../agents/tools/types.js";
import { describeScope, type AgentDef, type Scope } from "../agents/types.js";
import { runPool } from "./pool.js";

export type Skip = { agentId: string; scope: string; reason: string };
export type Usage = { inputTokens: number; outputTokens: number };

export type OrchestratorOptions = {
  course: Course;
  agents: AgentDef[];
  client: MessagesClient;
  cache: ResultCache;
  model: string;
  effort: Effort;
  budgetTokens: number;
  concurrency: number;
  retries: number;
  retryBaseMs: number;
};

export type OrchestratorResult = {
  findings: Finding[];
  skips: Skip[];
  usage: Usage;
  cacheHits: number;
  /** Trouble the run survived, such as a cache that could not be written. */
  warnings: string[];
  rejections: Rejection[];
  toolErrors: string[];
};

function contentHash(course: Course): string {
  return createHash("sha256").update(JSON.stringify(course)).digest("hex").slice(0, 16);
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export async function runAgents(o: OrchestratorOptions): Promise<OrchestratorResult> {
  const usage: Usage = { inputTokens: 0, outputTokens: 0 };
  const spent = (): number => usage.inputTokens + usage.outputTokens;
  const shouldStop = (): boolean => spent() >= o.budgetTokens;
  const findings: Finding[] = [];
  const skips: Skip[] = [];
  const warnings: string[] = [];
  const rejections: Rejection[] = [];
  const toolErrors: string[] = [];
  let cacheHits = 0;
  const hash = contentHash(o.course);

  async function runOnce(agent: AgentDef, scope: Scope): Promise<LoopResult & { findings: Finding[] }> {
    const ctx = { course: o.course, blind: agent.blind, sink: createSink(), scope, allowedCheckIds: agent.submitCheckIds ?? agent.checkIds };
    const result = await runAgentLoop({
      client: o.client,
      model: o.model,
      effort: o.effort,
      maxTokens: CONFIG.maxTokensPerTurn,
      maxTurns: agent.maxTurns,
      system: agent.system,
      userPrompt: agent.userPrompt(scope),
      tools: agent.tools,
      ctx,
      onUsage: (i, out) => {
        usage.inputTokens += i;
        usage.outputTokens += out;
      },
      shouldStop,
    });
    // The audit trail belongs to the run whether or not the run reached the end.
    rejections.push(...ctx.sink.rejections);
    toolErrors.push(...ctx.sink.toolErrors);
    const findings = agent.postProcess ? agent.postProcess(ctx.sink.findings) : ctx.sink.findings;
    return { ...result, findings };
  }

  async function runWithRetry(agent: AgentDef, scope: Scope): Promise<void> {
    const cached = await o.cache.get(agent.id, agent.promptVersion, scope, hash);
    if (cached) {
      cacheHits += 1;
      findings.push(...cached.findings);
      return;
    }
    let attempt = 0;
    for (;;) {
      const r = await runOnce(agent, scope);
      if (r.status === "error" && r.retryable && attempt < o.retries) {
        attempt += 1;
        await sleep(o.retryBaseMs * 2 ** (attempt - 1));
        continue;
      }
      // Findings already passed the quote gate, so a run that stopped early still contributes
      // what it verified. Only the scope's completeness is in doubt, and the skip records that.
      findings.push(...r.findings);
      if (r.status === "completed") {
        try {
          await o.cache.set(agent.id, agent.promptVersion, scope, hash, { status: r.status, findings: r.findings });
        } catch (err) {
          warnings.push(`cache write failed for ${agent.id} ${describeScope(scope)}: ${err instanceof Error ? err.message : String(err)}`);
        }
        return;
      }
      const reason =
        r.status === "error" ? `error: ${r.error ?? "unknown"}` : r.status === "turn-cap" ? "turn cap" : "budget";
      skips.push({ agentId: agent.id, scope: describeScope(scope), reason });
      return;
    }
  }

  for (const agent of o.agents) {
    const tasks = agent.buildScopes(o.course).map((scope) => () => runWithRetry(agent, scope));
    await runPool(o.concurrency, tasks);
  }
  return { findings, skips, usage, cacheHits, warnings, rejections, toolErrors };
}
