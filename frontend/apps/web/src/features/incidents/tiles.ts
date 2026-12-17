import { Reader, ZipReader, type FileEntry, type CreateReadableOptions } from "@zip.js/zip.js";
import { z } from "zod";

export interface Source { size: number; read: (start: number, length: number) => Promise<ArrayBuffer> }
const mib = 1024 * 1024;
class SelectedRanges extends Reader<Source> {
  constructor(private readonly source: Source) {
    super(source);
    this.size = source.size;
  }
  override createReadable(options?: CreateReadableOptions) {
    return super.createReadable({ ...options, chunkSize: 2 * mib });
  }
  override async readUint8Array(index: number, length: number) {
    if (index >= this.size || !length) return new Uint8Array();
    return new Uint8Array(await this.source.read(index, Math.min(length, this.size - index)));
  }
}

const node = z.object({ content: z.object({ uri: z.string() }).optional(),
  children: z.array(z.unknown()).max(4096).optional() });
function names(raw: ArrayBuffer) {
  const json: unknown = JSON.parse(new TextDecoder().decode(raw));
  const stack = [z.object({ root: z.unknown() }).parse(json).root];
  const links = new Set<string>();
  let remaining = 8192;
  while (stack.length) {
    if (!remaining--) throw new Error("Tileset too large");
    const current = node.parse(stack.pop());
    if (current.content) links.add(current.content.uri);
    stack.push(...(current.children ?? []));
  }
  return Array.from(links);
}

// Follow only validated local content. No extracting files or resolving URLs.
export async function selectedTile(source: Source, index: number, signal: AbortSignal) {
  const zip = new ZipReader(new SelectedRanges(source), { useWebWorkers: false, checkSignature: true });
  try {
    const files = new Map<string, FileEntry>();
    for await (const entry of zip.getEntriesGenerator()) {
      const name = entry.filename;
      if (entry.directory || entry.encrypted || entry.compressionMethod !== 0 ||
        entry.compressedSize !== entry.uncompressedSize || entry.uncompressedSize > 64 * mib ||
        files.size >= 4096 || files.has(name) ||
        (name !== "tileset.json" && !/^([A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.glb$/.test(name))) {
        throw new Error("Invalid archive");
      }
      files.set(name, entry);
    }
    const manifest = files.get("tileset.json");
    if (!manifest || manifest.uncompressedSize > mib) throw new Error("Missing manifest");
    const links = names(await manifest.arrayBuffer({ signal }));
    const name = links[index];
    if (!name || links.length !== files.size - 1 || links.some(link => !link.endsWith(".glb") || !files.has(link))) {
      throw new Error("Invalid content reference");
    }
    const tile = files.get(name);
    if (!tile) throw new Error("Missing tile");
    return { name, count: links.length, bytes: await tile.arrayBuffer({ signal }) };
  } finally {
    await zip.close();
  }
}
