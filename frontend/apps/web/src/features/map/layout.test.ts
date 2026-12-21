import { expect, test } from "vitest";
import { mapInsets, motionMillis } from "./layout";

test("map framing follows the resolved dock and mirrors with logical scroll padding", () => {
  const base = { scrollPaddingTop: "51px", scrollPaddingBottom: "37px" };
  expect(mapInsets({ ...base, scrollPaddingLeft: "285px", scrollPaddingRight: "20px" }))
    .toEqual({ top: 51, bottom: 37, left: 285, right: 20 });
  expect(mapInsets({ ...base, scrollPaddingLeft: "20px", scrollPaddingRight: "285px" }))
    .toEqual({ top: 51, bottom: 37, left: 20, right: 285 });
  expect(mapInsets({ ...base, scrollPaddingLeft: "auto", scrollPaddingRight: "" }).right).toBe(0);
});

test("map animations consume theme durations in either CSS time unit", () => {
  expect(motionMillis("0.28s")).toBe(280);
  expect(motionMillis("300ms")).toBe(300);
  expect(motionMillis("")).toBe(0);
});
