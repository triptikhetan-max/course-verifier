import { describe, expect, it } from "vitest";
import { CourseSchema, type Course } from "../../src/model/schema.js";
import { validateRefs } from "../../src/model/validate.js";

const ref = { file: "lessons/L1.md", start: 0, end: 10 };

function course(overrides: Partial<Course> = {}): Course {
  const base: Course = {
    id: "C1",
    title: "Test course",
    source: "folder",
    objectivesInferred: false,
    objectives: [{ id: "O1", text: "Course goal", sourceRef: ref }],
    units: [
      {
        id: "U1",
        title: "Unit 1",
        lessons: [
          {
            id: "L1",
            title: "Lesson 1",
            objectives: [{ id: "L1.O1", text: "Do a thing", sourceRef: ref }],
            prerequisites: [],
            content: [{ id: "L1.b1", kind: "text", text: "Here is the thing.", sourceRef: ref }],
            items: [
              {
                id: "L1.i1",
                stem: "What is the thing?",
                options: [
                  { id: "A", text: "the thing" },
                  { id: "B", text: "not it" },
                ],
                keyId: "A",
                objectiveIds: ["L1.O1"],
                sourceRef: ref,
              },
            ],
          },
        ],
      },
    ],
  };
  return { ...base, ...overrides };
}

describe("CourseSchema", () => {
  it("accepts a well-formed course", () => {
    expect(CourseSchema.safeParse(course()).success).toBe(true);
  });

  it("rejects a course with a missing title", () => {
    const bad = { ...course(), title: undefined };
    expect(CourseSchema.safeParse(bad).success).toBe(false);
  });
});

describe("validateRefs", () => {
  it("returns no errors when every id resolves", () => {
    expect(validateRefs(course())).toEqual([]);
  });

  it("reports an item objective id that does not exist", () => {
    const c = course();
    c.units[0]!.lessons[0]!.items[0]!.objectiveIds = ["NOPE"];
    expect(validateRefs(c)).toEqual(["item L1.i1 references unknown objective NOPE"]);
  });

  it("reports a prerequisite that does not exist", () => {
    const c = course();
    c.units[0]!.lessons[0]!.prerequisites = ["GHOST"];
    expect(validateRefs(c)).toEqual(["lesson L1 references unknown prerequisite GHOST"]);
  });

  it("reports a duplicate lesson id", () => {
    const c = course();
    const unit = c.units[0]!;
    unit.lessons.push({ ...unit.lessons[0]!, content: [], items: [] });
    expect(validateRefs(c)).toEqual(["duplicate lesson id L1"]);
  });

  it("reports a duplicate unit id", () => {
    const c = course();
    c.units.push({ ...c.units[0]!, lessons: [] });
    expect(validateRefs(c)).toEqual(["duplicate unit id U1"]);
  });

  it("reports a duplicate item id", () => {
    const c = course();
    const lesson = c.units[0]!.lessons[0]!;
    lesson.items.push({ ...lesson.items[0]! });
    expect(validateRefs(c)).toEqual(["duplicate item id L1.i1"]);
  });

  it("reports a duplicate option id within one item", () => {
    const c = course();
    const item = c.units[0]!.lessons[0]!.items[0]!;
    item.options.push({ id: "A", text: "the thing again" });
    expect(validateRefs(c)).toEqual(["item L1.i1 has duplicate option id A"]);
  });

  it("reports an unresolved prerequisite and a duplicate item id together", () => {
    const c = course();
    const lesson = c.units[0]!.lessons[0]!;
    lesson.prerequisites = ["GHOST"];
    lesson.items.push({ ...lesson.items[0]! });
    expect(validateRefs(c)).toEqual([
      "lesson L1 references unknown prerequisite GHOST",
      "duplicate item id L1.i1",
    ]);
  });
});
