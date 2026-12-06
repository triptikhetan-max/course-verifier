export type Effort = "low" | "medium" | "high" | "xhigh" | "max";

const EFFORTS: readonly Effort[] = ["low", "medium", "high", "xhigh", "max"];

export const CONFIG = {
  defaultModel: "claude-opus-5",
  defaultEffort: "high" as Effort,
  maxTokensPerTurn: 16000,
  defaultBudgetTokens: 2_000_000,
  concurrency: 4,
  apiRetries: 3,
  retryBaseMs: 1000,
  cacheDir: ".verifier-cache",
  outDir: "verifier-out",
  optionLengthRatio: 1.2,
  duplicateCoverageMinLessons: 3,
  searchResultLimit: 20,
  searchSnippetRadius: 40,
  alignmentMaxTurns: 12,
  itemsBatchSize: 4,
  itemsMaxTurns: 24,
  coverageMaxTurns: 10,
  weakDistractorMin: 2,
  scienceMaxTurns: 10,
  rubricPath: "rubrics/learning-science.json",
  /** Multiplier that keeps a prompt version and a rubric hash apart in one cache key number. */
  promptVersionStride: 100_000_000,
  /** File extensions a cartridge may carry; Canvas exports are sometimes renamed to .zip. */
  cartridgeExtensions: [".imscc", ".zip"],
  /** Only these webcontent extensions are pages; anything else linked from a module is an attachment. */
  cartridgePageExtensions: [".html", ".htm", ".xhtml"],
  maxRejectionsPerClaim: 1,
  minQuoteChars: 10,
  generatorMaxTokens: 16000,
  generatorEffort: "medium" as Effort,
} as const;

export type EnvConfig = { model: string; effort: Effort };

export function readEnvConfig(env: Record<string, string | undefined>): EnvConfig {
  const model = env["VERIFIER_MODEL"] ?? CONFIG.defaultModel;
  const rawEffort = env["VERIFIER_EFFORT"];
  const effort = EFFORTS.find((e) => e === rawEffort) ?? CONFIG.defaultEffort;
  return { model, effort };
}
