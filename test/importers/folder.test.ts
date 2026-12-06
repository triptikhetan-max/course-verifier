import { describe, expect, it } from "vitest";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { importFolder, type ImportResult } from "../../src/importers/folder/index.js";
import { allLessons } from "../../src/model/schema.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtures = path.join(here, "..", "fixtures");

/** The clean fixture anchors everything: its escaped quotes are found in JSON-encoded form. */
const CLEAN_WARNINGS: string[] = [];

/** Every objective and content block whose locate did not fall back must quote its file exactly. */
async function expectRefsVerbatim(dir: string, result: ImportResult): Promise<void> {
  const cache = new Map<string, string>();
  const raw = async (file: string): Promise<string> => {
    const hit = cache.get(file);
    if (hit !== undefined) return hit;
    const text = await readFile(path.join(dir, file), "utf8");
    cache.set(file, text);
    return text;
  };
  const anchored = [
    ...result.course.objectives.map((o) => ({ id: o.id, ref: o.sourceRef, text: o.text })),
    ...allLessons(result.course).flatMap((l) => [
      ...l.objectives.map((o) => ({ id: o.id, ref: o.sourceRef, text: o.text })),
      ...l.content.map((b) => ({ id: b.id, ref: b.sourceRef, text: b.text })),
    ]),
  ];
  for (const { id, ref, text } of anchored) {
    const fellBack = result.warnings.some((w) => w.startsWith(`${ref.file}:`) && w.includes(` ${id} `));
    if (fellBack) continue;
    // A ref may span the JSON-encoded form of the text when that is how the file stores it.
    const span = (await raw(ref.file)).slice(ref.start, ref.end);
    expect([text, JSON.stringify(text).slice(1, -1)]).toContain(span);
  }
}

async function tempCourse(files: Record<string, string>): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "verifier-"));
  await mkdir(path.join(dir, "lessons"), { recursive: true });
  for (const [name, body] of Object.entries(files)) {
    await writeFile(path.join(dir, name), body, "utf8");
  }
  return dir;
}

const MANIFEST = JSON.stringify({
  id: "temp",
  title: "Temp course",
  objectives: [{ id: "O1", text: "Identify the subject of a sentence" }],
  units: [{ id: "U1", title: "Unit", lessons: ["T1.md"] }],
});

const META_FENCE = [
  "## Meta",
  "",
  "```json",
  JSON.stringify({
    id: "T1",
    title: "Subjects",
    objectives: [{ id: "O1", text: "Identify the subject of a sentence" }],
    prerequisites: [],
  }),
  "```",
  "",
].join("\n");

const ITEMS_FENCE = ["## Items", "", "```json", "[]", "```", ""].join("\n");

