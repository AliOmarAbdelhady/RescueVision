import { routeBounds } from "../src/features/missions/route-bounds";

test("fit north-up even for a straight road and reject misleading extents", () => {
  expect(routeBounds([[31, 30], [31, 31]])).toEqual([30.9, 29.9, 31.1, 31.1]);
  expect(routeBounds([])).toBeUndefined();
  expect(routeBounds([[31, 30], [31, 30]])).toBeUndefined();
  expect(routeBounds([[179, 30], [-179, 31]])).toBeUndefined();
  expect(routeBounds([[0, 89], [1, 89]])).toBeUndefined();
  expect(routeBounds(Array.from({ length: 10001 }, (_, i) => [i / 1000, 30]))).toBeUndefined();
});
