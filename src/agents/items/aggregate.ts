import { CONFIG } from "../../config.js";
import type { Evidence, Finding } from "../../model/finding.js";
import { makeFinding, verdictPrefix } from "../tools/verdicts.js";

const RAW = "distractor-implausible";

/** Two distractors judged on the same quote are one piece of evidence, not two. */
function dedupe(evidence: Evidence[]): Evidence[] {
  const seen = new Set<string>();
  return evidence.filter((e) => {
    const key = `${e.sourceRef.file}:${e.sourceRef.start}:${e.sourceRef.end}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * One implausible distractor is noise; two or more on the same item is a weak item. Collapse the
 * per-distractor submissions into one finding per item and drop the singles.
 */
export function aggregateDistractors(findings: Finding[]): Finding[] {
  const prefix = verdictPrefix(RAW);
  const kept = findings.filter((f) => f.checkId !== RAW);
  const byItem = new Map<string, Finding[]>();
  for (const f of findings) {
    if (f.checkId !== RAW || f.itemId === undefined) continue;
    byItem.set(f.itemId, [...(byItem.get(f.itemId) ?? []), f]);
  }
  for (const [itemId, group] of byItem) {
    if (group.length < CONFIG.weakDistractorMin) continue;
    const first = group[0]!;
    const claims = group.map((g) => (g.message.startsWith(prefix) ? g.message.slice(prefix.length) : g.message)).join("; ");
    kept.push(
      makeFinding("item-weak-distractors", {
        ...(first.lessonId !== undefined ? { lessonId: first.lessonId } : {}),
        itemId,
        claim: claims,
        evidence: dedupe(group.flatMap((g) => g.evidence)),
      }),
    );
  }
  return kept;
}
