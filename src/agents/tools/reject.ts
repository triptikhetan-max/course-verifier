import { CONFIG } from "../../config.js";
import { fail, type ToolContext, type ToolOutcome } from "./types.js";

/**
 * Every refusal goes through here so it lands in the audit trail. Dropping a repeated
 * (checkId, claim) is best-effort only — an agent can rename the claim and try again, so the
 * real bound on wasted turns is the agent's maxTurns, not this counter.
 *
 * `advice` is what the agent should do next. The default suits a quote the agent can correct;
 * a caller whose rejection cannot be corrected by trying harder should say so instead.
 */
export function rejectClaim(
  ctx: ToolContext,
  checkId: string,
  claim: string,
  reason: string,
  advice = "Fix the quote and resubmit once.",
): ToolOutcome {
  const prior = ctx.sink.rejections.filter((r) => r.checkId === checkId && r.claim === claim).length;
  const dropped = prior >= CONFIG.maxRejectionsPerClaim;
  ctx.sink.rejections.push({ checkId, claim, reason, dropped });
  return fail(dropped ? `${reason}. This claim has been dropped; do not resubmit it.` : `${reason}. ${advice}`);
}
