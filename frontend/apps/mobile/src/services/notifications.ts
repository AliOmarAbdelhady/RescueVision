import { randomUUID } from "expo-crypto";
import { AndroidImportance, getDevicePushTokenAsync, requestPermissionsAsync, setNotificationChannelAsync } from "expo-notifications";
import { Platform } from "react-native";
import type { Registration } from "@rescuevision/api";

export async function requestDevice(name: string): Promise<Registration | null> {
  if (Platform.OS !== "android" && Platform.OS !== "ios") return null;
  if (Platform.OS === "android") {
    await setNotificationChannelAsync("inbox", { name, importance: AndroidImportance.DEFAULT });
  }
  if (!(await requestPermissionsAsync()).granted) return null;
  const token = await getDevicePushTokenAsync();
  if (token.type !== Platform.OS || typeof token.data !== "string") return null;
  return { token: token.data, key: randomUUID(), platform: Platform.OS === "ios" ? "IOS" : "ANDROID" };
}
