import { readFile } from "node:fs/promises";
import { strFromU8, unzipSync } from "fflate";

export const MANIFEST_ENTRY = "imsmanifest.xml";

/** Every entry of the cartridge as text, keyed by its path inside the zip. */
export async function readCartridge(file: string): Promise<Map<string, string>> {
  const bytes = new Uint8Array(await readFile(file));
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(bytes);
  } catch (err) {
    throw new Error(`${file}: not a zip archive (${err instanceof Error ? err.message : String(err)})`);
  }
  const out = new Map<string, string>();
  for (const [name, data] of Object.entries(entries)) {
    if (name.endsWith("/")) continue;
    out.set(name, strFromU8(data));
  }
  if (!out.has(MANIFEST_ENTRY)) throw new Error(`${file}: no ${MANIFEST_ENTRY} at the cartridge root`);
  return out;
}
