import { describe, expect, it } from "vitest";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { ResultCache } from "../../src/agents/runtime/cache.js";

describe("ResultCache", () => {
  it("misses, then hits after set, keyed by agent, version, scope, and content hash", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "vcache-"));
    const cache = new ResultCache(dir);
    const scope = { kind: "lesson" as const, lessonId: "L1" };
    expect(await cache.get("alignment", 1, scope, "h1")).toBeUndefined();
    await cache.set("alignment", 1, scope, "h1", { status: "completed", findings: [] });
    expect(await cache.get("alignment", 1, scope, "h1")).toEqual({ status: "completed", findings: [] });
    expect(await cache.get("alignment", 2, scope, "h1")).toBeUndefined();
    expect(await cache.get("alignment", 1, scope, "h2")).toBeUndefined();
  });
});
