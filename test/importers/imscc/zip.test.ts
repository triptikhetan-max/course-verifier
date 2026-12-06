import { describe, expect, it } from "vitest";
import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { readCartridge } from "../../../src/importers/imscc/zip.js";
import { sampleCartridge } from "../../helpers/cartridge.js";

describe("readCartridge", () => {
  it("returns every entry as text keyed by its path", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "cc-"));
    const file = path.join(dir, "sample.imscc");
    await writeFile(file, sampleCartridge());
    const entries = await readCartridge(file);
    expect([...entries.keys()].sort()).toEqual(["imsmanifest.xml", "res_quiz1/assessment_meta.xml", "res_quiz1/res_quiz1.xml", "video.xml", "wiki_content/agreement.html", "wiki_content/orphan.html", "wiki_content/subject.html"]);
    expect(entries.get("imsmanifest.xml")).toContain("<manifest");
  });

  it("throws a clear error for a file that is not a zip", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "cc-"));
    const file = path.join(dir, "bad.imscc");
    await writeFile(file, "not a zip");
    await expect(readCartridge(file)).rejects.toThrow("not a zip");
  });

  it("throws when imsmanifest.xml is missing", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "cc-"));
    const file = path.join(dir, "nomanifest.imscc");
    const { buildCartridge } = await import("../../helpers/cartridge.js");
    await writeFile(file, buildCartridge({ "a.html": "<p>x</p>" }));
    await expect(readCartridge(file)).rejects.toThrow("imsmanifest.xml");
  });
});
