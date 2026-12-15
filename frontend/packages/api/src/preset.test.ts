import { expect, test } from "vitest";
import { InvalidPreset, placed, type Layout } from "./preset";

const layout: Layout = { accent: "ems", layers: ["cases"], filters: {}, widgets: [
  { key: "incident_map", row: 1, column: 2 }, { key: "users", row: 2, column: 1 }, { key: "dispatch", row: 1, column: 1 }] };

test("widgets are ordered by row, then column", () => {
  expect(placed(layout).widgets.map(widget => widget.key)).toEqual(["dispatch", "incident_map", "users"]);
});

test("a shared position, a repeated widget or an unsafe filter is refused", () => {
  expect(() => placed({ ...layout, widgets: [...layout.widgets, { key: "teams", row: 2, column: 1 }] })).toThrow(InvalidPreset);
  expect(() => placed({ ...layout, widgets: [...layout.widgets, { key: "users", row: 3, column: 1 }] })).toThrow(InvalidPreset);
  expect(() => placed({ ...layout, filters: { "status<script>": "x" } })).toThrow(InvalidPreset);
  expect(() => placed({ ...layout, filters: { status: "javascript:alert(1)\"" } })).toThrow(InvalidPreset);
  expect(placed({ ...layout, filters: { status: "ACTIVE" } }).filters).toEqual({ status: "ACTIVE" });
});
