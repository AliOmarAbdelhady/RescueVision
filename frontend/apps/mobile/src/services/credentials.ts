import * as SecureStore from "expo-secure-store";
import type { CredentialStore } from "@rescuevision/api";
import { z } from "zod";

const configured = z.url({ protocol: /^https$/ }).safeParse(process.env.EXPO_PUBLIC_API_URL);
export const origin = configured.success && new URL(configured.data).origin === configured.data ? configured.data : null;

export function credentials(group: "staff" | "citizen"): CredentialStore {
  const key = "rescuevision." + group + ".session";
  return {
    read: () => SecureStore.getItemAsync(key),
    write: value => SecureStore.setItemAsync(key, value, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }),
    remove: () => SecureStore.deleteItemAsync(key),
  };
}
