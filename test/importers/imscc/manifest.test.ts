import { describe, expect, it } from "vitest";
import { parseManifest } from "../../../src/importers/imscc/manifest.js";
import { SAMPLE_MANIFEST, SINGLE_MODULE_MANIFEST } from "../../helpers/cartridge.js";

describe("parseManifest", () => {
  it("reads the title, the modules with their child items, and the resources", () => {
    const m = parseManifest(SAMPLE_MANIFEST);
    expect(m.title).toBe("Sample Grammar Course");
    expect(m.modules.map((x) => x.id)).toEqual(["mod_subjects", "mod_verbs"]);
    expect(m.modules[0]!.title).toBe("Finding the subject");
    expect(m.modules[0]!.children.map((c) => c.resourceId)).toEqual(["res_page1", "res_quiz1"]);
    expect(m.modules[0]!.children[0]!.title).toBe("What a subject is");
    expect(m.resources.get("res_page1")).toEqual({ id: "res_page1", type: "webcontent", href: "wiki_content/subject.html", files: ["wiki_content/subject.html"] });
    expect(m.resources.get("res_quiz1")?.files).toEqual(["res_quiz1/res_quiz1.xml"]);
    expect(m.resources.size).toBe(6);
  });

  it("falls back to the manifest identifier when there is no title, and tolerates no organizations", () => {
    const m = parseManifest(`<manifest identifier="bare"><resources/></manifest>`);
    expect(m.title).toBe("bare");
    expect(m.modules).toEqual([]);
    expect(m.resources.size).toBe(0);
  });

  it("keeps a single module whose children are pages instead of unwrapping it", () => {
    const m = parseManifest(SINGLE_MODULE_MANIFEST);
    expect(m.modules.map((x) => x.id)).toEqual(["mod_only"]);
    expect(m.modules[0]!.title).toBe("Only module");
    expect(m.modules[0]!.children.map((c) => c.resourceId)).toEqual(["res_p"]);
  });

  it("throws when the root is not a manifest", () => {
    expect(() => parseManifest(`<quiz/>`)).toThrow("manifest");
  });
});
