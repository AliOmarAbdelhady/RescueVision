import { createHash } from "node:crypto";
import { expect, test } from "vitest";
import { hashFile, sha256 } from "./sha256";

const bytes = Uint8Array.from({ length: 300 }, (_, i) => i * 7);
const known = (data: Uint8Array) => createHash("sha256").update(data).digest("hex");

test("every padding boundary matches the platform digest however the bytes arrive", () => {
  for (const length of [0, 1, 55, 56, 63, 64, 65, 119, 120, 128, 300]) {
    for (const step of [1, 7, 64, 100]) {
      const digest = sha256();
      for (let i = 0; i < length; i += step) digest.update(bytes.subarray(i, Math.min(length, i + step)));
      expect(digest.hex()).toBe(known(bytes.subarray(0, length)));
    }
  }
});

test("a file is hashed in slices and stops when the transfer is cancelled", async () => {
  const controller = new AbortController();
  await expect(hashFile(new Blob([bytes]), controller.signal, 37)).resolves.toBe(known(bytes));
  controller.abort();
  await expect(hashFile(new Blob([bytes]), controller.signal, 37)).rejects.toThrow();
});
