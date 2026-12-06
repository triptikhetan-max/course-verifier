import { parseArgs } from "node:util";
import { readEnvConfig } from "../src/config.js";
import { realClient } from "../src/agents/runtime/client.js";
import { generateCourse } from "./lib/generate.js";
import { OUTLINE, lessonsInOrder } from "./lib/outline.js";

const USAGE = [
  "usage: pnpm generate-course <out-dir> [--lessons N]",
  "  Writes our own course from scripts/lib/outline.ts. --lessons keeps only the first N lessons in outline order.",
  "  Env: ANTHROPIC_API_KEY (or an ant auth profile), VERIFIER_MODEL.",
  "  Exit codes: 0 all lessons written, 1 bad arguments or crash, 2 some lessons skipped, see warnings.",
].join("\n");

function firstN(n: number) {
  const keep = new Set(lessonsInOrder(OUTLINE).slice(0, n).map((l) => l.id));
  return { ...OUTLINE, units: OUTLINE.units.map((u) => ({ ...u, lessons: u.lessons.filter((l) => keep.has(l.id)) })).filter((u) => u.lessons.length > 0) };
}

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { lessons: { type: "string" }, help: { type: "boolean", default: false } } });
  const outDir = positionals[0];
  if (values.help || !outDir) {
    console.log(USAGE);
    process.exitCode = values.help ? 0 : 1;
    return;
  }
  const total = lessonsInOrder(OUTLINE).length;
  const n = values.lessons === undefined ? total : Number(values.lessons);
  if (!Number.isInteger(n) || n < 1 || n > total) throw new Error(`--lessons must be an integer from 1 to ${total}`);
  const summary = await generateCourse({ client: realClient(), outline: firstN(n), outDir, model: readEnvConfig(process.env).model });
  console.log(`Wrote ${summary.lessons} lesson(s), ${summary.items} item(s) to ${outDir}`);
  for (const w of summary.warnings) console.log(`warning: ${w}`);
  if (summary.warnings.length > 0) process.exitCode = 2;
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
});
