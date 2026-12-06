import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

export const RubricKeySchema = z.object({
  id: z.string().min(1),
  question: z.string().min(1),
  /** Counting-style keys are unreliable for a language model; their findings carry low confidence. */
  counting: z.boolean(),
});

export const RubricSchema = z.object({
  version: z.number().int(),
  /** A score below this is a finding. */
  failBelow: z.number().int().min(1).max(3),
  keys: z.array(RubricKeySchema).min(1),
});

export type Rubric = z.infer<typeof RubricSchema>;
export type RubricKey = z.infer<typeof RubricKeySchema>;

const HASH_HEX_DIGITS = 6;

export async function loadRubric(file: string): Promise<Rubric> {
  const parsed = RubricSchema.safeParse(JSON.parse(await readFile(file, "utf8")));
  if (!parsed.success) throw new Error(`${file}: invalid rubric: ${parsed.error.message}`);
  const seen = new Set<string>();
  for (const k of parsed.data.keys) {
    if (seen.has(k.id)) throw new Error(`${file}: duplicate rubric key ${k.id}`);
    seen.add(k.id);
  }
  return parsed.data;
}

/**
 * Resolve a repo-relative path: a rubric under the current working directory wins, so a caller can
 * ship its own; otherwise the copy that sits beside this module, so it works from any cwd.
 */
export function rubricPathFromRepo(rel: string): string {
  const fromCwd = path.resolve(process.cwd(), rel);
  if (existsSync(fromCwd)) return fromCwd;
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, "..", "..", "..", rel);
}

/**
 * A small integer standing for the rubric's scoring content. The keys and the threshold are what
 * reach the model and the tool, so a change to either has to invalidate cached runs.
 */
export function rubricHash(rubric: Rubric): number {
  const canonical = JSON.stringify({
    failBelow: rubric.failBelow,
    keys: rubric.keys.map((k) => ({ id: k.id, question: k.question, counting: k.counting })),
  });
  return parseInt(createHash("sha256").update(canonical).digest("hex").slice(0, HASH_HEX_DIGITS), 16);
}
