import { z } from "zod";
import { CONFIG } from "../../config.js";
import { allLessons, type Item } from "../../model/schema.js";
import { findItem, findLesson } from "./lookup.js";
import { defineTool, fail, ok, type AnyTool, type ToolContext, type ToolDef } from "./types.js";

function viewItem(item: Item, blind: boolean) {
  const base = { id: item.id, stem: item.stem, options: item.options, objectiveIds: item.objectiveIds };
  if (blind) return base;
  return { ...base, keyId: item.keyId, ...(item.rationale !== undefined ? { rationale: item.rationale } : {}) };
}

const listLessons: ToolDef<Record<string, never>> = {
  name: "listLessons",
  description: "List every lesson in course order with its unit, title, and objectives.",
  schema: z.strictObject({}),
  handler: (_input, ctx) =>
    ok(
      ctx.course.units.flatMap((u) =>
        u.lessons.map((l) => ({ id: l.id, unitId: u.id, title: l.title, objectives: l.objectives.map((o) => ({ id: o.id, text: o.text })) })),
      ),
    ),
};

const getLesson: ToolDef<{ lessonId: string }> = {
  name: "getLesson",
  description: "Get one lesson: objectives, prerequisites, content blocks (id, kind, text), and items.",
  schema: z.strictObject({
    lessonId: z.string().describe("Id of the lesson to fetch, as listed by listLessons (for example L1)."),
  }),
  handler: ({ lessonId }, ctx) => {
    const l = findLesson(ctx.course, lessonId);
    if (!l) return fail(`unknown lessonId ${lessonId}`);
    return ok({
      id: l.id,
      title: l.title,
      objectives: l.objectives.map((o) => ({ id: o.id, text: o.text })),
      prerequisites: l.prerequisites,
      content: l.content.map((b) => ({ id: b.id, kind: b.kind, text: b.text })),
      items: l.items.map((i) => viewItem(i, ctx.blind)),
    });
  },
};

const getItem: ToolDef<{ itemId: string }> = {
  name: "getItem",
  description: "Get one assessment item and the id of the lesson it belongs to.",
  schema: z.strictObject({
    itemId: z.string().describe("Id of the assessment item to fetch, as listed by getLesson (for example L1.i1)."),
  }),
  handler: ({ itemId }, ctx) => {
    const hit = findItem(ctx.course, itemId);
    if (!hit) return fail(`unknown itemId ${itemId}`);
    return ok({ lessonId: hit.lesson.id, ...viewItem(hit.item, ctx.blind) });
  },
};

const searchCourse: ToolDef<{ query: string }> = {
  name: "searchCourse",
  description: "Case-insensitive substring search over every content block and item stem. Returns lessonId, blockId or itemId, and a snippet.",
  schema: z.strictObject({
    query: z.string().describe("Non-empty substring to look for; matching is case-insensitive and literal, not a regex."),
  }),
  handler: ({ query }, ctx) => {
    if (query.trim() === "") return fail("query must not be empty");
    const q = query.toLowerCase();
    const pad = CONFIG.searchSnippetRadius;
    const hits: Array<{ lessonId: string; blockId?: string; itemId?: string; snippet: string }> = [];
    for (const lesson of allLessons(ctx.course)) {
      for (const b of lesson.content) {
        const at = b.text.toLowerCase().indexOf(q);
        if (at >= 0) hits.push({ lessonId: lesson.id, blockId: b.id, snippet: b.text.slice(Math.max(0, at - pad), at + q.length + pad) });
      }
      for (const it of lesson.items) {
        const at = it.stem.toLowerCase().indexOf(q);
        if (at >= 0) hits.push({ lessonId: lesson.id, itemId: it.id, snippet: it.stem.slice(Math.max(0, at - pad), at + q.length + pad) });
      }
      if (hits.length >= CONFIG.searchResultLimit) break;
    }
    return ok(hits.slice(0, CONFIG.searchResultLimit));
  },
};

const getItemTool = defineTool(getItem);

export const readTools: AnyTool[] = [defineTool(listLessons), defineTool(getLesson), getItemTool, defineTool(searchCourse)];

/** getLesson already returns a lesson's items, so an item-scoped agent has no use for getItem. */
export const readToolsWithoutGetItem: AnyTool[] = readTools.filter((t) => t !== getItemTool);
