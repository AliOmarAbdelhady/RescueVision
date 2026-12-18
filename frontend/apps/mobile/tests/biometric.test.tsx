import { fireEvent, render } from "@testing-library/react-native";
import { Text } from "react-native";
import { language } from "@rescuevision/i18n";
import { Unlock, BiometricSetting } from "../src/features/auth/biometric";
import { credentials } from "../src/services/credentials";

const mockItems = new Map<string, string>();
let mockEnrolled = true;
let mockCancel = false;
let mockReads = 0;
jest.mock("expo-local-authentication", () => ({
  hasHardwareAsync: () => Promise.resolve(true),
  isEnrolledAsync: () => Promise.resolve(mockEnrolled),
  authenticateAsync: () => Promise.resolve({ success: !mockCancel }),
}));
jest.mock("expo-secure-store", () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 1,
  canUseBiometricAuthentication: () => mockEnrolled,
  getItemAsync: (name: string, options?: { requireAuthentication?: boolean }) => {
    if (name.endsWith(".unlock")) {
      if (!options?.requireAuthentication) throw new Error("Unprotected read");
      mockReads++;
      if (mockCancel) return Promise.reject(new Error("Cancelled"));
    }
    return Promise.resolve(mockItems.get(name) ?? null);
  },
  setItemAsync: (name: string, value: string, options: { requireAuthentication?: boolean; keychainAccessible: number }) => {
    if (options.keychainAccessible !== 1 || (name.endsWith(".unlock") && !options.requireAuthentication)) {
      throw new Error("Missing protection");
    }
    mockItems.set(name, value);
    return Promise.resolve();
  },
  deleteItemAsync: (name: string) => { mockItems.delete(name); return Promise.resolve(); },
}));
// Exercise storage transitions without native keychain or cipher bindings.
jest.mock("expo-crypto", () => ({
  AESEncryptionKey: {
    generate: () => Promise.resolve({ encoded: () => Promise.resolve("key") }),
    import: (value: string) => Promise.resolve(value),
  },
  AESSealedData: { fromCombined: (value: string) => value },
  aesEncryptAsync: (data: Uint8Array) => Promise.resolve({ combined: () => Promise.resolve(Buffer.from(data).toString("base64")) }),
  aesDecryptAsync: (data: string) => Promise.resolve(Buffer.from(data, "base64")),
}));
beforeEach(() => {
  mockItems.clear();
  mockReads = 0;
  mockCancel = false;
  mockEnrolled = true;
});

test("unavailable or cancelled enrollment leaves the current session intact", async () => {
  const store = credentials("staff");
  await store.write("pair");
  mockEnrolled = false;
  expect(await store.enable("Unlock")).toBe(false);
  mockEnrolled = true;
  mockCancel = true;
  expect(await store.enable("Unlock")).toBe(false);
  expect(await store.read()).toBe("pair");
});

test("one protected read per launch, including refresh and concurrent restores", async () => {
  const first = credentials("staff");
  await first.write("pair");
  expect(await first.enable("Unlock")).toBe(true);
  expect([...mockItems.values()]).not.toContain("pair");
  const next = credentials("staff");
  await expect(next.read()).rejects.toThrow("locked");
  await Promise.all([next.unlock("Unlock"), next.unlock("Unlock")]);
  expect(await next.read()).toBe("pair");
  await next.write("rotated");
  expect(await next.read()).toBe("rotated");
  expect(mockReads).toBe(1);
  await next.disable();
  expect(await next.read()).toBe("rotated");
  expect(await credentials("staff").read()).toBeNull();
  expect(next.enabled()).toBe(false);
  await next.remove();
  expect(await next.read()).toBeNull();
});

test("cancellation keeps the lock until explicit password fallback", async () => {
  const first = credentials("staff");
  await first.write("pair");
  await first.enable("فتح");
  const next = credentials("staff");
  mockCancel = true;
  await expect(next.unlock("فتح")).rejects.toThrow("Cancelled");
  expect(await next.locked()).toBe(true);
  await next.usePassword();
  expect(await next.read()).toBeNull();
  expect(mockItems.size).toBe(0);
});

test.each(["removed", "changed", "fallback"])("citizen %s preserves proof without restoring credentials", async mode => {
  const proof = "01939a00-0000-7000-8000-000000000004";
  const first = credentials("citizen");
  await first.write(JSON.stringify({ proof, session: "token" }));
  await first.enable("Unlock");
  const next = credentials("citizen");
  if (mode === "removed") mockEnrolled = false;
  if (mode === "changed") mockItems.delete("rescuevision.citizen.session.unlock");
  if (mode === "fallback") await next.usePassword();
  else await next.unlock("Unlock");
  expect(await next.read()).toBe(JSON.stringify({ proof, session: null }));
  expect(await next.locked()).toBe(false);
  expect(mockItems.size).toBe(1);
});

test("sign-out removes both entries without touching the other identity", async () => {
  const first = credentials("staff");
  await first.write("staff pair");
  await first.enable("Unlock");
  await credentials("citizen").write(JSON.stringify({ proof: "01939a00-0000-7000-8000-000000000004", session: "token" }));
  await first.remove();
  expect([...mockItems.keys()]).toEqual(["rescuevision.citizen.session"]);
});

test.each(["ar", "en"])("the protected route stays hidden until fallback and can be enabled again (%s)", async tag => {
  const locale = language(tag);
  const { t } = locale;
  const first = credentials("staff");
  await first.write("pair");
  await first.enable(t("bioPrompt"));
  mockCancel = true;
  const store = credentials("staff");
  const view = await render(<Unlock store={store} locale={locale}><Text>{t("login")}</Text></Unlock>);
  await view.findByText(t("bioLocked"));
  expect(view.queryByText(t("login"))).toBeNull();
  await fireEvent.press(view.getByText(t("bioDevice")));
  await view.findByText(t("bioPassword"));
  expect(view.queryByText(t("login"))).toBeNull();
  await fireEvent.press(view.getByText(t("bioPassword")));
  await view.findByText(t("login"));
  expect(await store.read()).toBeNull();
  mockCancel = false;
  await store.write("new pair");
  await view.rerender(<BiometricSetting store={store} locale={locale} />);
  await fireEvent.press(await view.findByText(t("bioOn")));
  await fireEvent.press(await view.findByText(t("bioOff")));
  await view.findByText(t("bioOn"));
  expect(store.enabled()).toBe(false);
});
