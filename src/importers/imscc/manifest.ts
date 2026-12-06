import { asNode, asNodes, attr, parseXml, textOf, type Node } from "./xml.js";

export type ManifestChild = { id: string; title: string; resourceId: string };
export type ManifestModule = { id: string; title: string; children: ManifestChild[] };
export type ManifestResource = { id: string; type: string; href: string; files: string[] };
export type Manifest = { title: string; modules: ManifestModule[]; resources: Map<string, ManifestResource> };

function titleOf(n: Node | undefined): string {
  return textOf(n?.["title"]).trim();
}

/** Course title from the LOM metadata block, if present. */
function courseTitle(manifest: Node): string {
  const lom = asNode(asNode(manifest["metadata"])?.["lom"]);
  const general = asNode(lom?.["general"]);
  const title = asNode(general?.["title"]);
  return textOf(title?.["string"]).trim();
}

/** Every leaf item under a module, flattened; nested folders inside a module are walked. */
function leaves(n: Node): ManifestChild[] {
  const out: ManifestChild[] = [];
  for (const child of asNodes(n["item"])) {
    const resourceId = attr(child, "identifierref");
    if (resourceId !== "") out.push({ id: attr(child, "identifier"), title: titleOf(child), resourceId });
    else out.push(...leaves(child));
  }
  return out;
}

/** Top-level modules: the children of the organization's root item, or of the organization itself. */
function modulesOf(manifest: Node): ManifestModule[] {
  const org = asNodes(asNode(manifest["organizations"])?.["organization"])[0];
  if (!org) return [];
  const rootItems = asNodes(org["item"]);
  const root = rootItems.length === 1 && attr(rootItems[0], "identifierref") === "" ? rootItems[0] : undefined;
  const rootChildren = root ? asNodes(root["item"]) : [];
  // Only a wrapper whose children are all containers is unwrapped; a lone module keeps its pages.
  const isWrapper = rootChildren.length > 0 && rootChildren.every((c) => attr(c, "identifierref") === "");
  const containers = isWrapper ? rootChildren : rootItems;
  return containers.map((m) => ({ id: attr(m, "identifier"), title: titleOf(m), children: leaves(m) }));
}

function resourcesOf(manifest: Node): Map<string, ManifestResource> {
  const out = new Map<string, ManifestResource>();
  for (const r of asNodes(asNode(manifest["resources"])?.["resource"])) {
    const id = attr(r, "identifier");
    if (id === "") continue;
    out.set(id, {
      id,
      type: attr(r, "type"),
      href: attr(r, "href"),
      files: asNodes(r["file"])
        .map((f) => attr(f, "href"))
        .filter((h) => h !== ""),
    });
  }
  return out;
}

export function parseManifest(xml: string): Manifest {
  const root = parseXml(xml);
  const manifest = asNode(root["manifest"]);
  if (!manifest) throw new Error("imsmanifest.xml: root element is not <manifest>");
  const title = courseTitle(manifest) || attr(manifest, "identifier") || "Untitled cartridge";
  return { title, modules: modulesOf(manifest), resources: resourcesOf(manifest) };
}
