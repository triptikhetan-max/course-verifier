import { describe, expect, it } from "vitest";
import { CHECK_IDS, makeFinding, isCheckId, verdictPrefix } from "../../src/agents/tools/verdicts.js";

const ref = { file: "lessons/L1.md", start: 3, end: 9 };

describe("verdict table", () => {
  it("covers every check id", () => {
    for (const id of CHECK_IDS) {
      const f = makeFinding(id, { claim: "x", evidence: [{ sourceRef: ref, quote: "q" }] });
      expect(f.checkId).toBe(id);
      expect(["blocking", "advisory"]).toContain(f.severity);
    }
  });

  it("assigns blocking to stated-not-taught and advisory to taught-not-assessed", () => {
    const a = makeFinding("stated-not-taught", { lessonId: "L1", claim: "O1", evidence: [] });
    const b = makeFinding("taught-not-assessed", { lessonId: "L1", claim: "O1", evidence: [] });
    expect(a.severity).toBe("blocking");
    expect(b.severity).toBe("advisory");
    expect(a.lessonId).toBe("L1");
    expect(a.message).toContain("O1");
  });

  // The aggregator strips verdictPrefix back off a message to recover the claim, so for every
  // check the prefix must be exactly the part of the message that comes before the claim.
  it("keeps verdictPrefix an exact prefix of every message", () => {
    for (const id of CHECK_IDS) {
      expect(makeFinding(id, { claim: "ZZZ", evidence: [] }).message).toBe(`${verdictPrefix(id)}ZZZ`);
    }
  });

  it("recognises check ids", () => {
    expect(isCheckId("item-clue-leak")).toBe(true);
    expect(isCheckId("made-up")).toBe(false);
  });
});
