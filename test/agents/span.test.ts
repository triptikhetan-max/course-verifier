import { describe, expect, it } from "vitest";
import { findSpan } from "../../src/agents/tools/span.js";

const TEXT = "The Subject   of a sentence. In “The dog barks”, the subject is “dog”.";

/** Every span must slice back to real source text, which is the whole point of returning offsets. */
function slice(quote: string): string | undefined {
  const span = findSpan(TEXT, quote);
  return span ? TEXT.slice(span.start, span.end) : undefined;
}

describe("findSpan", () => {
  it("matches across a case difference and returns the source's own casing", () => {
    expect(slice("the subject")).toBe("The Subject");
  });

  it("matches across a whitespace run and returns the source's own spacing", () => {
    expect(slice("Subject of a sentence")).toBe("Subject   of a sentence");
  });

  it("matches a straight quote against curly source punctuation", () => {
    expect(slice('In "The dog barks"')).toBe("In “The dog barks”");
  });

  it("returns undefined when the quote is not there", () => {
    expect(findSpan(TEXT, "elephants on the desk")).toBeUndefined();
  });

  it("returns undefined for an empty quote", () => {
    expect(findSpan(TEXT, "   ")).toBeUndefined();
  });
});
