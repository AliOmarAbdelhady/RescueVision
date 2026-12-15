import { File } from "expo-file-system";
import { randomUUID } from "expo-crypto";
import { fetch as transfer } from "expo/fetch";
import { Platform } from "react-native";
import { staffMedia, storageOrigin, type Gateway, type Scope } from "@rescuevision/api";

const types = ["image/jpeg", "image/png", "image/webp"];
const origin = storageOrigin(process.env.EXPO_PUBLIC_STORAGE_ORIGIN);

export function photoService(client: Gateway, scope: Scope, incident: string) {
  if (!origin) return;
  const api = staffMedia(client, scope, incident, origin, (url, options) => transfer(url, options));
  return {
    api,
    async pick() {
      const choice = await File.pickFileAsync({ mimeTypes: types });
      if (choice.canceled) return;
      const file = choice.result;
      try {
        const { type, size } = file;
        if (!types.includes(type) || size < 1 || size > 15 * 1024 * 1024) throw new RangeError("photo");
        const bytes = await file.arrayBuffer();
        if (bytes.byteLength !== size) throw new RangeError("photo");
        return api.draft("SOS_PHOTO", { type, bytes }, randomUUID(), randomUUID());
      } finally {
        // The iOS picker imports a temporary copy. Android returns the user's original.
        if (Platform.OS === "ios" && file.exists) file.delete();
      }
    },
  };
}
