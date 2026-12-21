import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import checksums from "./cairo-20261220.json";

const release = "https://github.com/AliOmarAbdelhady/RescueVision/releases/download/cairo-basemap-20261220/";
const limit = 32 * 1024 * 1024;

export function destination(file: string) {
  if (file === "basemap.pmtiles") return "maps/basemap.pmtiles";
  if (file === "OFL.txt") return "NotoSans-OFL.txt";
  if (/^\d{1,5}-\d{1,5}\.pbf$/.test(file)) return "maps/fonts/Noto Sans Regular/" + file;
  throw new Error("Unexpected public map file");
}

export async function verifiedAsset(response: Response, expected: string) {
  if (!response.ok || !response.body) throw new Error("Map download failed: " + String(response.status));
  const reader = response.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const part = await reader.read();
    if (part.done) break;
    size += part.value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new RangeError("Map asset exceeds size limit");
    }
    parts.push(part.value);
  }
  const bytes = Buffer.concat(parts);
  if (createHash("sha256").update(bytes).digest("hex") !== expected) throw new Error("Map checksum mismatch");
  return bytes;
}

// Use an explicit list, never the full release contents or any local demo data.
export async function installMap(root: string) {
  for (const [file, digest] of Object.entries(checksums)) {
    const path = join(root, destination(file));
    const response = await fetch(release + file, { signal: AbortSignal.timeout(120_000) });
    const bytes = await verifiedAsset(response, digest);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, bytes);
  }
}
