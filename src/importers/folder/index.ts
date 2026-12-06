import { readFile } from "node:fs/promises";
import path from "node:path";
import { CourseSchema, type Course, type Lesson } from "../../model/schema.js";
import { validateRefs } from "../../model/validate.js";
import { readManifest } from "./manifest.js";
import { parseLessonMd } from "./lessonMd.js";
import { parseLessonJson } from "./lessonJson.js";

export const LESSONS_DIR = "lessons";

export type ImportResult = { course: Course; warnings: string[] };

async function readLesson(dir: string, fileName: string): Promise<{ lesson: Lesson; warnings: string[] }> {
  const rel = path.posix.join(LESSONS_DIR, fileName);
  const raw = await readFile(path.join(dir, LESSONS_DIR, fileName), "utf8");
  if (fileName.endsWith(".md")) return parseLessonMd(raw, rel);
  if (fileName.endsWith(".json")) return parseLessonJson(raw, rel);
  throw new Error(`${rel}: unsupported lesson file type`);
}

export async function importFolder(dir: string): Promise<ImportResult> {
  const { manifest, objectives, warnings } = await readManifest(dir);
  const allWarnings = [...warnings];
  const units = [];
  for (const u of manifest.units) {
    const lessons: Lesson[] = [];
    for (const f of u.lessons) {
      const parsed = await readLesson(dir, f);
      lessons.push(parsed.lesson);
      allWarnings.push(...parsed.warnings);
    }
    units.push({ id: u.id, title: u.title, lessons });
  }
  const candidate = {
    id: manifest.id,
    title: manifest.title,
    source: "folder" as const,
    objectivesInferred: false,
    objectives,
    units,
  };
  const parsed = CourseSchema.safeParse(candidate);
  if (!parsed.success) throw new Error(`course invalid: ${parsed.error.message}`);
  const refErrors = validateRefs(parsed.data);
  if (refErrors.length > 0) throw new Error(`unresolved references:\n${refErrors.join("\n")}`);
  return { course: parsed.data, warnings: allWarnings };
}
