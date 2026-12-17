import { expect, test } from "vitest";
import { historyWindow, viewport } from "./positions";

test("position boxes enforce the server's decimal, area, side and minimum bounds", () => {
  expect(viewport.safeParse("31,30,31.01,30.01").success).toBe(true);
  for (const value of ["31,30,31,30", "31,30,30,31", "31,30,31.1,30.1", "0,0,0.4,0.001",
    "31,30,31.0000001,30.01", "1e-5,30,0.01,30.01", "180,30,180.01,30.01", "0,89,1.1,89.01"]) {
    expect(viewport.safeParse(value).success).toBe(false);
  }
});

test("history covers a positive interval up to one day with an explicit time zone", () => {
  const valid = { user_id: "01939a00-0000-7000-8000-0000000000a1", from: "2026-12-15T08:00:00Z", to: "2026-12-16T08:00:00Z" };
  expect(historyWindow.safeParse(valid).success).toBe(true);
  for (const to of [valid.from, "2026-12-16T08:00:01Z", "2026-12-15T09:00:00"]) {
    expect(historyWindow.safeParse({ ...valid, to }).success).toBe(false);
  }
});
