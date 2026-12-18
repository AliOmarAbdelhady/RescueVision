import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { palette } from "./palette";

const theme = readFileSync(new URL("../../../../../packages/config/tailwind/theme.css", import.meta.url), "utf8");
function token(name: string, css = theme) {
  const value = css.split("--" + name + ": ")[1]?.split(";")[0];
  if (!value) throw new Error(name);
  return value;
}

test("Vite resolves both map palettes from semantic theme tokens", () => {
  expect(palette("dark")).toEqual({
    surface: token("color-brand-navy"), accent: token("rs-accent", theme.split('[data-theme="dark"]')[1]), ink: token("color-white"),
  });
  expect(palette("light")).toEqual({
    surface: token("color-brand-light"), accent: token("rs-accent", theme.split('[data-theme="light"]')[1]),
    ink: token("color-brand-ink"),
  });
  expect(palette(undefined)).toEqual(palette("dark"));
});
