import { CHECK_IDS, type CheckId } from "../../src/model/checks.js";
import type { Course } from "../../src/model/schema.js";
import type { Scope } from "../../src/agents/scope.js";
import { createSink, type ToolContext } from "../../src/agents/tools/types.js";

type CtxOverrides = { blind?: boolean; scope?: Scope; allowedCheckIds?: readonly CheckId[] };

/** A tool context for a course-wide, all-families run; override only what a test cares about. */
export function makeCtx(course: Course, overrides: CtxOverrides = {}): ToolContext {
  return {
    course,
    blind: overrides.blind ?? false,
    sink: createSink(),
    scope: overrides.scope ?? { kind: "course" },
    allowedCheckIds: overrides.allowedCheckIds ?? CHECK_IDS,
  };
}
