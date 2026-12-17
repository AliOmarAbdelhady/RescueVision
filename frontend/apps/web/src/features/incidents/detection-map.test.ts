import { expect, test } from "vitest";
import { uncertainty } from "./detection-map";
import { bounds } from "../map/canvas";

test("metre radius follows latitude, closes and shares the evidence ID", () => {
  const site = { id: "9", location: { lon: 31, lat: 60 }, radius: 1000 };
  const data = uncertainty(site);
  if (!data) throw new Error("Missing geometry");
  expect(data.features.map(row => row.properties)).toEqual([{ id: "9" }, { id: "9" }]);
  expect(bounds(data)?.[2]).toBeCloseTo(31.018, 4);
  expect(bounds(data)?.[3]).toBeCloseTo(60.009, 4);
  expect(uncertainty({ ...site, radius: 0 })?.features).toHaveLength(1);
  expect(uncertainty({ ...site, location: { lon: 179.999, lat: 60 } })).toBeUndefined();
  expect(uncertainty({ ...site, radius: -1 })).toBeUndefined();
});
