import type Anthropic from "@anthropic-ai/sdk";
import type { Effort } from "../../config.js";
import type { AnyTool, ToolContext } from "../tools/types.js";
import type { MessagesClient } from "./client.js";

export type LoopStatus = "completed" | "turn-cap" | "budget" | "error";

export type LoopOptions = {
  client: MessagesClient;
  model: string;
  effort: Effort;
  maxTokens: number;
  maxTurns: number;
  system: string;
  userPrompt: string;
  tools: AnyTool[];
  ctx: ToolContext;
  onUsage: (inputTokens: number, outputTokens: number) => void;
  shouldStop: () => boolean;
};

/**
 * `retryable` says whether running the same scope again could plausibly do better. A network or
 * API failure could; a truncation, a refusal, a turn cap or an exhausted budget would just burn
 * the same tokens twice.
 */
export type LoopResult = { status: LoopStatus; turns: number; retryable: boolean; error?: string };

function toApiTool(tool: AnyTool): Anthropic.Tool {
  const { $schema: _drop, ...schema } = tool.jsonSchema;
  return {
    name: tool.name,
    description: tool.description,
    strict: true,
    input_schema: { ...schema, type: "object" } as Anthropic.Tool.InputSchema,
  };
}

/** A stop reason that means the turn was cut off mid-thought, so its content cannot be trusted. */
const TRUNCATING_STOP_REASONS: readonly Anthropic.StopReason[] = ["max_tokens", "model_context_window_exceeded"];

function runTool(tools: AnyTool[], block: Anthropic.ToolUseBlock, ctx: ToolContext): Anthropic.ToolResultBlockParam {
  const tool = tools.find((t) => t.name === block.name);
  const base = { type: "tool_result" as const, tool_use_id: block.id };
  if (!tool) return { ...base, is_error: true, content: `unknown tool ${block.name}` };
  let outcome;
  try {
    outcome = tool.run(block.input, ctx);
  } catch (err) {
    // A handler that throws is a bug in our code, not the model's fault: tell the model so it can
    // move on, and record it so the run can be diagnosed afterwards.
    const message = `tool ${block.name} threw: ${err instanceof Error ? err.message : String(err)}`;
    ctx.sink.toolErrors.push(message);
    return { ...base, is_error: true, content: message };
  }
  return outcome.ok ? { ...base, content: outcome.content } : { ...base, is_error: true, content: outcome.error };
}

export async function runAgentLoop(o: LoopOptions): Promise<LoopResult> {
  const apiTools = o.tools.map(toApiTool);
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: o.userPrompt }];
  let turns = 0;
  let usedTool = false;
  while (turns < o.maxTurns) {
    if (o.shouldStop()) return { status: "budget", turns, retryable: false };
    let response: Anthropic.Message;
    try {
      response = await o.client.create({
        model: o.model,
        max_tokens: o.maxTokens,
        system: o.system,
        tools: apiTools,
        messages,
        thinking: { type: "adaptive" },
        output_config: { effort: o.effort },
      });
    } catch (err) {
      return { status: "error", turns, retryable: true, error: err instanceof Error ? err.message : String(err) };
    }
    turns += 1;
    o.onUsage(response.usage.input_tokens, response.usage.output_tokens);
    if (response.stop_reason !== null && TRUNCATING_STOP_REASONS.includes(response.stop_reason)) {
      return { status: "error", turns, retryable: false, error: `truncated: ${response.stop_reason}` };
    }
    if (response.stop_reason === "refusal") return { status: "error", turns, retryable: false, error: "model refused" };
    messages.push({ role: "assistant", content: response.content });
    const uses = response.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
    if (uses.length === 0) {
      // A run that answered without ever reading the course looked at nothing, so its silence is
      // not evidence that the scope is clean. Retrying would not help: the prompt is the problem.
      if (!usedTool) return { status: "error", turns, retryable: false, error: "completed without calling any tool" };
      return { status: "completed", turns, retryable: false };
    }
    usedTool = true;
    messages.push({ role: "user", content: uses.map((u) => runTool(o.tools, u, o.ctx)) });
  }
  return { status: "turn-cap", turns, retryable: false };
}
