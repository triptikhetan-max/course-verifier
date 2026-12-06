import type { Finding } from "../model/finding.js";
import type { Diagnostics, Report } from "./build.js";

function renderFinding(f: Finding): string {
  const on = f.itemId === undefined ? "" : ` on ${f.itemId}`;
  const lines = [`- **${f.checkId}**${on} (${f.severity}, ${f.confidence} confidence): ${f.message}`];
  for (const e of f.evidence) {
    lines.push(`  - "${e.quote}" at ${e.sourceRef.file}:${e.sourceRef.start}-${e.sourceRef.end}`);
  }
  return lines.join("\n");
}

/** Findings of the same check read together; checks keep the order they first appear in. */
function groupByCheck(findings: Finding[]): Finding[] {
  const groups = new Map<string, Finding[]>();
  for (const f of findings) {
    const group = groups.get(f.checkId);
    if (group) group.push(f);
    else groups.set(f.checkId, [f]);
  }
  return [...groups.values()].flat();
}

function renderDiagnostics(d: Diagnostics): string[] {
  if (d.cacheHits === 0 && d.rejections.length === 0 && d.toolErrors.length === 0 && d.runWarnings.length === 0) return [];
  const out = ["", "## Diagnostics", "", `Cache hits: ${d.cacheHits}`, `Rejected submissions: ${d.rejections.length}`];
  for (const r of d.rejections) {
    out.push(`- ${r.checkId} "${r.claim}": ${r.reason}${r.dropped ? " (dropped)" : ""}`);
  }
  if (d.toolErrors.length > 0) out.push("", "Tool errors:", ...d.toolErrors.map((e) => `- ${e}`));
  if (d.runWarnings.length > 0) out.push("", "Run warnings:", ...d.runWarnings.map((w) => `- ${w}`));
  return out;
}

export function renderMarkdown(r: Report): string {
  const out: string[] = [`# Verdict: ${r.verdict}`];
  if (r.skips.length > 0) out.push("", `${r.skips.length} scope(s) were not checked; see Skipped below.`);
  out.push("", `Course: ${r.courseTitle} (${r.courseId})`);
  if (r.objectivesInferred) out.push("", "> Note: objectives were inferred from module titles by the importer. Alignment findings are only as good as those inferred objectives.");
  out.push("", `Blocking: ${r.counts.blocking} · Advisory: ${r.counts.advisory}`);
  const byCheck = Object.entries(r.counts.byCheck).map(([k, v]) => `${k}: ${v}`);
  if (byCheck.length > 0) out.push("", "By check: " + byCheck.join(", "));
  out.push("", `Tokens used: ${r.usage.inputTokens} in, ${r.usage.outputTokens} out`);

  if (r.importerWarnings.length > 0) out.push("", "## Importer warnings", "", ...r.importerWarnings.map((w) => `- ${w}`));
  if (r.courseFindings.length > 0) out.push("", "## Course-level findings", "", ...r.courseFindings.map(renderFinding));
  for (const l of r.lessons) out.push("", `## Lesson ${l.lessonId}: ${l.title}`, "", ...groupByCheck(l.findings).map(renderFinding));
  if (r.skips.length > 0) out.push("", "## Skipped", "", ...r.skips.map((s) => `- ${s.agentId} on ${s.scope}: ${s.reason}`));
  out.push(...renderDiagnostics(r.diagnostics));
  out.push("", "This report ends at a human. PASS means worth a person's review, not publish.", "");
  return out.join("\n");
}
