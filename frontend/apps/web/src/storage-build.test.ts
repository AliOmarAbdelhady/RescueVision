import { resolveConfig } from "vite";
import { afterEach, expect, test, vi } from "vitest";

afterEach(() => { vi.unstubAllEnvs(); });

test.each([undefined, "", "invalid", "http://console.example", "https://console.example/",
  "https://console.example/path", "https://user@console.example", "https://console.example?query",
  "https://console.example#fragment"])("production build rejects an unusable storage origin (%s)", async value => {
  vi.stubEnv("VITE_STORAGE_ORIGIN", value);
  await expect(resolveConfig({ envDir: false }, "build", "production")).rejects.toThrow(/VITE_STORAGE_ORIGIN.*HTTPS/);
});

test.each(["https://console.example", "https://localhost:8443"])("production build accepts %s", async value => {
  vi.stubEnv("VITE_STORAGE_ORIGIN", value);
  const config = await resolveConfig({ envDir: false }, "build", "production");
  expect(config.env.VITE_STORAGE_ORIGIN).toBe(value);
});

test.each([["serve", "development"], ["serve", "production"], ["build", "test"], ["build", "development"]] as const)(
  "%s in %s mode does not require storage", async (command, mode) => {
    vi.stubEnv("VITE_STORAGE_ORIGIN", undefined);
    await expect(resolveConfig({ envDir: false }, command, mode)).resolves.toMatchObject({ command, mode });
  },
);
