import { z } from "zod";
import type { CheckId } from "../../model/checks.js";
import type { Finding } from "../../model/finding.js";
import type { Course } from "../../model/schema.js";
import type { Scope } from "../scope.js";

export type Rejection = { checkId: string; claim: string; reason: string; dropped: boolean };

export type FindingSink = {
  findings: Finding[];
  rejections: Rejection[];
  toolErrors: string[];
  /** itemId -> optionId proposed by a blind solver; one proposal per item per run. */
  proposals: Record<string, string>;
  /** Normalised concepts already reported by submitAssumedConcept; one per concept per run. */
  submittedConcepts: string[];
  /** rubric keys already scored in this run; one score per key. */
  scoredRubricKeys: string[];
};

export function createSink(): FindingSink {
  return { findings: [], rejections: [], toolErrors: [], proposals: {}, submittedConcepts: [], scoredRubricKeys: [] };
}

export type ToolContext = {
  course: Course;
  blind: boolean;
  sink: FindingSink;
  /** The slice of the course this run may speak about. */
  scope: Scope;
  /** The check family this run may submit under. */
  allowedCheckIds: readonly CheckId[];
};

export type ToolOutcome = { ok: true; content: string } | { ok: false; error: string };

export type ToolDef<I = unknown> = {
  name: string;
  description: string;
  schema: z.ZodType<I>;
  handler: (input: I, ctx: ToolContext) => ToolOutcome;
};

/**
 * A tool with its input type sealed in: the schema is already serialised and parsing happens
 * inside `run`, so collections of differently typed tools need no casts.
 */
export type AnyTool = {
  name: string;
  description: string;
  jsonSchema: Record<string, unknown>;
  run: (input: unknown, ctx: ToolContext) => ToolOutcome;
};

export function defineTool<I>(def: ToolDef<I>): AnyTool {
  return {
    name: def.name,
    description: def.description,
    jsonSchema: z.toJSONSchema(def.schema) as Record<string, unknown>,
    run: (input, ctx) => {
      const p = def.schema.safeParse(input);
      return p.success ? def.handler(p.data, ctx) : fail(`invalid input for ${def.name}: ${p.error.message}`);
    },
  };
}

export function ok(value: unknown): ToolOutcome {
  return { ok: true, content: JSON.stringify(value) };
}

export function fail(error: string): ToolOutcome {
  return { ok: false, error };
}
