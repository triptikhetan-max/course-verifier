import { z } from "zod";
import { ContentKindSchema, RawItemsSchema, type ContentBlock, type Lesson, type SourceRef } from "../../model/schema.js";
import { emptyBlockWarning, fallbackWarning, locate, parseJson, WHOLE_FILE } from "./manifest.js";

const JsonLessonSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  objectives: z.array(z.object({ id: z.string().min(1), text: z.string().min(1) })),
  prerequisites: z.array(z.string()).default([]),
  content: z.array(z.object({ kind: ContentKindSchema.default("text"), text: z.string() })),
  items: RawItemsSchema,
});

export function parseLessonJson(raw: string, file: string): { lesson: Lesson; warnings: string[] } {
  const parsed = JsonLessonSchema.safeParse(parseJson(raw, file));
  if (!parsed.success) throw new Error(`${file}: invalid lesson JSON: ${parsed.error.message}`);
  const l = parsed.data;
  const warnings: string[] = [];
  // No anchor inside a JSON lesson is closer than the file itself.
  const anchor = (text: string, what: string): SourceRef => {
    const { ref, fellBack } = locate(raw, text, file);
    if (fellBack) warnings.push(fallbackWarning(file, what, WHOLE_FILE));
    return ref;
  };
  const objectives = l.objectives.map((o) => ({ ...o, sourceRef: anchor(o.text, `objective ${o.id} text`) }));
  // A block with no text anchors nothing, so it is skipped and does not consume a block number.
  const content: ContentBlock[] = [];
  l.content.forEach((b, i) => {
    if (b.text.trim() === "") {
      warnings.push(emptyBlockWarning(file, `at content[${i}]`));
      return;
    }
    const id = `${l.id}.b${content.length + 1}`;
    content.push({ id, kind: b.kind, text: b.text, sourceRef: anchor(b.text, `content block ${id} text`) });
  });
  const items = l.items.map((it) => ({ ...it, sourceRef: anchor(it.stem, `item ${it.id} stem`) }));
  return {
    lesson: { id: l.id, title: l.title, objectives, prerequisites: l.prerequisites, content, items },
    warnings,
  };
}
