import { allLessons, type Course, type Item, type Lesson } from "../../model/schema.js";

export function findLesson(course: Course, id: string): Lesson | undefined {
  return allLessons(course).find((l) => l.id === id);
}

export function findItem(course: Course, id: string): { lesson: Lesson; item: Item } | undefined {
  for (const lesson of allLessons(course)) {
    const item = lesson.items.find((i) => i.id === id);
    if (item) return { lesson, item };
  }
  return undefined;
}
