import { plainText, stripHtml } from "./html.js";
import { asNode, asNodes, attr, parseXml, textOf, type Node } from "./xml.js";

/** What the folder-format lesson needs for an item, minus objectiveIds which the caller supplies. */
export type QtiItem = {
  id: string;
  stem: string;
  options: Array<{ id: string; text: string }>;
  keyId: string;
  rationale?: string;
  sourceRef: { file: string; start: number; end: number };
};

export type QtiResult = { items: QtiItem[]; unsupported: string[] };

const SUPPORTED_TYPES = new Set(["multiple_choice_question", "true_false_question"]);
const LETTERS = "ABCDEFGHIJ";
const PLAIN_TEXT = "text/plain";

function questionType(item: Node): string {
  const meta = asNode(asNode(item["itemmetadata"])?.["qtimetadata"]);
  for (const f of asNodes(meta?.["qtimetadatafield"])) {
    if (textOf(f["fieldlabel"]).trim() === "question_type") return textOf(f["fieldentry"]).trim();
  }
  return "";
}

/** Text of every repeat of a tag, whether each parsed as a node or as a bare string or number leaf. */
function leafTexts(v: unknown): string[] {
  const raw = Array.isArray(v) ? v : v === undefined ? [] : [v];
  return raw.map(textOf).filter((t) => t !== "");
}

function materialText(n: Node | undefined): string {
  const mattext = asNode(n?.["material"])?.["mattext"];
  const raw = textOf(mattext);
  // A text/plain body is not markup: stripping tags would eat any "<" the author wrote.
  return attr(asNode(mattext), "texttype") === PLAIN_TEXT ? plainText(raw) : stripHtml(raw);
}

/** Idents named by varequal anywhere in a conditionvar, including inside or / and groups. */
function varequalIdents(cv: Node | undefined): string[] {
  if (!cv) return [];
  const out = leafTexts(cv["varequal"]).map((t) => t.trim()).filter((t) => t !== "");
  for (const group of ["or", "and"]) {
    for (const nested of asNodes(cv[group])) out.push(...varequalIdents(nested));
  }
  return out;
}

/** Option ident that the first score-awarding respcondition names, or "" when none does. */
function correctIdent(item: Node): string {
  const proc = asNode(item["resprocessing"]);
  for (const cond of asNodes(proc?.["respcondition"])) {
    // A respcondition may set several variables; any positive one means this branch scores.
    if (!leafTexts(cond["setvar"]).some((t) => Number(t) > 0)) continue;
    const ident = varequalIdents(asNode(cond["conditionvar"]))[0];
    if (ident !== undefined && ident !== "") return ident;
  }
  return "";
}

function rationaleOf(item: Node): string | undefined {
  for (const fb of asNodes(item["itemfeedback"])) {
    if (attr(fb, "ident") !== "general_fb") continue;
    const text = materialText(asNode(fb["flow_mat"]) ?? fb);
    if (text !== "") return text;
  }
  return undefined;
}

function parseItem(item: Node, file: string, end: number): QtiItem | string {
  const id = attr(item, "identifier") || attr(item, "ident");
  const type = questionType(item);
  if (!SUPPORTED_TYPES.has(type)) return `${id}: ${type || "unknown question type"}`;
  const presentation = asNode(item["presentation"]);
  const stem = materialText(presentation);
  const lid = asNode(presentation?.["response_lid"]);
  const labels = asNodes(asNode(lid?.["render_choice"])?.["response_label"]);
  if (labels.length < 2) return `${id}: fewer than two options`;
  const correct = correctIdent(item);
  if (correct === "") return `${id}: no scoring rule names a correct option`;
  let keyId = "";
  const options = labels.map((l, i) => {
    const letter = LETTERS[i] ?? String(i);
    if (attr(l, "ident") === correct) keyId = letter;
    return { id: letter, text: materialText(l) };
  });
  if (keyId === "") return `${id}: correct option ${correct} is not among the options`;
  const rationale = rationaleOf(item);
  return { id, stem, options, keyId, ...(rationale !== undefined ? { rationale } : {}), sourceRef: { file, start: 0, end } };
}

/** Items of a section and of every section nested inside it; Canvas groups questions this way. */
function sectionItems(section: Node): Node[] {
  return [...asNodes(section["item"]), ...asNodes(section["section"]).flatMap(sectionItems)];
}

export function parseQti(xml: string, file: string): QtiResult {
  const root = parseXml(xml);
  const qti = asNode(root["questestinterop"]);
  if (!qti) throw new Error(`${file}: root element is not <questestinterop>`);
  const items: QtiItem[] = [];
  const unsupported: string[] = [];
  const assessments = asNodes(qti["assessment"]);
  const sections = assessments.flatMap((a) => asNodes(a["section"]));
  const rawItems = [...sections.flatMap(sectionItems), ...asNodes(qti["item"])];
  for (const raw of rawItems) {
    const parsed = parseItem(raw, file, xml.length);
    if (typeof parsed === "string") unsupported.push(parsed);
    else items.push(parsed);
  }
  return { items, unsupported };
}
