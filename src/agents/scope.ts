/**
 * Lives apart from `./types.js` so the tools can name a scope without importing the agent
 * definition that imports them back.
 */
export type Scope =
  | { kind: "lesson"; lessonId: string }
  | { kind: "items"; lessonId: string; itemIds: string[] }
  | { kind: "course" };

export function describeScope(scope: Scope): string {
  if (scope.kind === "lesson") return `lesson ${scope.lessonId}`;
  if (scope.kind === "items") return `items ${scope.itemIds.join(",")} in ${scope.lessonId}`;
  return "course";
}
