import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { FindingSchema } from "../../model/finding.js";
import type { Scope } from "../types.js";
import type { LoopStatus } from "./loop.js";

/** Only a completed run is cacheable: any other status saw part of the scope, not all of it. */
const COMPLETED = "completed" satisfies LoopStatus;

const CachedResultSchema = z.object({
  status: z.literal(COMPLETED),
  findings: z.array(FindingSchema),
});

export type CachedResult = z.infer<typeof CachedResultSchema>;

export class ResultCache {
  constructor(private readonly dir: string) {}

  private file(agentId: string, version: number, scope: Scope, contentHash: string): string {
    const material = `${agentId}|${version}|${JSON.stringify(scope)}|${contentHash}`;
    return path.join(this.dir, `${createHash("sha256").update(material).digest("hex")}.json`);
  }

  async get(agentId: string, version: number, scope: Scope, contentHash: string): Promise<CachedResult | undefined> {
    try {
      const raw: unknown = JSON.parse(await readFile(this.file(agentId, version, scope, contentHash), "utf8"));
      const parsed = CachedResultSchema.safeParse(raw);
      return parsed.success ? parsed.data : undefined;
    } catch {
      return undefined;
    }
  }

  async set(agentId: string, version: number, scope: Scope, contentHash: string, result: CachedResult): Promise<void> {
    await mkdir(this.dir, { recursive: true });
    await writeFile(this.file(agentId, version, scope, contentHash), JSON.stringify(result), "utf8");
  }
}
