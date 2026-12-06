import { CONFIG } from "../../config.js";
import { CourseSchema, type Course, type ContentBlock, type Item, type Lesson, type Unit } from "../../model/schema.js";
import { validateRefs } from "../../model/validate.js";
import { stripHtml } from "./html.js";
import { parseManifest, type Manifest, type ManifestModule, type ManifestResource } from "./manifest.js";
import { parseQti } from "./qti.js";
import { MANIFEST_ENTRY, readCartridge } from "./zip.js";

export type ImportResult = { course: Course; warnings: string[] };

const WEBCONTENT = "webcontent";
const QTI_TYPE_PREFIX = "imsqti_xmlv1p2";
const ANCHOR_NOTE = "Common Cartridge page and item text is extracted from HTML and XML, so their source refs anchor to the whole source file inside the cartridge.";

function decoded(href: string): string {
  try {
    return decodeURIComponent(href);
  } catch {
    return href;
  }
}

/** The forms of an href a Canvas export may write, in the order they are tried. */
function hrefForms(href: string): string[] {
  const tidy = (h: string) => h.replace(/\\/g, "/").replace(/^\.\//, "");
  const forms = [href, decoded(href), tidy(href), tidy(decoded(href))];
  return [...new Set(forms.filter((f) => f !== ""))];
}

/**
 * The cartridge entry an href names, allowing for percent-encoding, "./" and backslash prefixes,
 * and case differences, which real exports all produce. Undefined when nothing matches.
 */
export function resolveEntry(entries: Map<string, string>, href: string): string | undefined {
  const forms = hrefForms(href);
  for (const form of forms) {
    if (entries.has(form)) return form;
  }
  for (const form of forms) {
    const lower = form.toLowerCase();
    for (const key of entries.keys()) {
      if (key.toLowerCase() === lower) return key;
    }
  }
  return undefined;
}

function isPage(href: string): boolean {
  const lower = href.toLowerCase();
  return CONFIG.cartridgePageExtensions.some((ext) => lower.endsWith(ext));
}

function missing(res: ManifestResource, href: string, warnings: string[]): undefined {
  warnings.push(`${MANIFEST_ENTRY}: resource ${res.id} names ${href}, which is not in the cartridge; skipped`);
  return undefined;
}

function pageBlock(entries: Map<string, string>, res: ManifestResource, lessonId: string, n: number, warnings: string[]): ContentBlock | undefined {
  const href = res.href || res.files[0] || "";
  if (!isPage(href)) {
    warnings.push(`${MANIFEST_ENTRY}: resource ${res.id} (${href}) is an attachment, not a page; skipped`);
    return undefined;
  }
  const entry = resolveEntry(entries, href);
  if (entry === undefined) return missing(res, href, warnings);
  const html = entries.get(entry)!;
  return { id: `${lessonId}.b${n}`, kind: "text", text: stripHtml(html), sourceRef: { file: entry, start: 0, end: html.length } };
}

function quizItems(entries: Map<string, string>, res: ManifestResource, objectiveId: string, warnings: string[]): Item[] {
  const href = res.files.find((f) => f.endsWith(".xml") && !f.endsWith("assessment_meta.xml")) ?? res.href;
  const entry = resolveEntry(entries, href);
  if (entry === undefined) {
    missing(res, href, warnings);
    return [];
  }
  const xml = entries.get(entry)!;
  const { items, unsupported } = parseQti(xml, entry);
  for (const u of unsupported) warnings.push(`${entry}: unsupported item ${u}`);
  return items.map((it) => ({ ...it, objectiveIds: [objectiveId] }));
}

/** Anchor on the title as element text where the manifest has it; an attribute match is the fallback. */
function objectiveRef(manifestXml: string, title: string): { file: string; start: number; end: number } {
  const wrapped = manifestXml.indexOf(`>${title}<`);
  const at = wrapped >= 0 ? wrapped + 1 : manifestXml.indexOf(title);
  return at < 0 ? { file: MANIFEST_ENTRY, start: 0, end: manifestXml.length } : { file: MANIFEST_ENTRY, start: at, end: at + title.length };
}

function lessonOf(entries: Map<string, string>, manifest: Manifest, manifestXml: string, mod: ManifestModule, warnings: string[]): Lesson {
  const objectiveId = `${mod.id}.obj`;
  const content: ContentBlock[] = [];
  const items: Item[] = [];
  for (const child of mod.children) {
    const res = manifest.resources.get(child.resourceId);
    if (!res) {
      warnings.push(`${MANIFEST_ENTRY}: item ${child.id} references unknown resource ${child.resourceId}`);
      continue;
    }
    if (res.type === WEBCONTENT) {
      const block = pageBlock(entries, res, mod.id, content.length + 1, warnings);
      if (block === undefined) continue;
      if (block.text === "") warnings.push(`${block.sourceRef.file}: page has no text; block skipped`);
      else content.push(block);
    } else if (res.type.startsWith(QTI_TYPE_PREFIX)) {
      items.push(...quizItems(entries, res, objectiveId, warnings));
    } else {
      warnings.push(`${MANIFEST_ENTRY}: resource ${res.id} of type ${res.type} is not supported and was skipped`);
    }
  }
  if (content.length === 0 && items.length === 0) warnings.push(`${MANIFEST_ENTRY}: module ${mod.id} has no pages or items`);
  return { id: mod.id, title: mod.title || mod.id, objectives: [{ id: objectiveId, text: mod.title || mod.id, sourceRef: objectiveRef(manifestXml, mod.title || mod.id) }], prerequisites: [], content, items };
}

/** One line for every webcontent resource no module links, however many there are. */
function orphanWarning(manifest: Manifest, used: Set<string>): string | undefined {
  const orphans = [...manifest.resources.values()].filter((r) => !used.has(r.id) && r.type === WEBCONTENT);
  const first = orphans[0];
  if (!first) return undefined;
  return `${MANIFEST_ENTRY}: ${orphans.length} webcontent resource(s) not linked from any module were skipped (first: ${first.href})`;
}

export async function importImscc(file: string): Promise<ImportResult> {
  const entries = await readCartridge(file);
  const manifestXml = entries.get(MANIFEST_ENTRY)!;
  const manifest = parseManifest(manifestXml);
  const warnings: string[] = [ANCHOR_NOTE];
  const used = new Set<string>();
  const units: Unit[] = manifest.modules.map((mod) => {
    for (const c of mod.children) used.add(c.resourceId);
    const lesson = lessonOf(entries, manifest, manifestXml, mod, warnings);
    return { id: mod.id, title: mod.title || mod.id, lessons: [lesson] };
  });
  const orphans = orphanWarning(manifest, used);
  if (orphans !== undefined) warnings.push(orphans);
  const candidate = { id: manifest.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "cartridge", title: manifest.title, source: "imscc" as const, objectivesInferred: true, objectives: [], units };
  const parsed = CourseSchema.safeParse(candidate);
  if (!parsed.success) throw new Error(`course invalid: ${parsed.error.message}`);
  const refErrors = validateRefs(parsed.data);
  if (refErrors.length > 0) throw new Error(`unresolved references:\n${refErrors.join("\n")}`);
  return { course: parsed.data, warnings };
}
