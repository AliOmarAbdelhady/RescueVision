import { expect, test } from "vitest";
import { validateTile } from "./mesh-render";

function glb(buffer: object, images: object[] = []) {
  const data = new TextEncoder().encode(JSON.stringify({ buffers: [buffer], images, nodes: [], accessors: [] }));
  const bytes = new ArrayBuffer(data.length + 20);
  const view = new DataView(bytes);
  [0x46546c67, 2, bytes.byteLength, data.length, 0x4e4f534a].forEach((value, i) => { view.setUint32(i * 4, value, true); });
  new Uint8Array(bytes, 20).set(data);
  return bytes;
}
test("check GLB structure and refuse external buffers and images before a loader sees them", () => {
  expect(() => { validateTile(glb({ byteLength: 8 })); }).not.toThrow();
  expect(() => { validateTile(glb({ uri: "https://example.org/image" })); }).toThrow();
  expect(() => { validateTile(glb({}, [{ bufferView: 0, uri: "remote.png" }])); }).toThrow();
  expect(() => { validateTile(glb({}).slice(0, 21)); }).toThrow();
});
