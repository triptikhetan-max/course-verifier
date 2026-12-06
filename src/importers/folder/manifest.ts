import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { Objective, SourceRef } from "../../model/schema.js";

const ManifestObjective = z.object({ id: z.string().min(1), text: z.string().min(1) });

const ManifestSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  objectives: z.array(ManifestObjective),
  units: z.array(
    z.object({ id: z.string().min(1), title: z.string().min(1), lessons: z.array(z.string().min(1)) }),
  ),
});

export type Manifest = z.infer<typeof ManifestSchema>;

export const MANIFEST_FILE = "manifest.json";
export const WHOLE_FILE = "the whole file";

export type ManifestResult = { manifest: Manifest; objectives: Objective[]; warnings: string[] };

export async function readManifest(dir: string): Promise<ManifestResult> {
  const raw = await readFile(path.join(dir, MANIFEST_FILE), "utf8");
  const parsed = ManifestSchema.safeParse(parseJson(raw, MANIFEST_FILE));
  if (!parsed.success) throw new Error(`${MANIFEST_FILE} invalid: ${parsed.error.message}`);
  const warnings: string[] = [];
  const objectives = parsed.data.objectives.map((o) => {
    const { ref, fellBack } = locate(raw, o.text, MANIFEST_FILE);
    if (fellBack) warnings.push(fallbackWarning(MANIFEST_FILE, `objective ${o.id} text`, WHOLE_FILE));
    return { ...o, sourceRef: ref };
  });
  return { manifest: parsed.data, objectives, warnings };
}

/**
 * Locate `needle` in `raw`, either literally or as the JSON-escaped text a JSON fence or JSON
 * lesson file actually stores. When it is in neither form the ref falls back to `fallback`, or
 * to the whole file when no closer anchor exists.
 */
export function locate(
  raw: string,
  needle: string,
  file: string,
  fallback?: SourceRef,
): { ref: SourceRef; fellBack: boolean } {
  const start = raw.indexOf(needle);
  if (start >= 0) return { ref: { file, start, end: start + needle.length }, fellBack: false };
  const encoded = JSON.stringify(needle).slice(1, -1);
  const encodedStart = raw.indexOf(encoded);
  if (encodedStart >= 0) return { ref: { file, start: encodedStart, end: encodedStart + encoded.length }, fellBack: false };
  return { ref: fallback ?? { file, start: 0, end: raw.length }, fellBack: true };
}

/** The warning both lesson importers emit for a block with no text; `where` names the block. */
export function emptyBlockWarning(file: string, where: string): string {
  return `${file}: empty content block ${where} was skipped`;
}

/** The warning an importer emits when `locate` fell back, so the report can say why. */
export function fallbackWarning(file: string, what: string, covers: string): string {
  return `${file}: could not locate ${what} verbatim; sourceRef covers ${covers}`;
}

export function parseJson(raw: string, file: string): unknown {
  try {
    return JSON.parse(raw) as unknown;
  } catch (err) {
    throw new Error(`${file}: invalid JSON: ${err instanceof Error ? err.message : String(err)}`);
  }
}
