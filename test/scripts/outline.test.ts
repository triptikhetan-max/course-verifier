import { describe, expect, it } from "vitest";
import { OUTLINE, lessonsInOrder } from "../../scripts/lib/outline.js";

describe("outline", () => {
  it("has four units with unique lesson ids and a prerequisite that points backwards or nowhere", () => {
    expect(OUTLINE.units).toHaveLength(4);
    const lessons = lessonsInOrder(OUTLINE);
    const ids = lessons.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    lessons.forEach((l, i) => {
      for (const p of l.prerequisites) {
        const at = ids.indexOf(p);
        expect(at).toBeGreaterThanOrEqual(0);
        expect(at).toBeLessThan(i);
      }
    });
  });

  it("gives every lesson a topic, an objective sentence, and at least two item angles", () => {
    for (const l of lessonsInOrder(OUTLINE)) {
      expect(l.topic.length).toBeGreaterThan(5);
      expect(l.objective.length).toBeGreaterThan(15);
      expect(l.itemAngles.length).toBeGreaterThanOrEqual(2);
    }
  });
});
