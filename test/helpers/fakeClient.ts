import type Anthropic from "@anthropic-ai/sdk";
import type { MessagesClient } from "../../src/agents/runtime/client.js";

export type ScriptedCall = { name: string; input: unknown };

export type ScriptedTurn =
  | { kind: "tools"; calls: ScriptedCall[] }
  | { kind: "mixed"; text: string; calls: ScriptedCall[] }
  | { kind: "end"; text: string }
  | { kind: "stop"; stopReason: Anthropic.Message["stop_reason"]; text: string }
  | { kind: "throw"; error: Error };

let counter = 0;

function message(content: Anthropic.ContentBlock[], stopReason: Anthropic.Message["stop_reason"]): Anthropic.Message {
  const partial = {
    id: `msg_${++counter}`,
    type: "message",
    role: "assistant",
    model: "fake",
    content,
    stop_reason: stopReason,
    stop_sequence: null,
    usage: { input_tokens: 100, output_tokens: 50 },
  };
  return partial as unknown as Anthropic.Message;
}

function textBlock(text: string): Anthropic.ContentBlock {
  return { type: "text", text, citations: null };
}

function toolBlocks(calls: ScriptedCall[], turn: number): Anthropic.ContentBlock[] {
  return calls.map((c, n) => ({
    type: "tool_use",
    id: `tu_${turn}_${n}`,
    caller: { type: "direct" },
    name: c.name,
    input: c.input,
  }));
}

/** A MessagesClient that replays a fixed script of turns and records every request. */
export function fakeClient(script: ScriptedTurn[]): MessagesClient & { requests: Anthropic.MessageCreateParamsNonStreaming[] } {
  const requests: Anthropic.MessageCreateParamsNonStreaming[] = [];
  let i = 0;
  return {
    requests,
    async create(params) {
      // Snapshot: the loop keeps appending to the same messages array after the call.
      requests.push({ ...params, messages: [...params.messages] });
      const turn = script[i++];
      if (!turn) throw new Error("fake script exhausted");
      if (turn.kind === "throw") throw turn.error;
      if (turn.kind === "end") return message([textBlock(turn.text)], "end_turn");
      if (turn.kind === "stop") return message([textBlock(turn.text)], turn.stopReason);
      if (turn.kind === "mixed") return message([textBlock(turn.text), ...toolBlocks(turn.calls, i)], "tool_use");
      return message(toolBlocks(turn.calls, i), "tool_use");
    },
  };
}
