import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { ExpoConfig } from "expo/config";
import appConfig from "../app.config";
import ar from "../permissions/ar.json";
import en from "../permissions/en.json";

const projectRoot = resolve(__dirname, "..");
const staticConfigPath = resolve(projectRoot, "app.json");
const { expo } = JSON.parse(readFileSync(staticConfigPath, "utf8")) as { expo: ExpoConfig };
const config = appConfig({ config: expo, projectRoot, staticConfigPath, packageJsonPath: null });

test("system prompts use the same English and Arabic permission catalogues", () => {
  expect(Object.keys(ar.ios).sort()).toEqual(Object.keys(en.ios).sort());
  expect(ar.ios).toHaveProperty("NSLocationWhenInUseUsageDescription", expect.stringMatching(/\p{Script=Arabic}/u));
  for (const plugin of ["expo-secure-store", "expo-local-authentication"]) {
    expect(config.plugins).toContainEqual([plugin, { faceIDPermission: en.ios.NSFaceIDUsageDescription }]);
  }
  expect(config.plugins).toContainEqual(["expo-location", expect.objectContaining({
    locationWhenInUsePermission: en.ios.NSLocationWhenInUseUsageDescription, locationAlwaysPermission: false, locationAlwaysAndWhenInUsePermission: false,
  })]);
});

test("the iris and adaptive icon follow the brand navy token", () => {
  const theme = readFileSync(resolve(projectRoot, "../../packages/config/tailwind/theme.css"), "utf8");
  expect(theme).toContain("--color-brand-navy: " + String(config.android?.adaptiveIcon?.backgroundColor));
  expect(config.plugins).toContainEqual(["expo-splash-screen", expect.objectContaining({
    backgroundColor: config.android?.adaptiveIcon?.backgroundColor,
  })]);
});

test("only a release build with a runtime looks for updates", () => {
  expect(config.updates).toEqual({ enabled: false });
  process.env.RV_RUNTIME_VERSION = "abc";
  process.env.RV_VERSION_CODE = "812";
  const released = appConfig({ config: expo, projectRoot, staticConfigPath, packageJsonPath: null });
  delete process.env.RV_RUNTIME_VERSION;
  delete process.env.RV_VERSION_CODE;
  expect(released).toMatchObject({ runtimeVersion: "abc", android: { versionCode: 812 },
    updates: { url: "https://rescuevision.app/get/updates" } });
});
