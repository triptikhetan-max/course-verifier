import type { Course } from "../model/schema.js";
import type { Finding } from "../model/finding.js";
import type { CheckId } from "./tools/verdicts.js";
import type { AnyTool } from "./tools/types.js";
import type { Scope } from "./scope.js";

export { describeScope } from "./scope.js";
export type { Scope } from "./scope.js";

export type AgentDef = {
  id: string;
  promptVersion: number;
  checkIds: CheckId[];
  /**
   * Ids the generic submitFinding tool may accept; defaults to checkIds. Ids owned by a
   * purpose-built tool are listed in checkIds only.
   */
  submitCheckIds?: readonly CheckId[];
  blind: boolean;
  maxTurns: number;
  system: string;
  tools: AnyTool[];
  buildScopes: (course: Course) => Scope[];
  userPrompt: (scope: Scope) => string;
  /** Optional per-run pass over the verified findings, for families that aggregate. */
  postProcess?: (findings: Finding[]) => Finding[];
};
