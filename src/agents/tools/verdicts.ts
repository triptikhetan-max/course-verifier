import type { CheckId } from "../../model/checks.js";
import type { Confidence, Evidence, Finding, Severity } from "../../model/finding.js";

export { CHECK_IDS, isCheckId } from "../../model/checks.js";
export type { CheckId } from "../../model/checks.js";

type Verdict = { severity: Severity; confidence: Confidence; message: (claim: string) => string };

/** The only place severity is assigned. Agents and deterministic checks both go through here. */
const VERDICTS: Record<CheckId, Verdict> = {
  "stated-not-taught": { severity: "blocking", confidence: "high", message: (c) => `Objective stated but not taught: ${c}` },
  "taught-not-assessed": { severity: "advisory", confidence: "high", message: (c) => `Objective taught but not assessed: ${c}` },
  "assessed-not-taught": { severity: "blocking", confidence: "high", message: (c) => `Item assesses a skill the lesson does not teach: ${c}` },
  "key-not-recoverable": { severity: "advisory", confidence: "low", message: (c) => `Key not recoverable from the lesson by a blind solver: ${c}` },
  "distractor-implausible": { severity: "advisory", confidence: "low", message: (c) => `Distractor judged implausible: ${c}` },
  "item-weak-distractors": { severity: "advisory", confidence: "high", message: (c) => `Two or more distractors judged implausible: ${c}` },
  "assumed-before-introduced": { severity: "advisory", confidence: "high", message: (c) => `Concept assumed before it is introduced: ${c}` },
  "science-rubric": { severity: "advisory", confidence: "high", message: (c) => `Learning-science rubric below threshold: ${c}` },
  "science-rubric-low-confidence": { severity: "advisory", confidence: "low", message: (c) => `Learning-science rubric below threshold (counting-style key, low confidence): ${c}` },
  "item-key-unresolved": { severity: "blocking", confidence: "high", message: (c) => `Key does not match any option: ${c}` },
  "item-option-length": { severity: "advisory", confidence: "high", message: (c) => `Option lengths are unbalanced: ${c}` },
  "item-clue-leak": { severity: "blocking", confidence: "high", message: (c) => `Stem gives away the key: ${c}` },
  "item-duplicate-option": { severity: "blocking", confidence: "high", message: (c) => `Duplicate option text: ${c}` },
  "item-empty-option": { severity: "blocking", confidence: "high", message: (c) => `Empty option: ${c}` },
  "item-no-objective": { severity: "advisory", confidence: "high", message: (c) => `Item is not tied to any objective: ${c}` },
  "course-objective-untaught": { severity: "blocking", confidence: "high", message: (c) => `Course objective promised but never taught: ${c}` },
  "prereq-before-introduced": { severity: "blocking", confidence: "high", message: (c) => `Prerequisite used before it is introduced: ${c}` },
  "duplicate-coverage": { severity: "advisory", confidence: "high", message: (c) => `Objective taught repeatedly but never assessed: ${c}` },
};

/** The fixed part of a check's message, so an aggregator can strip it back off to get the claim. */
export function verdictPrefix(checkId: CheckId): string {
  return VERDICTS[checkId].message("");
}

export type FindingInput = { lessonId?: string; itemId?: string; claim: string; evidence: Evidence[] };

export function makeFinding(checkId: CheckId, input: FindingInput): Finding {
  const v = VERDICTS[checkId];
  const finding: Finding = {
    checkId,
    severity: v.severity,
    confidence: v.confidence,
    message: v.message(input.claim),
    evidence: input.evidence,
  };
  if (input.lessonId !== undefined) finding.lessonId = input.lessonId;
  if (input.itemId !== undefined) finding.itemId = input.itemId;
  return finding;
}
