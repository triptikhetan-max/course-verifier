import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { CONFIG } from "../../src/config.js";
import { ContentKindSchema } from "../../src/model/schema.js";
import type { MessagesClient } from "../../src/agents/runtime/client.js";
import type { CourseOutline, LessonOutline } from "./outline.js";

export const LESSON_TOOL_NAME = "writeLesson";

const OPTION_IDS = ["A", "B", "C", "D"] as const;

const OptionInput = z.strictObject({ id: z.enum(OPTION_IDS), text: z.string() });

/**
 * The shape stays free of string and array constraints so the serialised tool schema remains
 * strict-safe; everything the API cannot express is enforced by the refinement below instead.
 */
const LessonInput = z
  .strictObject({
    content: z.array(z.strictObject({ kind: ContentKindSchema, text: z.string() })).describe("Two to four blocks that teach the objective: at least one explanation and one worked example."),
    items: z
      .array(
        z.strictObject({
          stem: z.string().describe("The full question, including any short passage it needs. Do not include the answer."),
          options: z.array(OptionInput).describe("Exactly four options with ids A to D."),
          keyId: z.enum(OPTION_IDS).describe("The id of the correct option."),
          rationale: z.string().describe("Why the key is right and each distractor is wrong."),
        }),
      )
      .describe("One item per item angle you were given, in the same order."),
  })
  .superRefine((lesson, ctx) => {
    if (lesson.content.length === 0) ctx.addIssue({ code: "custom", message: "content has no blocks", path: ["content"] });
    lesson.items.forEach((item, i) => {
      const ids = item.options.map((o) => o.id);
      if (ids.length !== OPTION_IDS.length) ctx.addIssue({ code: "custom", message: `item ${i + 1} has ${ids.length} options, expected ${OPTION_IDS.length}`, path: ["items", i, "options"] });
      if (new Set(ids).size !== ids.length) ctx.addIssue({ code: "custom", message: `item ${i + 1} reuses an option id`, path: ["items", i, "options"] });
      if (!ids.includes(item.keyId)) ctx.addIssue({ code: "custom", message: `item ${i + 1} keyId ${item.keyId} names no option`, path: ["items", i, "keyId"] });
    });
  });

type LessonInputType = z.infer<typeof LessonInput>;

const SYSTEM = `You write one lesson of a self-paced reading and writing course for students preparing for a standardised college-entrance test. Write original prose and original items; do not reproduce any published test question.

Teach the objective with two to four content blocks: state the rule or strategy plainly, then show one worked example. Then write one four-option multiple-choice item per item angle, each answerable from the blocks you wrote, each with exactly one defensible key and three plausible distractors.

Return the lesson by calling the writeLesson tool once. Do not reply in plain text.`;

function userPrompt(o: LessonOutline, unitTitle: string): string {
  return [
    `Unit: ${unitTitle}`,
    `Lesson topic: ${o.topic}`,
    `Objective: ${o.objective}`,
    `Item angles (one item each, in order): ${o.itemAngles.map((a, i) => `${i + 1}. ${a}`).join("; ")}`,
  ].join("\n");
}

function lessonTool(): Anthropic.Tool {
  const { $schema: _drop, ...schema } = z.toJSONSchema(LessonInput) as Record<string, unknown>;
  return {
    name: LESSON_TOOL_NAME,
    description: "Write the finished lesson: its content blocks and its assessment items.",
    strict: true,
    input_schema: { ...schema, type: "object" } as Anthropic.Tool.InputSchema,
  };
}

/** The folder-format lesson file: the outline supplies ids and objective, the model supplies the rest. */
function lessonFile(o: LessonOutline, input: LessonInputType) {
  const objectiveId = `${o.id}.obj`;
  return {
    id: o.id,
    title: o.topic,
    objectives: [{ id: objectiveId, text: o.objective }],
    prerequisites: o.prerequisites.map((p) => `${p}.obj`),
    content: input.content,
    items: input.items.map((it, i) => ({ id: `${o.id}.i${i + 1}`, stem: it.stem, options: it.options, keyId: it.keyId, objectiveIds: [objectiveId], rationale: it.rationale })),
  };
}

