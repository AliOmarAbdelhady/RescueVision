import type { ConfigContext, ExpoConfig } from "expo/config";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import permissions from "./permissions/en.json";

export default function appConfig({ config, projectRoot }: ConfigContext): ExpoConfig {
  const release = process.env.EAS_BUILD_PROFILE
    ? process.env.EAS_BUILD_PROFILE === "production"
    : process.env.NODE_ENV === "production";
  const push: unknown = process.env.EXPO_PUBLIC_PUSH_ENABLED;
  // Native launch assets render before React or NativeWind can provide colors.
  const theme = readFileSync(resolve(projectRoot, "../../packages/config/tailwind/theme.css"), "utf8");
  const background = /--color-brand-navy:\s*([^;]+);/.exec(theme)?.[1]?.trim();
  if (!background) throw new Error("Missing splash background");
  // The plugin values are the base Info.plist strings. iOS picks its localized
  // versions from the same permission catalogues declared in app.json.
  const plugins: NonNullable<ExpoConfig["plugins"]> = (config.plugins ?? []).map(plugin => {
    if (plugin === "expo-secure-store" || plugin === "expo-local-authentication") {
      return [plugin, { faceIDPermission: permissions.ios.NSFaceIDUsageDescription }];
    }
    if (!Array.isArray(plugin)) return plugin;
    const options: unknown = plugin[1];
    if (!options || typeof options !== "object") return plugin;
    if (plugin[0] === "expo-location") {
      return [plugin[0], { ...options, locationWhenInUsePermission: permissions.ios.NSLocationWhenInUseUsageDescription }];
    }
    if (plugin[0] === "expo-splash-screen") return [plugin[0], { ...options, backgroundColor: background }];
    return plugin;
  });
  if (!config.name || !config.slug) throw new Error("Missing app identity");
  return {
    ...config,
    name: config.name,
    slug: config.slug,
    android: { ...config.android, adaptiveIcon: { ...config.android?.adaptiveIcon, backgroundColor: background } },
    plugins: [
      ...plugins,
      // Expo prebuild auto-applies the installed development client. Omit its extra scheme in store builds.
      ["expo-dev-client", { addGeneratedScheme: !release }],
      ["expo-notifications", {
        enableRemoteNotifications: push === "true" || (!release && push !== "false"),
        mode: release ? "production" : "development",
      }],
    ],
  };
}
