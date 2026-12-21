import type { ConfigContext, ExpoConfig } from "expo/config";

export default function appConfig({ config }: ConfigContext): ExpoConfig {
  const release = process.env.EAS_BUILD_PROFILE
    ? process.env.EAS_BUILD_PROFILE === "production"
    : process.env.NODE_ENV === "production";
  const push: unknown = process.env.EXPO_PUBLIC_PUSH_ENABLED;
  const plugins = config.plugins ?? [];
  const splash = plugins.find(plugin => Array.isArray(plugin) && plugin[0] === "expo-splash-screen");
  const options: unknown = Array.isArray(splash) ? splash[1] : undefined;
  const background = options && typeof options === "object" && "backgroundColor" in options ? options.backgroundColor : undefined;
  if (typeof background !== "string") throw new Error("Missing splash background");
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
