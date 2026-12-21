import { expect, test, vi } from "vitest";
import { entriesOf, fromEntries, fromFiles, limits } from "./selection";

const photo = (name: string, size = 4) => new File([new Uint8Array(size)], name);
const leaf = (path: string, file?: File) => ({ isFile: true, isDirectory: false, fullPath: path, name: path.split("/").pop() ?? "",
  file: (ok: (file: File) => void, fail: (error: Error) => void) => {
    if (file) ok(file); else fail(new DOMException("gone", "NotReadableError"));
  } }) as unknown as FileSystemEntry;
const folder = (path: string, children: FileSystemEntry[], page = 2) => ({ isFile: false, isDirectory: true, fullPath: path,
  name: path.split("/").pop() ?? "", createReader: () => {
    let at = 0;
    return { readEntries: (ok: (entries: FileSystemEntry[]) => void) => { ok(children.slice(at, at += page)); } };
  } }) as unknown as FileSystemEntry;
const signal = () => new AbortController().signal;

test("reads every page of nested folders and keeps the paths", async () => {
  const flight = folder("/day/flight", ["c", "a", "b"].map(name => leaf("/day/flight/" + name + ".jpg", photo(name + ".jpg"))));
  const { files, skipped } = await fromEntries([folder("/day", [flight, leaf("/day/map.zip", photo("map.zip"))])], signal());
  expect(files.map(item => item.path)).toEqual(["day/flight/a.jpg", "day/flight/b.jpg", "day/flight/c.jpg", "day/map.zip"]);
  expect(skipped).toEqual([]);
});

test("explains every file it leaves out", async () => {
  const { files, skipped } = await fromEntries([leaf("/.DS_Store", photo(".DS_Store")), leaf("/__MACOSX/x.jpg", photo("x.jpg")),
    leaf("/empty.jpg", photo("empty.jpg", 0)), leaf("/broken.jpg"), leaf("/good.jpg", photo("good.jpg"))], signal());
  expect(files.map(item => item.path)).toEqual(["good.jpg"]);
  expect(skipped).toEqual([{ path: ".DS_Store", reason: "hidden" }, { path: "__MACOSX/x.jpg", reason: "hidden" },
    { path: "empty.jpg", reason: "empty" }, { path: "broken.jpg", reason: "unreadable" }]);
});

test("holds each limit at the edge and one over", () => {
  const max = { ...limits, files: 3, fileBytes: 5, batchBytes: 11 };
  const sizes = (...list: number[]) => fromFiles(list.map((size, i) => photo(String(i) + ".jpg", size)), max);
  expect(sizes(5, 5, 1).skipped).toEqual([]);
  expect(sizes(6).skipped).toEqual([{ path: "0.jpg", reason: "tooLarge" }]);
  expect(sizes(5, 5, 2).skipped).toEqual([{ path: "2.jpg", reason: "tooMany" }]);
  expect(sizes(1, 1, 1, 1).skipped).toEqual([{ path: "3.jpg", reason: "tooMany" }]);
});

test("a folder picker keeps its relative path", () => {
  const file = photo("a.jpg");
  Object.defineProperty(file, "webkitRelativePath", { value: "flight/a.jpg" });
  expect(fromFiles([file]).files[0]?.path).toBe("flight/a.jpg");
});

test("stops when the person cancels", async () => {
  const controller = new AbortController();
  controller.abort();
  await expect(fromEntries([leaf("/a.jpg", photo("a.jpg"))], controller.signal)).rejects.toThrow();
});

test("takes the dropped entries synchronously and ignores dragged text", () => {
  const entry = leaf("/a.jpg", photo("a.jpg"));
  const read = vi.fn(() => entry);
  const items = [{ kind: "string", webkitGetAsEntry: vi.fn() }, { kind: "file", webkitGetAsEntry: read }];
  expect(entriesOf({ items } as unknown as DataTransfer)).toEqual([entry]);
  expect(read).toHaveBeenCalledOnce();
});
