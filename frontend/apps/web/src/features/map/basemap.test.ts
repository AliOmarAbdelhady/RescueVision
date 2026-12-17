import { expect, test } from "vitest";
import { TileType } from "pmtiles";
import { raster } from "./basemap";

const info = { specVersion: 3, tileType: TileType.Png, minLon: 30, maxLon: 32, minLat: 29, maxLat: 31, minZoom: 4, maxZoom: 16 };
test.each([TileType.Png, TileType.Jpeg])("accepts attributed raster %s and keeps archive bounds", tileType => {
  const result = raster({ ...info, tileType }, { attribution: "مصدر", tiles: ["https://example.org"] });
  expect(result.attribution).toBe("مصدر");
  expect(result.source.tiles).toEqual(["rvbase://tiles/{z}/{x}/{y}"]);
  expect(result.source.bounds).toEqual([30, 29, 32, 31]);
});
test.each([{ tileType: TileType.Mvt }, { specVersion: 2 }, { maxZoom: 1 }, { minLat: 31 }])("rejects incompatible raster %o", patch => {
  expect(() => raster({ ...info, ...patch }, { attribution: "Source" })).toThrow();
});
test("an uncredited basemap stays unavailable", () => {
  expect(() => raster(info, { attribution: " " })).toThrow();
});
