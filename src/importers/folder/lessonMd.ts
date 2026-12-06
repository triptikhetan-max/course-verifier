import { z } from "zod";
import { ContentKindSchema, RawItemsSchema, type ContentBlock, type Lesson, type SourceRef } from "../../model/schema.js";
import { emptyBlockWarning, fallbackWarning, locate, parseJson } from "./manifest.js";

const MetaSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  objectives: z.array(z.object({ id: z.string().min(1), text: z.string().min(1) })),
  prerequisites: z.array(z.string()).default([]),
});

const SECTION_RE = /^## (Meta|Content|Items)\s*$/m;
const FENCE_RE = /```json\s*\n([\s\S]*?)\n```/;
const BLOCK_MARKER = "### ";
const BLOCK_SPLIT_RE = new RegExp(`^${BLOCK_MARKER}`, "m");
const META_FENCE = "the Meta fence";
const ITEMS_FENCE = "the Items fence";

type Section = { text: string; offset: number };
type Sections = Record<"Meta" | "Content" | "Items", Section>;

function splitSections(raw: string, file: string): Sections {
  const found: Partial<Sections> = {};
  const matches = [...raw.matchAll(new RegExp(SECTION_RE.source, "gm"))];
  matches.forEach((m, i) => {
    const name = m[1] as keyof Sections;
    if (found[name]) throw new Error(`${file}: duplicate "## ${name}" section`);
    const bodyStart = (m.index ?? 0) + m[0].length;
    const bodyEnd = i + 1 < matches.length ? (matches[i + 1]!.index ?? raw.length) : raw.length;
    found[name] = { text: raw.slice(bodyStart, bodyEnd), offset: bodyStart };
  });
  for (const name of ["Meta", "Content", "Items"] as const) {
    if (!found[name]) throw new Error(`${file}: missing "## ${name}" section`);
  }
  return found as Sections;
}

function fenceJson(section: Section, file: string, label: string): { json: unknown; ref: SourceRef } {
  const m = FENCE_RE.exec(section.text);
  if (!m) throw new Error(`${file}: ${label} section needs one \`\`\`json fence`);
  const start = section.offset + m.index;
  return { json: parseJson(m[1] ?? "null", file), ref: { file, start, end: start + m[0].length } };
}

/**
 * Walks the section with a cursor so identical bodies still get distinct refs. A heading with
 * an empty body anchors nothing, so it emits no block and does not consume a block number — but
 * it is warned about, because a heading with nothing under it is usually a mistake.
 */
function parseBlocks(section: Section, lessonId: string, file: string, warnings: string[]): ContentBlock[] {
  const parts = section.text.split(BLOCK_SPLIT_RE);
  const blocks: ContentBlock[] = [];
  let cursor = (parts[0] ?? "").length;
  for (let i = 1; i < parts.length; i++) {
    const part = parts[i]!;
    const partStart = cursor + BLOCK_MARKER.length;
    cursor = partStart + part.length;
    const nl = part.indexOf("\n");
    const heading = nl < 0 ? part : part.slice(0, nl);
    const rest = nl < 0 ? "" : part.slice(nl + 1);
    const text = rest.trim();
    if (text === "") {
      warnings.push(emptyBlockWarning(file, `under heading '${heading.trim()}'`));
      continue;
    }
    const colon = heading.indexOf(":");
    const kind = ContentKindSchema.safeParse(colon < 0 ? "text" : heading.slice(0, colon).trim());
    const lead = rest.length - rest.trimStart().length;
    const start = section.offset + partStart + nl + 1 + lead;
    blocks.push({
      id: `${lessonId}.b${blocks.length + 1}`,
      kind: kind.success ? kind.data : "other",
      text,
      sourceRef: { file, start, end: start + text.length },
    });
  }
  return blocks;
}

export function parseLessonMd(raw: string, file: string): { lesson: Lesson; warnings: string[] } {
  const sections = splitSections(raw, file);
  const meta = fenceJson(sections.Meta, file, "Meta");
  const metaParsed = MetaSchema.safeParse(meta.json);
  if (!metaParsed.success) throw new Error(`${file}: Meta invalid: ${metaParsed.error.message}`);
  const items = fenceJson(sections.Items, file, "Items");
  const itemsParsed = RawItemsSchema.safeParse(items.json);
  if (!itemsParsed.success) throw new Error(`${file}: Items invalid: ${itemsParsed.error.message}`);
  const m = metaParsed.data;
  const warnings: string[] = [];
  const objectives = m.objectives.map((o) => {
    const { ref, fellBack } = locate(raw, o.text, file, meta.ref);
    if (fellBack) warnings.push(fallbackWarning(file, `objective ${o.id} text`, META_FENCE));
    return { ...o, sourceRef: ref };
  });
  const parsedItems = itemsParsed.data.map((it) => {
    const { ref, fellBack } = locate(raw, it.stem, file, items.ref);
    if (fellBack) warnings.push(fallbackWarning(file, `item ${it.id} stem`, ITEMS_FENCE));
    return { ...it, sourceRef: ref };
  });
  const content = parseBlocks(sections.Content, m.id, file, warnings);
  return {
    lesson: { id: m.id, title: m.title, objectives, prerequisites: m.prerequisites, content, items: parsedItems },
    warnings,
  };
}
