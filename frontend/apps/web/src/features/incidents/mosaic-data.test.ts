import { writeArrayBuffer } from "geotiff";
import { expect, test, vi } from "vitest";
import { decodeMosaic, previewTiff } from "./mosaic-data";

function input(projected: boolean) {
  const bytes = writeArrayBuffer(new Uint8Array([1, 2, 3, 4, 5, 6]), { width: 2, height: 1, SamplesPerPixel: 3,
    BitsPerSample: [8, 8, 8], PhotometricInterpretation: 2, ModelPixelScale: [0.01, 0.01, 0],
    ModelTiepoint: [0, 0, 0, 31, 30, 0], GeographicTypeGeoKey: 4326,
    ...(projected ? { ProjectedCSTypeGeoKey: 32636 } : {}) });
  return { size: bytes.byteLength, read: () => Promise.resolve(bytes) };
}
test("WGS84 RGB retains channel order and north-up placement", async () => {
  const result = await decodeMosaic(input(false), new AbortController().signal);
  expect(Array.from(result.data)).toEqual([1, 2, 3, 255, 4, 5, 6, 255]);
  expect(result.coordinates).toEqual([[31, 30], [31.02, 30], [31.02, 29.99], [31, 29.99]]);
});
test("projected samples cannot be drawn as geographic coordinates", async () => {
  const result = await decodeMosaic(input(true), new AbortController().signal);
  expect(result.coordinates).toBeUndefined();
});
test("reject oversized files before reading any pixel bytes", async () => {
  const read = vi.fn();
  await expect(decodeMosaic({ size: 64 * 1024 * 1024 + 1, read }, new AbortController().signal)).rejects.toThrow();
  expect(read).not.toHaveBeenCalled();
});

test("a TIFF original whose pixels disagree with its record is never drawn under a detection box", async () => {
  const file = new Blob([await input(false).read()]);
  await expect(previewTiff(file, 3, 1, new AbortController().signal)).rejects.toThrow("Unexpected image size");
});
