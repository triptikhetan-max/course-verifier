import { describe, expect, it } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { importFolder } from "../../src/importers/folder/index.js";
import { defineTool, ok, type ToolDef } from "../../src/agents/tools/types.js";
import { runAgentLoop } from "../../src/agents/runtime/loop.js";
import { fakeClient } from "../helpers/fakeClient.js";
import { makeCtx } from "../helpers/ctx.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtures = path.join(here, "..", "fixtures");

const echo: ToolDef<{ text: string }> = {
  name: "echo",
  description: "echo",
  schema: z.strictObject({ text: z.string() }),
  handler: ({ text }) => ok({ echoed: text }),
};

const boom: ToolDef<Record<string, never>> = {
  name: "boom",
  description: "always throws",
  schema: z.strictObject({}),
  handler: () => {
    throw new Error("handler exploded");
  },
};

async function baseOptions() {
  const { course } = await importFolder(path.join(fixtures, "clean-course"));
  return {
    model: "fake",
    effort: "low" as const,
    maxTokens: 1000,
    maxTurns: 3,
    system: "sys",
    userPrompt: "go",
    tools: [defineTool(echo), defineTool(boom)],
    ctx: makeCtx(course),
  };
}

describe("runAgentLoop", () => {
  it("completes when the model ends its turn, feeding tool results back", async () => {
    const client = fakeClient([
      { kind: "tools", calls: [{ name: "echo", input: { text: "hi" } }] },
      { kind: "end", text: "done" },
    ]);
    const usage: number[] = [];
    const result = await runAgentLoop({ ...(await baseOptions()), client, onUsage: (i, o) => usage.push(i + o), shouldStop: () => false });
    expect(result.status).toBe("completed");
    expect(result.turns).toBe(2);
    expect(usage).toEqual([150, 150]);
    const second = client.requests[1]!;
    const last = second.messages[second.messages.length - 1]!;
    expect(last.role).toBe("user");
    expect(JSON.stringify(last.content)).toContain("echoed");
  });

  it("returns a tool error to the model when input fails validation", async () => {
    const client = fakeClient([
      { kind: "tools", calls: [{ name: "echo", input: { wrong: 1 } }] },
      { kind: "end", text: "ok" },
    ]);
    const result = await runAgentLoop({ ...(await baseOptions()), client, onUsage: () => {}, shouldStop: () => false });
    expect(result.status).toBe("completed");
    const content = JSON.stringify(client.requests[1]!.messages.at(-1)!.content);
    expect(content).toContain("is_error");
  });

  it("returns an error for an unknown tool name", async () => {
    const client = fakeClient([
      { kind: "tools", calls: [{ name: "nope", input: {} }] },
      { kind: "end", text: "ok" },
    ]);
    await runAgentLoop({ ...(await baseOptions()), client, onUsage: () => {}, shouldStop: () => false });
    expect(JSON.stringify(client.requests[1]!.messages.at(-1)!.content)).toContain("unknown tool");
  });

  it("stops at the turn cap", async () => {
    const client = fakeClient(Array.from({ length: 5 }, () => ({ kind: "tools" as const, calls: [{ name: "echo", input: { text: "x" } }] })));
    const result = await runAgentLoop({ ...(await baseOptions()), client, onUsage: () => {}, shouldStop: () => false });
    expect(result.status).toBe("turn-cap");
    expect(result.turns).toBe(3);
  });

  it("stops before a turn when shouldStop says the budget is gone", async () => {
    const client = fakeClient([{ kind: "end", text: "never" }]);
    const result = await runAgentLoop({ ...(await baseOptions()), client, onUsage: () => {}, shouldStop: () => true });
    expect(result.status).toBe("budget");
    expect(client.requests).toHaveLength(0);
  });

  it("reports an API error as status error", async () => {
    const client = fakeClient([{ kind: "throw", error: new Error("boom") }]);
    const result = await runAgentLoop({ ...(await baseOptions()), client, onUsage: () => {}, shouldStop: () => false });
    expect(result.status).toBe("error");
    expect(result.error).toBe("boom");
    expect(result.retryable).toBe(true);
  });

  it("treats a truncated turn as an error that must not be retried", async () => {
    const client = fakeClient([{ kind: "stop", stopReason: "max_tokens", text: "half a th" }]);
    const result = await runAgentLoop({ ...(await baseOptions()), client, onUsage: () => {}, shouldStop: () => false });
    expect(result.status).toBe("error");
    expect(result.error?.startsWith("truncated")).toBe(true);
    expect(result.retryable).toBe(false);
  });

  it("treats a text-only reply that never called a tool as an error", async () => {
    const client = fakeClient([{ kind: "end", text: "No findings submitted" }]);
    const result = await runAgentLoop({ ...(await baseOptions()), client, onUsage: () => {}, shouldStop: () => false });
    expect(result).toEqual({ status: "error", turns: 1, retryable: false, error: "completed without calling any tool" });
  });

  it("feeds tool results back when a turn mixes text with tool calls", async () => {
    const client = fakeClient([
      { kind: "mixed", text: "let me look", calls: [{ name: "echo", input: { text: "hi" } }] },
      { kind: "end", text: "done" },
    ]);
    const result = await runAgentLoop({ ...(await baseOptions()), client, onUsage: () => {}, shouldStop: () => false });
    expect(result.status).toBe("completed");
    expect(result.turns).toBe(2);
    expect(JSON.stringify(client.requests[1]!.messages.at(-1)!.content)).toContain("echoed");
  });

  it("turns a throwing handler into a tool error and keeps going", async () => {
    const options = await baseOptions();
    const client = fakeClient([
      { kind: "tools", calls: [{ name: "boom", input: {} }] },
      { kind: "end", text: "ok" },
    ]);
    const result = await runAgentLoop({ ...options, client, onUsage: () => {}, shouldStop: () => false });
    expect(result.status).toBe("completed");
    const content = JSON.stringify(client.requests[1]!.messages.at(-1)!.content);
    expect(content).toContain("is_error");
    expect(content).toContain("tool boom threw: handler exploded");
    expect(options.ctx.sink.toolErrors).toEqual(["tool boom threw: handler exploded"]);
  });

  it("sends tools as strict JSON schemas", async () => {
    const client = fakeClient([{ kind: "end", text: "x" }]);
    await runAgentLoop({ ...(await baseOptions()), client, onUsage: () => {}, shouldStop: () => false });
    const tools = client.requests[0]!.tools as Anthropic.Tool[];
    expect(tools[0]!.name).toBe("echo");
    expect(JSON.stringify(tools[0])).toContain('"additionalProperties":false');
  });
});