export type GenerateOptions = {
  client: MessagesClient;
  outline: CourseOutline;
  outDir: string;
  model: string;
  retries?: number;
  retryBaseMs?: number;
};
export type GenerateSummary = { lessons: number; items: number; warnings: string[] };

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** One lesson request. A returned string is the warning that explains why there is no lesson. */
async function askForLesson(client: MessagesClient, model: string, o: LessonOutline, unitTitle: string): Promise<LessonInputType | string> {
  const response = await client.create({
    model,
    max_tokens: CONFIG.generatorMaxTokens,
    system: SYSTEM,
    tools: [lessonTool()],
    messages: [{ role: "user", content: userPrompt(o, unitTitle) }],
    thinking: { type: "adaptive" },
    output_config: { effort: CONFIG.generatorEffort },
  });
  // Named before the generic no-tool-call message, which would otherwise hide the real cause.
  if (response.stop_reason === "max_tokens") return `${o.id}: truncated (max_tokens); raise generatorMaxTokens`;
  if (response.stop_reason === "refusal") return `${o.id}: model refused`;
  const use = response.content.find((b): b is Anthropic.ToolUseBlock => b.type === "tool_use" && b.name === LESSON_TOOL_NAME);
  if (!use) return `${o.id}: model returned no ${LESSON_TOOL_NAME} call (stop_reason ${response.stop_reason ?? "none"})`;
  const parsed = LessonInput.safeParse(use.input);
  if (!parsed.success) return `${o.id}: invalid lesson from model: ${parsed.error.message}`;
  if (parsed.data.items.length !== o.itemAngles.length) return `${o.id}: expected ${o.itemAngles.length} items, got ${parsed.data.items.length}`;
  return parsed.data;
}

/** A thrown request is transport trouble, so it is worth retrying; a warning string is not. */
async function askWithRetry(g: GenerateOptions, o: LessonOutline, unitTitle: string): Promise<LessonInputType | string> {
  const retries = g.retries ?? CONFIG.apiRetries;
  const retryBaseMs = g.retryBaseMs ?? CONFIG.retryBaseMs;
  let attempt = 0;
  for (;;) {
    try {
      return await askForLesson(g.client, g.model, o, unitTitle);
    } catch (err) {
      if (attempt < retries) {
        attempt += 1;
        await sleep(retryBaseMs * 2 ** (attempt - 1));
        continue;
      }
      return `${o.id}: API error after ${attempt + 1} attempts: ${err instanceof Error ? err.message : String(err)}`;
    }
  }
}

export async function generateCourse(g: GenerateOptions): Promise<GenerateSummary> {
  const warnings: string[] = [];
  const written = new Set<string>();
  let lessons = 0;
  let items = 0;
  await mkdir(path.join(g.outDir, "lessons"), { recursive: true });
  const units: Array<{ id: string; title: string; lessons: string[] }> = [];
  for (const unit of g.outline.units) {
    const files: string[] = [];
    for (const o of unit.lessons) {
      // A lesson whose prerequisite was never written would name an objective id that does not
      // exist, and then the whole folder stops importing. Skipping keeps the rest usable.
      const missing = o.prerequisites.find((p) => !written.has(p));
      if (missing !== undefined) {
        warnings.push(`${o.id}: skipped because prerequisite ${missing} was not generated`);
        continue;
      }
      const result = await askWithRetry(g, o, unit.title);
      if (typeof result === "string") {
        warnings.push(result);
        continue;
      }
      const file = `${o.id}.json`;
      await writeFile(path.join(g.outDir, "lessons", file), JSON.stringify(lessonFile(o, result), null, 2), "utf8");
      files.push(file);
      written.add(o.id);
      lessons += 1;
      items += result.items.length;
    }
    if (files.length > 0) units.push({ id: unit.id, title: unit.title, lessons: files });
  }
  const manifest = { id: g.outline.id, title: g.outline.title, objectives: [], units };
  await writeFile(path.join(g.outDir, "manifest.json"), JSON.stringify(manifest, null, 2), "utf8");
  return { lessons, items, warnings };
}
