import { allLessons, allObjectiveIds, type Course, type Objective } from "./schema.js";

/** Ids that occur more than once, reported once per extra occurrence, in first-seen order. */
function duplicates(ids: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of ids) {
    if (seen.has(id)) out.push(id);
    else seen.add(id);
  }
  return out;
}

/**
 * Objective ids are deliberately shared between the course list and the lessons that teach
 * them (that overlap is how coverage links a promise to a lesson), so duplicates are only an
 * error inside a single declaration list.
 */
function duplicateObjectiveIds(course: Course): string[] {
  const lists: Objective[][] = [course.objectives, ...allLessons(course).map((l) => l.objectives)];
  return lists.flatMap((list) => duplicates(list.map((o) => o.id)));
}

export function validateRefs(course: Course): string[] {
  const known = allObjectiveIds(course);
  const errors: string[] = [];
  const lessons = allLessons(course);
  for (const lesson of lessons) {
    for (const p of lesson.prerequisites) {
      if (!known.has(p)) errors.push(`lesson ${lesson.id} references unknown prerequisite ${p}`);
    }
    for (const item of lesson.items) {
      for (const o of item.objectiveIds) {
        if (!known.has(o)) errors.push(`item ${item.id} references unknown objective ${o}`);
      }
    }
  }

  for (const id of duplicates(course.units.map((u) => u.id))) errors.push(`duplicate unit id ${id}`);
  for (const id of duplicates(lessons.map((l) => l.id))) errors.push(`duplicate lesson id ${id}`);
  for (const id of duplicateObjectiveIds(course)) errors.push(`duplicate objective id ${id}`);
  for (const id of duplicates(lessons.flatMap((l) => l.items.map((i) => i.id)))) {
    errors.push(`duplicate item id ${id}`);
  }
  for (const id of duplicates(lessons.flatMap((l) => l.content.map((b) => b.id)))) {
    errors.push(`duplicate block id ${id}`);
  }
  for (const lesson of lessons) {
    for (const item of lesson.items) {
      for (const id of duplicates(item.options.map((o) => o.id))) {
        errors.push(`item ${item.id} has duplicate option id ${id}`);
      }
    }
  }
  return errors;
}
