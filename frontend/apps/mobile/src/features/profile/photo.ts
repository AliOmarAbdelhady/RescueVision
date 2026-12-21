import { AESEncryptionKey, AESSealedData, aesDecryptAsync, aesEncryptAsync } from "expo-crypto";
import { File, Paths } from "expo-file-system";
import * as SecureStore from "expo-secure-store";
import { Image, Platform } from "react-native";
import { z } from "zod";
import { portraitBytes, portraitTypes, validatePortrait } from "@rescuevision/ui/native";

// Expo returns its native base key from both generate() and import().
type Key = Awaited<ReturnType<typeof AESEncryptionKey.generate>>;
const encrypt: (bytes: Uint8Array, key: Key) => Promise<AESSealedData> = aesEncryptAsync;
const decrypt: (data: AESSealedData, key: Key, options: { output: "base64" }) => Promise<string> = aesDecryptAsync;

function location(actor: string) {
  const key = "rescuevision.portrait." + z.uuid().parse(actor);
  return { file: new File(Paths.cache, key), key };
}

export async function clearProfilePhoto(actor: string) {
  const { file, key } = location(actor);
  try {
    await SecureStore.deleteItemAsync(key);
  } finally {
    if (file.exists) file.delete();
  }
}

// Only ciphertext reaches the filesystem. The per-user key lives in SecureStore
// and the staff sign-out path removes both, including after a failed remote logout.
export async function readPhoto(actor: string) {
  const { file, key } = location(actor);
  if (!file.exists) return null;
  const encoded = await SecureStore.getItemAsync(key);
  if (!encoded || file.size > portraitBytes + 64) throw new Error("portrait");
  const secret = await AESEncryptionKey.import(encoded, "base64");
  const data = AESSealedData.fromCombined(await file.bytes());
  const base64 = await decrypt(data, secret, { output: "base64" });
  return (base64.startsWith("iVBOR") ? "data:image/png;base64," : "data:image/jpeg;base64,") + base64;
}

export async function choosePhoto(actor: string) {
  const choice = await File.pickFileAsync({ mimeTypes: portraitTypes });
  if (choice.canceled) return false;
  const source = choice.result;
  try {
    if (source.size < 1 || source.size > portraitBytes || !portraitTypes.includes(source.type)) throw new RangeError("portrait");
    const bytes = await source.bytes();
    validatePortrait(bytes, source.type);
    await Image.getSize(source.uri).catch(() => { throw new RangeError("portrait"); });
    const { file, key } = location(actor);
    const encoded = await SecureStore.getItemAsync(key);
    const secret = encoded ? await AESEncryptionKey.import(encoded, "base64") : await AESEncryptionKey.generate();
    const data = await encrypt(bytes, secret);
    if (!encoded) {
      await SecureStore.setItemAsync(key, await secret.encoded("base64"), { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
    }
    await file.write(await data.combined());
    return true;
  } finally {
    // Android returns the original, iOS imports a temporary copy.
    if (Platform.OS === "ios" && source.exists) source.delete();
  }
}
