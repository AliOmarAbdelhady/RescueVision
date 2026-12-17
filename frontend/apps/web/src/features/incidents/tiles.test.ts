import { TextReader, Uint8ArrayWriter, ZipWriter } from "@zip.js/zip.js";
import { expect, test } from "vitest";
import { selectedTile } from "./tiles";

async function archive(uri: string, level = 0) {
  const zip = new ZipWriter(new Uint8ArrayWriter(), { useWebWorkers: false, level });
  await zip.add("tileset.json", new TextReader(JSON.stringify({ root: { content: { uri }, children: [
    { content: { uri: "sub/part.glb" } },
  ] } })));
  await zip.add("main.glb", new TextReader("first"));
  await zip.add("sub/part.glb", new TextReader("second"));
  const bytes = await zip.close();
  return { size: bytes.length, read: (start: number, length: number) => Promise.resolve(bytes.slice(start, start + length).buffer) };
}

test("manifest order selects one stored member by its local name", async () => {
  const source = await archive("main.glb");
  const result = await selectedTile(source, 1, new AbortController().signal);
  expect(result.name).toBe("sub/part.glb");
  expect(result.count).toBe(2);
  expect(new TextDecoder().decode(result.bytes)).toBe("second");
});
test.each(["https://example.org/main.glb", "../main.glb", "absent.glb", "tileset.json"])(
  "never resolve a non-member %s", async uri => {
    await expect(selectedTile(await archive(uri), 0, new AbortController().signal)).rejects.toThrow();
  });
test("reject compressed entries and missing selection", async () => {
  await expect(selectedTile(await archive("main.glb", 1), 0, new AbortController().signal)).rejects.toThrow();
  await expect(selectedTile(await archive("main.glb"), 2, new AbortController().signal)).rejects.toThrow();
});
