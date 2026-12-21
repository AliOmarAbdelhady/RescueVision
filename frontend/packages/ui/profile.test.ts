import { expect, test } from "vitest";
import { contactChange, initials, phoneDigits, validatePortrait } from "./profile";

test("both clients use the same optional phone and localized digit rules", () => {
  expect(contactChange({ full_name: " آمنة علي ", phone: phoneDigits(" +٢ (۰۱) ") })).toEqual({ full_name: "آمنة علي", phone: "+2 (01)" });
  expect(contactChange({ full_name: "Lee", phone: " " }).phone).toBeNull();
  expect(() => contactChange({ full_name: "Lee", phone: "+ ()" })).toThrow();
  expect(() => contactChange({ full_name: " ", phone: "12" })).toThrow();
  expect(initials(" Alia M. Noor ")).toBe("AN");
  expect(initials("آمنة علي")).toBe("آع");
});

test("portrait dimensions are bounded before decoding regardless of reported mime type", () => {
  const header = Uint8Array.from([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,0,2,0,0,0,2,0]);
  expect(() => { validatePortrait(header, "image/png"); }).not.toThrow();
  expect(() => { validatePortrait(header, "image/jpeg"); }).toThrow();
  expect(() => { validatePortrait(header, "image/svg+xml"); }).toThrow();
  header[18] = 20;
  header[22] = 20;
  expect(() => { validatePortrait(header, "image/png"); }).toThrow();
  const frame = Uint8Array.from([255,216,255,224,0,4,14,0,255,194,0,11,8,1,0,1,0,1,1,0,0,255,217,0]);
  expect(() => { validatePortrait(frame, "image/jpeg"); }).not.toThrow();
  frame[10] = 255;
  expect(() => { validatePortrait(frame, "image/jpeg"); }).toThrow();
});
