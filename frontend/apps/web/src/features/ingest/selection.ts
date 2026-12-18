// Collect what a person dropped or picked. Names and paths stay in the browser until the batch asks for them.
export interface Picked { path: string; file: File }
export type Skip = "hidden" | "empty" | "tooLarge" | "tooMany" | "unreadable";
export interface Selection { files: Picked[]; skipped: { path: string; reason: Skip }[] }

export const limits = { files: 10_000, fileBytes: 2 * 1024 ** 3, batchBytes: 50 * 1024 ** 3 };
const clutter = new Set(["thumbs.db", "desktop.ini", "__macosx"]);
const hidden = (path: string) => path.split("/").some(part => part.startsWith(".") || clutter.has(part.toLowerCase()));

function collector(max: typeof limits, report?: (count: number) => void) {
  const result: Selection = { files: [], skipped: [] };
  let bytes = 0;
  const skip = (path: string, reason: Skip) => { result.skipped.push({ path, reason }); };
  const take = (path: string, file: File) => {
    if (hidden(path)) { skip(path, "hidden"); return; }
    if (!file.size) { skip(path, "empty"); return; }
    if (file.size > max.fileBytes) { skip(path, "tooLarge"); return; }
    if (result.files.length >= max.files || bytes + file.size > max.batchBytes) { skip(path, "tooMany"); return; }
    bytes += file.size;
    result.files.push({ path, file });
    if (result.files.length % 100 === 0) report?.(result.files.length);
  };
  return { result, skip, take, full: () => result.files.length >= max.files };
}

export function fromFiles(list: Iterable<File>, max = limits) {
  const { result, take } = collector(max);
  for (const file of list) take(file.webkitRelativePath || file.name, file);
  return result;
}

// Read the entries before the first await. The browser empties the drop after the event.
export function entriesOf(transfer: DataTransfer) {
  return Array.from(transfer.items).flatMap(item => {
    const entry = item.kind === "file" ? item.webkitGetAsEntry() : null;
    return entry ? [entry] : [];
  });
}

const isFile = (entry: FileSystemEntry): entry is FileSystemFileEntry => entry.isFile;
const isFolder = (entry: FileSystemEntry): entry is FileSystemDirectoryEntry => entry.isDirectory;

export async function fromEntries(roots: readonly FileSystemEntry[], signal: AbortSignal, report?: (count: number) => void, max = limits) {
  const { result, take, skip, full } = collector(max, report);
  const pending = [...roots].reverse();
  for (let entry = pending.pop(); entry; entry = pending.pop()) {
    signal.throwIfAborted();
    const path = entry.fullPath.replace(/^\//, "");
    if (full()) { skip(path, "tooMany"); break; }
    if (hidden(path)) { skip(path, "hidden"); continue; }
    try {
      if (isFile(entry)) {
        const item = entry;
        take(path, await new Promise<File>((resolve, reject) => { item.file(resolve, reject); }));
      } else if (isFolder(entry)) {
        // One read returns a page, not the whole folder.
        const reader = entry.createReader();
        const children: FileSystemEntry[] = [];
        for (;;) {
          const page = await new Promise<FileSystemEntry[]>((resolve, reject) => { reader.readEntries(resolve, reject); });
          signal.throwIfAborted();
          if (!page.length) break;
          children.push(...page);
          if (children.length > max.files) break;
        }
        pending.push(...children.sort((a, b) => a.name < b.name ? 1 : -1));
      }
    } catch {
      signal.throwIfAborted();
      skip(path, "unreadable");
    }
  }
  signal.throwIfAborted();
  return result;
}
