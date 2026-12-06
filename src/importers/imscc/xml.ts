import { XMLParser } from "fast-xml-parser";

/** Tags that may repeat; forcing arrays keeps the parsed shape stable whether there are one or many. */
const ARRAY_TAGS = new Set(["item", "resource", "file", "dependency", "organization", "section", "response_label", "respcondition", "varequal", "setvar", "qtimetadatafield", "itemfeedback"]);

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  removeNSPrefix: true,
  textNodeName: "#text",
  isArray: (tagName) => ARRAY_TAGS.has(tagName),
});

export type Node = Record<string, unknown>;

export function parseXml(xml: string): Node {
  const out: unknown = parser.parse(xml);
  return asNode(out) ?? {};
}

export function asNode(v: unknown): Node | undefined {
  return typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Node) : undefined;
}

export function asNodes(v: unknown): Node[] {
  if (Array.isArray(v)) return v.map(asNode).filter((n): n is Node => n !== undefined);
  const one = asNode(v);
  return one ? [one] : [];
}

/** Text content of a node or a string leaf. Attributes-only nodes have no text. */
export function textOf(v: unknown): string {
  if (typeof v === "string" || typeof v === "number") return String(v);
  const n = asNode(v);
  const t = n?.["#text"];
  return typeof t === "string" || typeof t === "number" ? String(t) : "";
}

export function attr(n: Node | undefined, name: string): string {
  const v = n?.[`@_${name}`];
  return typeof v === "string" || typeof v === "number" ? String(v) : "";
}
