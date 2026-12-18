import { expect, test } from "vitest";
import { areaFeatures } from "./features";
import { inspect } from "./inspection";

const ring = [[31, 30], [31.01, 30], [31, 30.01], [31, 30]];
const buildings = areaFeatures([{ id: "same", geom: { type: "MultiPolygon", coordinates: [[ring], [ring]] }, height: 12 }]);
const zones = areaFeatures([{ id: "same", geom: { type: "Point", coordinates: [31, 30] } }]);

test("selection is unique per layer and shared by all parts of one geometry", () => {
  const result = inspect({ buildings, zones }, [], layer => layer);
  expect(result.rows.map(row => row.key)).toEqual(["buildings:same", "zones:same"]);
  expect(result.data?.features.map(row => row.properties.id)).toEqual(["buildings:same", "buildings:same", "zones:same"]);
  expect(result.data?.features[0]?.properties.height).toBe(12);
  expect(inspect({ buildings, zones }, ["buildings"], layer => layer).rows.map(row => row.key)).toEqual(["zones:same"]);
  expect(buildings?.features[0]?.properties.id).toBe("same");
});

test("a combined map over the feature budget retains its keyboard records without drawing a partial layer", () => {
  const hazards = areaFeatures(Array.from({ length: 5000 }, (_, i) => ({
    id: String(i), geom: { type: "Point" as const, coordinates: [31, 30] },
  })));
  const result = inspect({ zones, hazards }, [], layer => layer);
  expect(result.rows).toHaveLength(5001);
  expect(result.data).toBeUndefined();
});
