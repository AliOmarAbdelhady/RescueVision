import type { BoardFeature } from "@rescuevision/api/src/board";
import { distance, minutes, language } from "@rescuevision/i18n";
import { expect, test } from "vitest";
import { anchor, describePlace, extent, find, frame, layers, pinPriority, shown, type Place } from "./model";
import { request } from "./planner";
import { boardData, planData } from "./style";

const locale = language("en");
const { t } = locale;
const id = "01939a00-0000-7000-8000-0000000000a1";
const vehicle = "01939a00-0000-7000-8000-0000000000b1";
const feature = (properties: Partial<BoardFeature["properties"]>, geometry: BoardFeature["geometry"] = { type: "Point", coordinates: [31.24, 30.05] }) =>
  ({ type: "Feature", id, geometry, properties: { layer: "case", ...properties } }) as BoardFeature;
const place = (extra: Partial<Place>): Place => ({ id, layer: "point", at: [31.24, 30.05], title: "Tahrir Square", detail: [], ...extra });

test.each([["ems", "building"], ["fire", "zone"], ["police", "case"], ["government", "route"]] as const)(
  "%s starts without the %s layer and can still turn it on", (agency, hidden) => {
    expect(shown(agency)).not.toContain(hidden);
    expect(shown(agency)).toContain("sos");
    expect(layers).toContain(hidden);
  });

test("an unknown agency sees every layer", () => {
  expect(shown(undefined)).toEqual([...layers]);
  expect(shown("other")).toEqual([...layers]);
});

test("the opening view follows the incident area, or everything on the map without one", () => {
  const far = feature({ layer: "unit" as never }, { type: "Point", coordinates: [40, 40] });
  const area = feature({ layer: "area" }, { type: "Polygon", coordinates: [[[31, 30], [32, 30], [32, 31], [31, 30]]] });
  expect(frame([far, area])).toEqual([31, 30, 32, 31]);
  expect(frame([far])).toEqual([40, 40, 40, 40]);
  expect(frame([])).toBeUndefined();
  expect(extent([])).toBeUndefined();
});

test("a line is marked on itself and a shape at its middle", () => {
  expect(anchor({ type: "LineString", coordinates: [[0, 0], [5, 9], [10, 0]] })).toEqual([5, 9]);
  expect(anchor({ type: "Polygon", coordinates: [[[0, 0], [4, 0], [4, 2], [0, 0]]] })).toEqual([2, 1]);
});

test("a place says what the record says and nothing it does not", () => {
  const hospital = describePlace(locale, feature({ layer: "facility", name: "Downtown General", category: "HOSPITAL", available: 4, capacity: 90 }));
  expect(hospital.title).toBe("Downtown General");
  expect(hospital.detail).toEqual([t("HOSPITAL"), t("mapBeds").replace("{free}", "4").replace("{total}", "90")]);
  const unnamed = describePlace(locale, feature({ layer: "hazard", category: "FIRE", severity: 5 }));
  expect(unnamed.title).toBe(t("FIRE"));
  expect(unnamed.detail).toEqual([t("severity") + " 5"]);
});

test("search needs every word, ignores case and stays short", () => {
  const rows = [place({ title: "AMB-07", detail: ["Ambulance", "Unit 7"] }), place({ title: "AMB-14", detail: ["Ambulance"] })];
  expect(find(rows, "  ").length).toBe(0);
  expect(find(rows, "ambulance").length).toBe(2);
  expect(find(rows, "UNIT amb").map(row => row.title)).toEqual(["AMB-07"]);
  expect(find(Array.from({ length: 20 }, () => place({})), "tahrir").length).toBe(7);
});

test("lengths and times read as people say them", () => {
  expect(distance(locale, 444)).toBe(t("mapMetres").replace("{n}", "440"));
  expect(distance(locale, 1870)).toBe(t("mapKilometres").replace("{n}", "1.9"));
  expect(minutes(locale, 5)).toBe(t("mapMinutes").replace("{n}", "1"));
  expect(minutes(language("ar"), 600)).toBe(language("ar").t("mapMinutes").replace("{n}", (10).toLocaleString("ar")));
});

test("a route needs a start, a destination and a vehicle", () => {
  expect(request({ start: place({}), end: place({}) })).toBeUndefined();
  expect(request({ start: place({}), vehicle })).toBeUndefined();
  expect(request({ end: place({}), vehicle })).toBeUndefined();
});

test("a route to a case or facility names the record; any other place sends the exact spot", () => {
  const base = { algorithm: "ASTAR", vehicle_id: vehicle, origin: { lon: 31.24, lat: 30.05 } };
  expect(request({ start: place({}), end: place({ layer: "case" }), vehicle })).toEqual({ ...base, destination_case_id: id });
  expect(request({ start: place({}), end: place({ layer: "facility" }), vehicle })).toEqual({ ...base, destination_facility_id: id });
  expect(request({ start: place({}), end: place({ layer: "building", at: [31.25, 30.06] }), vehicle }))
    .toEqual({ ...base, destination: { lon: 31.25, lat: 30.06 } });
});

test("hidden layers never reach the map, but the incident outline always does", () => {
  const rows = [feature({ layer: "area" }), feature({ layer: "case" }), feature({ layer: "road" })];
  expect(boardData(rows, ["road"]).features.map(row => row.properties.layer)).toEqual(["area", "road"]);
  expect(boardData(rows, []).features[0]?.properties.id).toBe(id);
});

test("only the chosen route is drawn as chosen", () => {
  const options = [1, 2].map(rank => ({ rank, coordinates: [[0, 0], [1, 1]] }));
  expect(planData(options, 2).features.map(row => row.properties.chosen)).toEqual([false, true]);
});

test("an SOS stays above a moving unit and the selected pin stays above both", () => {
  expect(pinPriority("sos", false)).toBeGreaterThan(pinPriority("unit", false));
  expect(pinPriority("unit", true)).toBeGreaterThan(pinPriority("sos", false));
  expect(pinPriority("alert", false)).toEqual(pinPriority("sos", false));
  expect(pinPriority("unit", false)).toBeGreaterThan(pinPriority("facility", false));
});