describe("importFolder", () => {
  it("imports the clean course with both lesson formats", async () => {
    const { course, warnings } = await importFolder(path.join(fixtures, "clean-course"));
    expect(warnings).toEqual(CLEAN_WARNINGS);
    expect(course.id).toBe("clean");
    expect(course.source).toBe("folder");
    expect(course.objectivesInferred).toBe(false);
    expect(course.objectives.map((o) => o.id)).toEqual(["O1", "O2"]);
    const lessons = course.units[0]!.lessons;
    expect(lessons.map((l) => l.id)).toEqual(["L1", "L2"]);
  });

  it("splits markdown content into typed blocks with real offsets", async () => {
    const { course } = await importFolder(path.join(fixtures, "clean-course"));
    const l1 = course.units[0]!.lessons[0]!;
    expect(l1.content.map((b) => b.kind)).toEqual(["text", "example", "practice"]);
    expect(l1.content[0]!.id).toBe("L1.b1");
    expect(l1.content[1]!.text).toContain("The subject is \"students\".");
    const ref = l1.content[1]!.sourceRef;
    expect(ref.file).toBe("lessons/L1.md");
    expect(ref.end).toBeGreaterThan(ref.start);
  });

  it("anchors every objective and block that was found verbatim", async () => {
    const dir = path.join(fixtures, "clean-course");
    await expectRefsVerbatim(dir, await importFolder(dir));
  });

  it("parses items from the markdown JSON fence", async () => {
    const { course } = await importFolder(path.join(fixtures, "clean-course"));
    const l1 = course.units[0]!.lessons[0]!;
    expect(l1.items).toHaveLength(1);
    expect(l1.items[0]!.keyId).toBe("B");
    expect(l1.items[0]!.sourceRef.file).toBe("lessons/L1.md");
  });

  it("parses a JSON lesson and its prerequisites", async () => {
    const { course } = await importFolder(path.join(fixtures, "clean-course"));
    const l2 = course.units[0]!.lessons[1]!;
    expect(l2.prerequisites).toEqual(["O1"]);
    expect(l2.content[0]!.id).toBe("L2.b1");
    expect(l2.content[0]!.sourceRef.file).toBe("lessons/L2.json");
  });

  it("gives objectives a sourceRef in the file that declares them", async () => {
    const { course } = await importFolder(path.join(fixtures, "clean-course"));
    expect(course.objectives[0]!.sourceRef.file).toBe("manifest.json");
    expect(course.units[0]!.lessons[0]!.objectives[0]!.sourceRef.file).toBe("lessons/L1.md");
  });

  it("throws when the manifest file is missing", async () => {
    await expect(importFolder(path.join(fixtures, "does-not-exist"))).rejects.toThrow();
  });

  it("throws on an unresolved reference instead of half-importing", async () => {
    await expect(importFolder(path.join(fixtures, "unresolved-course"))).rejects.toThrow(
      /unresolved references/,
    );
  });

  it("throws when a lesson repeats a section heading", async () => {
    const lesson = [
      META_FENCE,
      "## Content",
      "",
      "### text: One",
      "",
      "First body.",
      "",
      "## Content",
      "",
      "### text: Two",
      "",
      "Second body.",
      "",
      ITEMS_FENCE,
    ].join("\n");
    const dir = await tempCourse({ "manifest.json": MANIFEST, "lessons/T1.md": lesson });
    await expect(importFolder(dir)).rejects.toThrow(/duplicate "## Content" section/);
  });

  it("throws with the file name when the manifest is not valid JSON", async () => {
    const dir = await tempCourse({ "manifest.json": "{ id: not json ", "lessons/T1.md": "" });
    await expect(importFolder(dir)).rejects.toThrow(/manifest\.json: invalid JSON/);
  });
  it("warns about and skips a content heading whose body is empty", async () => {
    const lesson = [META_FENCE, "## Content", "", "### text: Nothing", "", "### text: Something", "", "A real body.", "", ITEMS_FENCE].join("\n");
    const dir = await tempCourse({ "manifest.json": MANIFEST, "lessons/T1.md": lesson });
    const result = await importFolder(dir);
    const blocks = result.course.units[0]!.lessons[0]!.content;
    expect(blocks.map((b) => b.id)).toEqual(["T1.b1"]);
    expect(blocks[0]!.text).toBe("A real body.");
    expect(result.warnings).toEqual(["lessons/T1.md: empty content block under heading 'text: Nothing' was skipped"]);
    await expectRefsVerbatim(dir, result);
  });

  it("warns about and skips an empty content block in a JSON lesson", async () => {
    const lesson = JSON.stringify({
      id: "T1",
      title: "Subjects",
      objectives: [{ id: "O1", text: "Identify the subject of a sentence" }],
      prerequisites: [],
      content: [{ kind: "text", text: "  " }, { kind: "text", text: "A real body." }],
      items: [],
    });
    const manifest = MANIFEST.replace('"T1.md"', '"T1.json"');
    const dir = await tempCourse({ "manifest.json": manifest, "lessons/T1.json": lesson });
    const result = await importFolder(dir);
    const blocks = result.course.units[0]!.lessons[0]!.content;
    expect(blocks.map((b) => b.id)).toEqual(["T1.b1"]);
    expect(blocks[0]!.text).toBe("A real body.");
    expect(result.warnings).toEqual(["lessons/T1.json: empty content block at content[0] was skipped"]);
    await expectRefsVerbatim(dir, result);
  });

  it("gives two identical block bodies distinct verbatim refs", async () => {
    const body = "The same body.";
    const lesson = [META_FENCE, "## Content", "", "### text: First", "", body, "", "### text: Second", "", body, "", ITEMS_FENCE].join("\n");
    const dir = await tempCourse({ "manifest.json": MANIFEST, "lessons/T1.md": lesson });
    const result = await importFolder(dir);
    const blocks = result.course.units[0]!.lessons[0]!.content;
    expect(blocks.map((b) => b.text)).toEqual([body, body]);
    expect(blocks[0]!.sourceRef.start).not.toBe(blocks[1]!.sourceRef.start);
    await expectRefsVerbatim(dir, result);
  });
});
