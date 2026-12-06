import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { importFolder } from "../../src/importers/folder/index.js";
import type { Course, Item } from "../../src/model/schema.js";
import { checkItems } from "../../src/checks/deterministic/items.js";
import { runDeterministic } from "../../src/checks/deterministic/index.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtures = path.join(here, "..", "fixtures");

async function findingsFor(name: string) {
  const { course } = await importFolder(path.join(fixtures, name));
  return runDeterministic(course);
}

const ref = { file: "lessons/C1.md", start: 0, end: 10 };

/** A one-lesson course built in code, so a clue-leak case needs no fixture. */
function courseWithItem(item: Item): Course {
  return {
    id: "C1",
    title: "Clue leak probe",
    source: "folder",
    objectivesInferred: false,
    objectives: [],
    units: [
      {
        id: "U1",
        title: "Unit",
        lessons: [
          {
            id: "CL1",
            title: "Lesson",
            objectives: [{ id: "O1", text: "Pick the right option", sourceRef: ref }],
            prerequisites: [],
            content: [],
            items: [item],
          },
        ],
      },
    ],
  };
}

function clueLeaks(item: Item): number {
  return checkItems(courseWithItem(item)).filter((f) => f.checkId === "item-clue-leak").length;
}

describe("deterministic checks", () => {
  it("produce nothing on the clean course", async () => {
    expect(await findingsFor("clean-course")).toEqual([]);
  });

  it("catch every item rule on bad-items", async () => {
    const f = await findingsFor("bad-items");
    const byId = (id: string) => f.filter((x) => x.checkId === id).map((x) => x.itemId);
    expect(byId("item-key-unresolved")).toEqual(["B1.i1"]);
    expect(byId("item-clue-leak")).toEqual(["B1.i2"]);
    expect(byId("item-option-length")).toEqual(["B1.i3"]);
    expect(byId("item-duplicate-option")).toEqual(["B1.i4"]);
    expect(byId("item-empty-option")).toEqual(["B1.i4"]);
    expect(byId("item-no-objective")).toEqual(["B1.i4"]);
    for (const x of f) expect(x.evidence.length).toBeGreaterThan(0);
  });

  it("anchors every bad-items quote inside the span its sourceRef points at", async () => {
    const dir = path.join(fixtures, "bad-items");
    const f = await findingsFor("bad-items");
    expect(f.length).toBeGreaterThan(0);
    for (const finding of f) {
      for (const e of finding.evidence) {
        const raw = await readFile(path.join(dir, e.sourceRef.file), "utf8");
        const span = raw.slice(e.sourceRef.start, e.sourceRef.end);
        // A JSON fence stores the escaped form, so either spelling of the quote counts.
        const found = span.includes(e.quote) || span.includes(JSON.stringify(e.quote).slice(1, -1));
        expect(found, `${finding.checkId}: "${e.quote}" not inside "${span}"`).toBe(true);
      }
    }
  });

  it("catch coverage rules on misaligned-course", async () => {
    const f = await findingsFor("misaligned-course");
    const ids = f.map((x) => x.checkId);
    expect(ids).toContain("course-objective-untaught");
    expect(ids).toContain("prereq-before-introduced");
    const untaught = f.find((x) => x.checkId === "course-objective-untaught");
    expect(untaught?.message).toContain("O3");
    const prereq = f.find((x) => x.checkId === "prereq-before-introduced");
    expect(prereq?.lessonId).toBe("M1");
  });

  it("does not fire clue leak when the key is only a substring of a stem word", () => {
    const item: Item = {
      id: "CL1.i1",
      stem: "Pick the duplicate option",
      options: [
        { id: "A", text: "cat" },
        { id: "B", text: "dog" },
      ],
      keyId: "A",
      objectiveIds: ["O1"],
      sourceRef: ref,
    };
    expect(clueLeaks(item)).toBe(0);
  });

  it("fires clue leak when the key appears in the stem as a whole word", () => {
    const item: Item = {
      id: "CL1.i2",
      stem: "The answer is guard.",
      options: [
        { id: "A", text: "guard" },
        { id: "B", text: "gate" },
      ],
      keyId: "A",
      objectiveIds: ["O1"],
      sourceRef: ref,
    };
    expect(clueLeaks(item)).toBe(1);
  });
});
