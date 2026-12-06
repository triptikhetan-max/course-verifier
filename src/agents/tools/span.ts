import type { SourceRef } from "../../model/schema.js";

/** Curly punctuation folds to its ASCII twin so a retyped quote still matches the source. */
const FOLD: Record<string, string> = {
  "‘": "'",
  "’": "'",
  "‚": "'",
  "“": '"',
  "”": '"',
  "„": '"',
  "–": "-",
  "—": "-",
};

/** The normalised string plus, for every normalised character, its index in the original. */
type Mapped = { text: string; index: number[] };

function map(input: string): Mapped {
  let text = "";
  const index: number[] = [];
  let pendingSpace = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i]!;
    if (/\s/.test(ch)) {
      pendingSpace = text.length > 0;
      continue;
    }
    if (pendingSpace) {
      text += " ";
      index.push(i);
      pendingSpace = false;
    }
    const folded = (FOLD[ch] ?? ch).toLowerCase();
    text += folded;
    for (let n = 0; n < folded.length; n++) index.push(i);
  }
  return { text, index };
}

/** Case-folded, whitespace-collapsed form. Comparing two of these compares meaning, not typing. */
export function normalise(input: string): string {
  return map(input).text;
}

/**
 * Where `quote` sits inside `text`, as offsets into the original `text` — so the caller can slice
 * the source's own casing and spacing back out instead of trusting what the model typed.
 */
export function findSpan(text: string, quote: string): { start: number; end: number } | undefined {
  const needle = normalise(quote);
  if (needle === "") return undefined;
  const haystack = map(text);
  const at = haystack.text.indexOf(needle);
  if (at < 0) return undefined;
  const start = haystack.index[at];
  const last = haystack.index[at + needle.length - 1];
  if (start === undefined || last === undefined) return undefined;
  return { start, end: last + 1 };
}

/**
 * Narrow a whole-element ref down to the quoted span, but only when the ref really does cover
 * exactly that text — an importer that fell back to a wider anchor keeps the anchor it has.
 */
export function narrow(ref: SourceRef, text: string, span: { start: number; end: number }): SourceRef {
  if (ref.end - ref.start !== text.length) return ref;
  return { file: ref.file, start: ref.start + span.start, end: ref.start + span.end };
}
