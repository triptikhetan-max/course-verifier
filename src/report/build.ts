import type { Rejection } from "../agents/tools/types.js";
import type { Finding } from "../model/finding.js";
import { allLessons, type Course } from "../model/schema.js";
import type { Skip, Usage } from "../orchestrator/index.js";

export type Verdict = "PASS" | "PASS WITH ADVISORIES" | "FAIL" | "INCOMPLETE";

export type LessonReport = { lessonId: string; title: string; findings: Finding[] };

/** What the run itself did, as opposed to what it found: the audit trail for a reader. */
export type Diagnostics = { rejections: Rejection[]; toolErrors: string[]; runWarnings: string[]; cacheHits: number };

export type Report = {
  courseId: string;
  courseTitle: string;
  objectivesInferred: boolean;
  verdict: Verdict;
  counts: { blocking: number; advisory: number; byCheck: Record<string, number> };
  courseFindings: Finding[];
  lessons: LessonReport[];
  skips: Skip[];
  importerWarnings: string[];
  usage: Usage;
  diagnostics: Diagnostics;
};

export type ReportInput = {
  course: Course;
  findings: Finding[];
  skips: Skip[];
  importerWarnings: string[];
  usage: Usage;
  diagnostics: Diagnostics;
};

/**
 * A skipped scope means part of the course was never looked at, so a clean result from the rest
 * cannot be called a pass. Blocking findings still outrank it: what we did see is already wrong.
 */
function verdictOf(blocking: number, advisory: number, skips: number): Verdict {
  if (blocking > 0) return "FAIL";
  if (skips > 0) return "INCOMPLETE";
  return advisory > 0 ? "PASS WITH ADVISORIES" : "PASS";
}

/**
 * What the process exits with: 2 means the course did not clear the gate (either it failed or it
 * was never fully checked), 0 means it is worth a person's review. A crash or bad arguments exit
 * 1, so a caller can tell "the course is bad" from "the tool did not run".
 */
export function exitCodeFor(verdict: Verdict): number {
  return verdict === "FAIL" || verdict === "INCOMPLETE" ? 2 : 0;
}

export function buildReport(i: ReportInput): Report {
  const blocking = i.findings.filter((f) => f.severity === "blocking").length;
  const advisory = i.findings.length - blocking;
  const byCheck: Record<string, number> = {};
  for (const f of i.findings) byCheck[f.checkId] = (byCheck[f.checkId] ?? 0) + 1;
  const lessons: LessonReport[] = allLessons(i.course)
    .map((l) => ({ lessonId: l.id, title: l.title, findings: i.findings.filter((f) => f.lessonId === l.id) }))
    .filter((l) => l.findings.length > 0);
  return {
    courseId: i.course.id,
    courseTitle: i.course.title,
    objectivesInferred: i.course.objectivesInferred,
    verdict: verdictOf(blocking, advisory, i.skips.length),
    counts: { blocking, advisory, byCheck },
    courseFindings: i.findings.filter((f) => f.lessonId === undefined),
    lessons,
    skips: i.skips,
    importerWarnings: i.importerWarnings,
    usage: i.usage,
    diagnostics: i.diagnostics,
  };
}
