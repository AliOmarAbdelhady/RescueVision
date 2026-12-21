import { expect, test } from "vitest";
import { coordinates, language, localizedNumber, roleLabel } from "./index";

test.each(["en", "ar"])("location labels preserve significant decimals in %s", tag => {
  const locale = language(tag);
  const point = { lat: -30.12554673, lon: 31.00456201 };
  const format = new Intl.NumberFormat(tag, { maximumFractionDigits: 20, useGrouping: false });
  const label = (key: "zonePoint" | "sosPlace") => locale.t(key)
    .replace("{lat}", format.format(point.lat)).replace("{lon}", format.format(point.lon));
  expect(coordinates(locale, point)).toBe(label("zonePoint"));
  expect(coordinates(locale, point, 0.0156)).toBe(label("sosPlace").replace("{error}", format.format(0.0156)));
  expect(localizedNumber(locale, 0)).toBe(format.format(0));
});

test.each(["en", "ar"])("roles use only known keys and supplied custom names in %s", tag => {
  const { t } = language(tag);
  expect(roleLabel(t, "COMMANDER")).toBe(t("COMMANDER"));
  expect(roleLabel(t, "CUSTOM", "Regional lead")).toBe("Regional lead");
  expect(roleLabel(t, "constructor")).toBe(t("UNKNOWN"));
  expect(roleLabel(t, "logout")).toBe(t("UNKNOWN"));
});
