import { fetch as stream } from "expo/fetch";
import * as SecureStore from "expo-secure-store";
import { staffSession } from "@rescuevision/api";
import { z } from "zod";

const key = "rescuevision.staff.session";
const origin = z.url({ protocol: /^https$/ }).safeParse(process.env.EXPO_PUBLIC_API_URL);

export const staff = origin.success && new URL(origin.data).origin === origin.data
  ? staffSession(origin.data, {
      read: () => SecureStore.getItemAsync(key),
      write: value => SecureStore.setItemAsync(key, value, {
        keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
      }),
      remove: () => SecureStore.deleteItemAsync(key),
    }, undefined, request => stream(request.url, {
      headers: request.headers, credentials: "omit", redirect: "error", signal: request.signal,
    }))
  : null;
