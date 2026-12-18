import { z } from "zod";

export const decimal = z.string().trim().transform(value => value.replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 1632))
  .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 1776)).replace("٫", "."))
  .pipe(z.string().regex(/^-?\d+(?:\.\d+)?$/)).transform(Number);
export const locationFields = z.object({
  latitude: decimal.pipe(z.number().min(-90).max(90)),
  longitude: decimal.pipe(z.number().min(-180).max(180)),
  sosAccuracy: decimal.pipe(z.number().min(0.01).max(10000)),
});

export const helpKinds = ["TRAPPED", "INJURED", "MEDICAL", "FIRE", "HAZARD", "MISSING_PERSON", "OTHER"] as const;
export const helpNames = ["latitude", "longitude", "sosAccuracy", "helpCount", "helpNotes"] as const;
export const helpSchema = locationFields.extend({
  helpCount: z.union([z.literal(""), decimal.pipe(z.int().min(1).max(500))]),
  helpNotes: z.string().trim().max(1000),
});

export const helpLimits = { latitude: 24, longitude: 24, sosAccuracy: 24, helpCount: 3, helpNotes: 1000 } as const;
