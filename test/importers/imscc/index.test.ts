import { describe, expect, it } from "vitest";
import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { importImscc } from "../../../src/importers/imscc/index.js";
import { runDeterministic } from "../../../src/checks/deterministic/index.js";
import { buildCartridge, manifestWith, sampleCartridge } from "../../helpers/cartridge.js";

async function cartridgeFile(name: string, files: Record<string, string>): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cc-"));
  const file = path.join(dir, `${name}.imscc`);
  await writeFile(file, buildCartridge(files));
  return file;
}

async function sampleFile(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cc-"));
  const file = path.join(dir, "sample.imscc");
  await writeFile(file, sampleCartridge());
  return file;
}

describe("importImscc", () => {
  it("builds one unit and one lesson per module with pages as blocks and quiz items as items", async () => {
    const { course, warnings } = await importImscc(await sampleFile());
    expect(course.source).toBe("imscc");
    expect(course.objectivesInferred).toBe(true);
    expect(course.title).toBe("Sample Grammar Course");
    expect(course.objectives).toEqual([]);
    expect(course.units.map((u) => u.id)).toEqual(["mod_subjects", "mod_verbs"]);
    const l1 = course.units[0]!.lessons[0]!;
    expect(l1.id).toBe("mod_subjects");
    expect(l1.title).toBe("Finding the subject");
    expect(l1.objectives).toEqual([{ id: "mod_subjects.obj", text: "Finding the subject", sourceRef: { file: "imsmanifest.xml", start: expect.any(Number), end: expect.any(Number) } }]);
    expect(l1.content).toHaveLength(1);
    expect(l1.content[0]!.id).toBe("mod_subjects.b1");
    expect(l1.content[0]!.text).toContain("The subject of a sentence is the noun or pronoun");
    expect(l1.content[0]!.sourceRef.file).toBe("wiki_content/subject.html");
    expect(l1.items).toHaveLength(1);
    expect(l1.items[0]!.objectiveIds).toEqual(["mod_subjects.obj"]);
    expect(l1.items[0]!.keyId).toBe("B");
    const l2 = course.units[1]!.lessons[0]!;
    expect(l2.items).toEqual([]);
    expect(warnings).toEqual(
      expect.arrayContaining([
        expect.stringContaining("res_quiz1/res_quiz1.xml: unsupported item q2: essay_question"),
        expect.stringContaining("1 webcontent resource(s) not linked from any module were skipped (first: wiki_content/orphan.html)"),
        expect.stringContaining("imswl_xmlv1p1"),
        expect.stringContaining("anchor to the whole source file"),
      ]),
    );
  });

  it("passes the deterministic checks on the sample", async () => {
    const { course } = await importImscc(await sampleFile());
    expect(runDeterministic(course).map((f) => f.checkId)).toEqual([]);
  });

  it("warns and keeps going when a module page named in the manifest is missing from the zip", async () => {
    const { SAMPLE_MANIFEST, SAMPLE_QTI } = await import("../../helpers/cartridge.js");
    const file = await cartridgeFile("missing", { "imsmanifest.xml": SAMPLE_MANIFEST, "res_quiz1/res_quiz1.xml": SAMPLE_QTI });
    const { course, warnings } = await importImscc(file);
    expect(warnings).toEqual(
      expect.arrayContaining([expect.stringContaining("resource res_page1 names wiki_content/subject.html, which is not in the cartridge; skipped")]),
    );
    expect(course.units[0]!.lessons[0]!.content).toEqual([]);
    expect(course.units[0]!.lessons[0]!.items).toHaveLength(1);
  });

  it("resolves a percent-encoded href against the entry name it stands for", async () => {
    const manifest = manifestWith(
      `<item identifier="it1" identifierref="res_p"><title>P</title></item>`,
      `<resource identifier="res_p" type="webcontent" href="wiki_content/my%20page.html"><file href="wiki_content/my%20page.html"/></resource>`,
    );
    const file = await cartridgeFile("encoded", { "imsmanifest.xml": manifest, "wiki_content/my page.html": "<p>Encoded page body here.</p>" });
    const { course } = await importImscc(file);
    expect(course.units[0]!.lessons[0]!.content[0]!.sourceRef.file).toBe("wiki_content/my page.html");
  });

  it("resolves an href written with a leading ./", async () => {
    const manifest = manifestWith(
      `<item identifier="it1" identifierref="res_p"><title>P</title></item>`,
      `<resource identifier="res_p" type="webcontent" href="./wiki_content/dot.html"><file href="./wiki_content/dot.html"/></resource>`,
    );
    const file = await cartridgeFile("dot", { "imsmanifest.xml": manifest, "wiki_content/dot.html": "<p>Dot relative page body.</p>" });
    const { course } = await importImscc(file);
    expect(course.units[0]!.lessons[0]!.content[0]!.text).toBe("Dot relative page body.");
  });

  it("skips a non-page webcontent attachment linked from a module", async () => {
    const manifest = manifestWith(
      `<item identifier="it1" identifierref="res_pdf"><title>Handout</title></item>`,
      `<resource identifier="res_pdf" type="webcontent" href="web_resources/handout.pdf"><file href="web_resources/handout.pdf"/></resource>`,
    );
    const file = await cartridgeFile("pdf", { "imsmanifest.xml": manifest, "web_resources/handout.pdf": "%PDF-1.4 binary-ish" });
    const { course, warnings } = await importImscc(file);
    expect(warnings).toEqual(
      expect.arrayContaining([expect.stringContaining("resource res_pdf (web_resources/handout.pdf) is an attachment, not a page; skipped")]),
    );
    expect(course.units[0]!.lessons[0]!.content).toEqual([]);
  });
});
