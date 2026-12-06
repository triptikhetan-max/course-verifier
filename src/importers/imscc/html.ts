const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, body: string) => {
    if (body.startsWith("#x") || body.startsWith("#X")) return String.fromCodePoint(parseInt(body.slice(2), 16));
    if (body.startsWith("#")) return String.fromCodePoint(parseInt(body.slice(1), 10));
    return ENTITIES[body.toLowerCase()] ?? m;
  });
}

/**
 * Text a reader would see: head, style and script are dropped, block-level closes become
 * paragraph breaks, inline tags vanish, entities decode, whitespace inside a paragraph collapses.
 */
export function stripHtml(html: string): string {
  const withoutHidden = html.replace(/<(head|style|script)\b[\s\S]*?<\/\1\s*>/gi, "");
  const withBreaks = withoutHidden
    .replace(/<\s*br\s*\/?\s*>/gi, "\n\n")
    // Cells sit side by side on a row, so they are separated by a space, not a paragraph break.
    .replace(/<\s*\/\s*(td|th)\s*>/gi, " ")
    .replace(/<\s*\/\s*(p|h[1-6]|li|div|article|section|tr|blockquote|pre)\s*>/gi, "\n\n")
    .replace(/<[^>]+>/g, "");
  return decodeEntities(withBreaks)
    .split(/\n{2,}/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter((p) => p !== "")
    .join("\n\n");
}

/** Text that is already plain: entities decode and whitespace collapses, but no markup is stripped. */
export function plainText(text: string): string {
  return decodeEntities(text).replace(/\s+/g, " ").trim();
}
