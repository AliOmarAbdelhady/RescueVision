import { language } from "@rescuevision/i18n";
import { expect, test } from "vitest";
import { controls } from "./controls";
import { category } from "./category";

test.each(["ar", "en"])("map category and scale labels follow the active locale (%s)", tag => {
  const { t } = language(tag);
  const labels = controls(t, t("liveMap"));
  expect(labels["ScaleControl.Meters"]).toBe(t("mapScaleMetres"));
  expect(labels["ScaleControl.Kilometers"]).toBe(t("mapScaleKm"));
  for (const code of ["MANUAL", "AI_SEGMENTATION", "FLOOD_WATER", "NO_ENTRY", "TRIGGERED"] as const) {
    expect(category(t, code)).toBe(t(code));
    expect(category(t, code)).not.toBe(code);
  }
  for (const code of ["FUTURE_CATEGORY", "constructor", "login", "errors.unknown"]) {
    expect(category(t, code)).toBe(t("UNKNOWN"));
  }
});
