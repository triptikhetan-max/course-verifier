import type { Finding } from "../../model/finding.js";
import type { Course } from "../../model/schema.js";
import { checkItems } from "./items.js";
import { checkCoverage } from "./coverage.js";

export function runDeterministic(course: Course): Finding[] {
  return [...checkItems(course), ...checkCoverage(course)];
}
