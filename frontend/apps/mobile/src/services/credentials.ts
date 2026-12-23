import * as SecureStore from "expo-secure-store";
import * as Local from "expo-local-authentication";
import { AESEncryptionKey, AESSealedData, aesDecryptAsync, aesEncryptAsync } from "expo-crypto";
import { Platform } from "react-native";
import { z } from "zod";
import { demoRoot } from "@rescuevision/api";

const configured = z.url({ protocol: /^https$/ }).safeParse(process.env.EXPO_PUBLIC_API_URL);
const address = configured.success ? new URL(configured.data) : null;
// The site itself: maps and fonts are shared by the real service and the demo.
export const site = address?.origin ?? null;
// The site or the demo path on it, without a trailing slash. Anything else blocks sign-in.
export const origin = configured.success && (configured.data === site || configured.data === String(site) + demoRoot)
  ? configured.data : null;
export const demo = Boolean(address && origin !== site);
// Expo factories return the native base key, including on import after relaunch.
type Key = Awaited<ReturnType<typeof AESEncryptionKey.generate>>;
const encrypt: (bytes: Uint8Array, key: Key) => Promise<AESSealedData> = aesEncryptAsync;
const decrypt: (sealed: AESSealedData, key: Key) => Promise<Uint8Array> = aesDecryptAsync;
const device = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
const prefix = "locked.";
const citizenRecord = z.object({ proof: z.uuid(), session: z.string().nullable() });

export async function available() {
  return await Local.hasHardwareAsync() && await Local.isEnrolledAsync() && SecureStore.canUseBiometricAuthentication();
}

export function credentials(group: "staff" | "citizen") {
  const slot = "rescuevision." + group + ".session";
  const secret = slot + ".unlock";
  const protection = { ...device, keychainService: secret, requireAuthentication: true };
  let key: Key | undefined;
  let temporary: string | undefined;
  let tail = Promise.resolve();
  function exclusive<T>(operation: () => Promise<T>) {
    const result = tail.then(operation);
    tail = result.then(() => undefined, () => undefined);
    return result;
  }
  const load = () => SecureStore.getItemAsync(slot);
  const save = (value: string) => SecureStore.setItemAsync(slot, value, device);
  const forget = () => SecureStore.deleteItemAsync(secret, protection);
  // Keep the citizen queue namespace recoverable even if the OS invalidates the unlock key.
  function fallback(value: string) {
    if (group === "staff") return "";
    const record = citizenRecord.parse(JSON.parse(value));
    return JSON.stringify({ proof: record.proof, session: null });
  }
  async function seal(value: string, active: Key) {
    const data = await encrypt(new TextEncoder().encode(value), active);
    await save(prefix + await data.combined("base64") + "." + fallback(value));
  }
  async function abandon(value: string) {
    const remainder = value.slice(value.indexOf(".", prefix.length) + 1);
    if (group === "citizen") await save(fallback(remainder));
    else await SecureStore.deleteItemAsync(slot);
    key = undefined;
    await forget();
  }
  async function read() {
    if (temporary !== undefined) return temporary;
    const value = await load();
    if (!value?.startsWith(prefix)) return value;
    if (!key) throw new Error("Session locked");
    const sealed = AESSealedData.fromCombined(value.slice(prefix.length, value.indexOf(".", prefix.length)));
    return new TextDecoder().decode(await decrypt(sealed, key));
  }
  return {
    read: () => exclusive(read),
    write: (value: string) => exclusive(async () => {
      if (group === "citizen" && citizenRecord.parse(JSON.parse(value)).session === null) {
        await save(value);
        temporary = undefined;
        key = undefined;
        await forget();
      } else if (temporary !== undefined) temporary = value;
      else if (key) await seal(value, key);
      else {
        if ((await load())?.startsWith(prefix)) throw new Error("Session locked");
        await save(value);
      }
    }),
    remove: () => exclusive(async () => {
      key = undefined;
      temporary = undefined;
      await SecureStore.deleteItemAsync(slot);
      await forget();
    }),
    available,
    enabled: () => Boolean(key),
    locked: async () => !key && Boolean((await load())?.startsWith(prefix)),
    present: async () => Boolean(await load()),
    // Which screen is about to open. A citizen keeps a record after signing out, a staff member does not.
    signed: async () => {
      const value = await load();
      return Boolean(value) && (group === "staff" || Boolean(value?.startsWith(prefix)) || citizenRecord.parse(JSON.parse(value ?? "")).session !== null);
    },
    enable: (promptMessage: string) => exclusive(async () => {
      if (key || !await available()) return false;
      // Android authenticates creation itself. iOS prompts only on subsequent reads.
      if (Platform.OS === "ios" && !(await Local.authenticateAsync({ promptMessage, disableDeviceFallback: true })).success) return false;
      const value = await read();
      if (!value) return false;
      const next = await AESEncryptionKey.generate();
      await SecureStore.setItemAsync(secret, await next.encoded("base64"), { ...protection, authenticationPrompt: promptMessage });
      await seal(value, next);
      temporary = undefined;
      key = next;
      return true;
    }),
    disable: () => exclusive(async () => {
      const value = await read();
      if (value && key) {
        if (group === "citizen") await save(fallback(value));
        else await SecureStore.deleteItemAsync(slot);
        temporary = value;
      }
      key = undefined;
      await forget();
    }),
    unlock: (prompt: string) => exclusive(async () => {
      const value = await load();
      if (!value?.startsWith(prefix) || key) return;
      const encoded = await Local.isEnrolledAsync()
        ? await SecureStore.getItemAsync(secret, { ...protection, authenticationPrompt: prompt }) : null;
      if (!encoded) return abandon(value);
      key = await AESEncryptionKey.import(encoded, "base64");
      try { await read(); }
      catch (error) { key = undefined; throw error; }
    }),
    usePassword: () => exclusive(async () => {
      const value = await load();
      if (value?.startsWith(prefix)) await abandon(value);
    }),
  };
}

export const staffCredentials = credentials("staff");
export const citizenCredentials = credentials("citizen");
export type Credentials = ReturnType<typeof credentials>;
