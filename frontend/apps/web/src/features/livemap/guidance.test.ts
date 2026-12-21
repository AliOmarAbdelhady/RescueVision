import { expect, test } from "vitest";
import { activeRoute, guidance, selectedMission } from "./guidance";

const fresh = { isFetchedAfterMount: true, isError: false, fetchStatus: "idle" } as const;

test("a route waits for an initial fetch and each subsequent incident refresh", () => {
  expect(guidance("connecting", fresh)).toBe("connecting");
  expect(guidance("live", { ...fresh, isFetchedAfterMount: false })).toBe("connecting");
  expect(guidance("live", { ...fresh, fetchStatus: "fetching" })).toBe("connecting");
  expect(guidance("live", fresh)).toBe("live");
});

test("cached guidance is unavailable on a failed refresh, paused request or disconnected stream", () => {
  expect(guidance("stale", fresh)).toBe("stale");
  expect(guidance("denied", fresh)).toBe("stale");
  expect(guidance("live", { ...fresh, isError: true })).toBe("stale");
  expect(guidance("live", { ...fresh, fetchStatus: "paused", isFetchedAfterMount: false })).toBe("stale");
  expect(guidance("stale", { ...fresh, fetchStatus: "fetching" })).toBe("stale");
});

test("only an active, unrevoked route on a live incident can supply a line or steps", () => {
  const route = { status: "ACTIVE", invalidated_by_alert_id: null };
  expect(activeRoute("live", route)).toBe(route);
  expect(activeRoute("live", null)).toBeUndefined();
  expect(activeRoute("stale", route)).toBeUndefined();
  expect(activeRoute("connecting", route)).toBeUndefined();
  expect(activeRoute("live", { ...route, status: "INVALIDATED" })).toBeUndefined();
  expect(activeRoute("live", { ...route, invalidated_by_alert_id: "alert" })).toBeUndefined();
});

test("a map pin cannot preselect an inaccessible or closed mission for dispatch", () => {
  const open = { id: "dispatch", status: "IN_PROGRESS", agency_id: "a" };
  expect(selectedMission([open], "a", open.id)).toBe(open.id);
  expect(selectedMission([open], "b", open.id)).toBe("");
  expect(selectedMission([], "a", open.id)).toBe("");
  expect(selectedMission([{ ...open, status: "COMPLETED" }], "a", open.id)).toBe("");
  expect(selectedMission([{ ...open, status: "CANCELLED" }], "a", open.id)).toBe("");
});
