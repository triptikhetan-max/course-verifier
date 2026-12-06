import { CONFIG } from "../../config.js";
import type { Finding } from "../../model/finding.js";
import { allLessons, type Course } from "../../model/schema.js";
import { makeFinding } from "../../agents/tools/verdicts.js";

/** Lesson index (0-based, course order) where each objective id is first taught. */
function firstTaughtIndex(course: Course): Map<string, number> {
  const idx = new Map<string, number>();
  allLessons(course).forEach((lesson, i) => {
    for (const o of lesson.objectives) if (!idx.has(o.id)) idx.set(o.id, i);
  });
  return idx;
}

export function checkCoverage(course: Course): Finding[] {
  const out: Finding[] = [];
  const lessons = allLessons(course);
  const first = firstTaughtIndex(course);

  for (const o of course.objectives) {
    if (!first.has(o.id)) {
      out.push(makeFinding("course-objective-untaught", { claim: `${o.id} "${o.text}"`, evidence: [{ sourceRef: o.sourceRef, quote: o.text }] }));
    }
  }

  lessons.forEach((lesson, i) => {
    for (const p of lesson.prerequisites) {
      const at = first.get(p);
      if (at !== undefined && at > i) {
        const quote = lesson.objectives[0]?.text ?? lesson.title;
        const sourceRef = lesson.objectives[0]?.sourceRef ?? lesson.content[0]?.sourceRef;
        out.push(makeFinding("prereq-before-introduced", {
          lessonId: lesson.id,
          claim: `${p} is required by ${lesson.id} but first taught in ${lessons[at]!.id}`,
          evidence: sourceRef ? [{ sourceRef, quote }] : [],
        }));
      }
    }
  });

  const taughtIn = new Map<string, string[]>();
  const assessed = new Set<string>();
  for (const lesson of lessons) {
    for (const o of lesson.objectives) taughtIn.set(o.id, [...(taughtIn.get(o.id) ?? []), lesson.id]);
    for (const it of lesson.items) for (const oid of it.objectiveIds) assessed.add(oid);
  }
  for (const [oid, ids] of taughtIn) {
    if (ids.length >= CONFIG.duplicateCoverageMinLessons && !assessed.has(oid)) {
      const o = lessons.flatMap((l) => l.objectives).find((x) => x.id === oid)!;
      out.push(makeFinding("duplicate-coverage", { claim: `${oid} taught in ${ids.join(", ")}`, evidence: [{ sourceRef: o.sourceRef, quote: o.text }] }));
    }
  }
  return out;
}
