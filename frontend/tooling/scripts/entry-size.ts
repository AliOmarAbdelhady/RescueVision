import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { gzipSync } from "node:zlib";
import { z } from "zod";

const dist = resolve(import.meta.dirname, "../../apps/web/dist");
const chunk = z.object({ file: z.string(), imports: z.array(z.string()).optional() });
const manifest = z.record(z.string(), chunk).parse(JSON.parse(readFileSync(resolve(dist, ".vite/manifest.json"), "utf8")));
const visited = new Set<string>();
const files = new Set<string>();

// Count every eager JavaScript import once, even when multiple chunks share
// a dependency. Dynamic imports and styles are outside the initial JS budget.
function visit(key: string) {
  if (visited.has(key)) return;
  visited.add(key);
  const entry = manifest[key];
  if (!entry || !/^assets\/[\w.-]+\.js$/.test(entry.file)) throw new Error("Invalid entry " + key);
  files.add(entry.file);
  for (const next of entry.imports ?? []) visit(next);
}
visit("index.html");
let total = 0;
for (const file of files) {
  const bytes = gzipSync(readFileSync(resolve(dist, file))).byteLength;
  total += bytes;
  process.stdout.write(file + " " + String(bytes) + "\n");
}
const limit = 250 * 1024;
process.stdout.write("W9 initial gzip bytes " + String(total) + " / " + String(limit) + "\n");
if (total > limit) process.exitCode = 1;
