export const CHECK_IDS = [
  // alignment agent
  "stated-not-taught",
  "taught-not-assessed",
  "assessed-not-taught",
  // items agent
  "key-not-recoverable",
  "distractor-implausible",
  "item-weak-distractors",
  // coverage agent
  "assumed-before-introduced",
  // science agent
  "science-rubric",
  "science-rubric-low-confidence",
  // deterministic item rules
  "item-key-unresolved",
  "item-option-length",
  "item-clue-leak",
  "item-duplicate-option",
  "item-empty-option",
  "item-no-objective",
  // deterministic coverage rules
  "course-objective-untaught",
  "prereq-before-introduced",
  "duplicate-coverage",
] as const;

export type CheckId = (typeof CHECK_IDS)[number];

export function isCheckId(value: string): value is CheckId {
  return (CHECK_IDS as readonly string[]).includes(value);
}
