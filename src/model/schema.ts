import { z } from "zod";

export const SourceRefSchema = z.object({
  file: z.string(),
  start: z.number().int().nonnegative(),
  end: z.number().int().nonnegative(),
});

export const ObjectiveSchema = z.object({
  id: z.string().min(1),
  text: z.string().min(1),
  sourceRef: SourceRefSchema,
});

export const ContentKindSchema = z.enum(["text", "example", "practice", "video", "other"]);

export const ContentBlockSchema = z.object({
  id: z.string().min(1),
  kind: ContentKindSchema,
  text: z.string(),
  sourceRef: SourceRefSchema,
});

export const OptionSchema = z.object({ id: z.string().min(1), text: z.string() });

export const ItemSchema = z.object({
  id: z.string().min(1),
  stem: z.string(),
  options: z.array(OptionSchema),
  keyId: z.string(),
  objectiveIds: z.array(z.string()),
  rationale: z.string().optional(),
  sourceRef: SourceRefSchema,
});

/** An item as it appears in an export, before the importer anchors it to a source span. */
export const RawItemSchema = ItemSchema.omit({ sourceRef: true });
export const RawItemsSchema = z.array(RawItemSchema);

export const LessonSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  objectives: z.array(ObjectiveSchema),
  prerequisites: z.array(z.string()),
  content: z.array(ContentBlockSchema),
  items: z.array(ItemSchema),
});

export const UnitSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  lessons: z.array(LessonSchema),
});

export const CourseSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  source: z.enum(["folder", "imscc"]),
  objectivesInferred: z.boolean(),
  objectives: z.array(ObjectiveSchema),
  units: z.array(UnitSchema),
});

export type SourceRef = z.infer<typeof SourceRefSchema>;
export type Objective = z.infer<typeof ObjectiveSchema>;
export type ContentKind = z.infer<typeof ContentKindSchema>;
export type ContentBlock = z.infer<typeof ContentBlockSchema>;
export type Option = z.infer<typeof OptionSchema>;
export type Item = z.infer<typeof ItemSchema>;
export type Lesson = z.infer<typeof LessonSchema>;
export type Unit = z.infer<typeof UnitSchema>;
export type Course = z.infer<typeof CourseSchema>;

export function allLessons(course: Course): Lesson[] {
  return course.units.flatMap((u) => u.lessons);
}

export function allObjectiveIds(course: Course): Set<string> {
  const ids = new Set(course.objectives.map((o) => o.id));
  for (const lesson of allLessons(course)) {
    for (const o of lesson.objectives) ids.add(o.id);
  }
  return ids;
}
