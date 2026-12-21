import { z } from "zod";

// The self-service identity fields supported by PATCH /me.
export const contactFields = ["full_name", "phone"] as const;
export const contactLimits = { full_name: 120, phone: 32 };
export const contactChecks = {
  full_name: z.string().trim().min(1).max(contactLimits.full_name),
  phone: z.string().trim().max(contactLimits.phone).regex(/^[0-9+() -]*$/).refine(value => !value || /\d/.test(value)),
};
export function contactChange({ full_name, phone }: Record<typeof contactFields[number], string>) {
  return { full_name: contactChecks.full_name.parse(full_name), phone: contactChecks.phone.parse(phone) || null };
}

export function phoneDigits(value: string) {
  return value.replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) % 16));
}

export function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return [parts[0], parts.length > 1 ? parts.at(-1) : ""].map(word => Array.from(word ?? "")[0]).join("").toUpperCase();
}

// Personal avatars never enter the incident evidence pipeline. Verify size,
// file signature and pixel count before a decoder allocates the full image.
export const portraitTypes = ["image/jpeg", "image/png"];
export const portraitBytes = 4 * 1024 * 1024;
export function validatePortrait(bytes: Uint8Array, mime: string) {
  const invalid = new RangeError("portrait");
  if (bytes.length < 24 || bytes.length > portraitBytes) throw invalid;
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  function check(width: number, height: number) {
    if (!width || !height || width > 8192 || height > 8192 || width * height > 16_000_000) throw invalid;
  }
  if (mime === "image/png" && data.getUint32(0) === 0x89504e47 && data.getUint32(4) === 0x0d0a1a0a &&
    data.getUint32(12) === 0x49484452) {
    check(data.getUint32(16), data.getUint32(20));
    return;
  }
  if (mime === "image/jpeg" && data.getUint16(0) === 0xffd8) {
    // Skip metadata and quantization tables until a baseline or progressive frame.
    let offset = 2;
    while (offset + 9 < bytes.length && bytes[offset] === 255) {
      const marker = bytes[offset + 1];
      const length = data.getUint16(offset + 2);
      if (marker === 255) { offset++; continue; }
      if (length < 2 || offset + length + 2 > bytes.length || marker === 0xda) break;
      if ((marker === 0xc0 || marker === 0xc1 || marker === 0xc2) && length >= 8) {
        check(data.getUint16(offset + 7), data.getUint16(offset + 5));
        return;
      }
      offset += length + 2;
    }
  }
  throw invalid;
}
