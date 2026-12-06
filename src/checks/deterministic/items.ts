import { CONFIG } from "../../config.js";
import type { Finding } from "../../model/finding.js";
import { allLessons, type Course, type Item, type Lesson } from "../../model/schema.js";
import { makeFinding } from "../../agents/tools/verdicts.js";

/**
 * An item's sourceRef is anchored on its stem, so the stem is the one span that quotes back
 * exactly. Option text belongs in the claim, where it does not have to match the source.
 */
function stemEvidence(item: Item) {
  return [{ sourceRef: item.sourceRef, quote: item.stem }];
}

/** Whole-word, case-insensitive, Unicode-aware phrase match. An empty needle never matches. */
function containsPhrase(haystack: string, needle: string): boolean {
  const phrase = needle.trim();
  if (phrase === "") return false;
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "iu").test(haystack);
}

function checkItem(lesson: Lesson, item: Item): Finding[] {
  const out: Finding[] = [];
  const base = { lessonId: lesson.id, itemId: item.id };
  const key = item.options.find((o) => o.id === item.keyId);

  if (!key) {
    out.push(makeFinding("item-key-unresolved", { ...base, claim: `keyId ${item.keyId}`, evidence: stemEvidence(item) }));
  }

  const seen = new Map<string, string>();
  for (const o of item.options) {
    const norm = o.text.trim().toLowerCase();
    if (norm === "") {
      out.push(makeFinding("item-empty-option", { ...base, claim: `option ${o.id}`, evidence: stemEvidence(item) }));
      continue;
    }
    const prior = seen.get(norm);
    if (prior) {
      out.push(makeFinding("item-duplicate-option", { ...base, claim: `options ${prior} and ${o.id} both read "${o.text.trim()}"`, evidence: stemEvidence(item) }));
    } else {
      seen.set(norm, o.id);
    }
  }

  // Clue leak: the stem quotes the key but none of the distractors. Items that quote every
  // option (for example "find the subject of this sentence") are fine.
  if (key && key.text.trim() !== "") {
    const keyInStem = containsPhrase(item.stem, key.text);
    const distractorInStem = item.options.some((o) => o.id !== key.id && containsPhrase(item.stem, o.text));
    if (keyInStem && !distractorInStem) {
      out.push(makeFinding("item-clue-leak", { ...base, claim: `key ${key.id} "${key.text}" appears in the stem and no distractor does`, evidence: stemEvidence(item) }));
    }
  }

  if (key && key.text.length > 0) {
    const longest = item.options.reduce((m, o) => Math.max(m, o.text.length), 0);
    if (longest > CONFIG.optionLengthRatio * key.text.length) {
      out.push(makeFinding("item-option-length", { ...base, claim: `longest option is ${longest} chars, key "${key.text}" is ${key.text.length}`, evidence: stemEvidence(item) }));
    }
  }

  if (item.objectiveIds.length === 0) {
    out.push(makeFinding("item-no-objective", { ...base, claim: item.id, evidence: stemEvidence(item) }));
  }
  return out;
}

export function checkItems(course: Course): Finding[] {
  return allLessons(course).flatMap((lesson) => lesson.items.flatMap((item) => checkItem(lesson, item)));
}
