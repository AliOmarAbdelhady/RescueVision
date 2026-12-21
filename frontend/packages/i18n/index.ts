import en from "./en.json";
import ar from "./ar.json";

export function language(tag: string) {
  const locale = /^ar(?:-|$)/i.test(tag) ? "ar" : "en";
  const messages = locale === "ar" ? ar : en;
  return {
    locale,
    dir: locale === "ar" ? "rtl" : "ltr",
    t: (key: keyof typeof en) => messages[key],
  } as const;
}

type Locale = ReturnType<typeof language>;

const roles = ["PLATFORM_ADMIN", "AGENCY_ADMIN", "COMMANDER", "ANALYST", "FIELD_RESPONDER"] as const;
export function roleLabel(t: Locale["t"], code: string, name = t("UNKNOWN")) {
  const role = roles.find(value => value === code);
  return role ? t(role) : name;
}

// The default three fraction digits can move a displayed point by a city block.
// Keep precision on readouts. Editable coordinates and request payloads remain numeric.
export function localizedNumber({ locale }: Locale, value: number) {
  return value.toLocaleString(locale, { useGrouping: false, maximumFractionDigits: 20 });
}

export function coordinates(locale: Locale, point: { lat: number; lon: number }, errorM?: number) {
  const values = { lat: localizedNumber(locale, point.lat), lon: localizedNumber(locale, point.lon) };
  return errorM === undefined ? fill(locale.t("zonePoint"), values) :
    fill(locale.t("sosPlace"), { ...values, error: localizedNumber(locale, errorM) });
}

// Only the expected catalogue key for this notification kind and field is translated.
const kinds = { SOS: "sos", ASSIGNMENT: "assignment", INVITATION: "invitation", ROUTE_CHANGED: "route_changed" } as const;
export function notificationText(t: Locale["t"], row: { kind: string; title: string; body: string }, field: "title" | "body") {
  if (!Object.hasOwn(kinds, row.kind)) return row[field];
  const expected = `notifications.${kinds[row.kind as keyof typeof kinds]}.${field}` as const;
  return row[field] === expected ? t(expected) : row[field];
}

export const requestStates = {
  RECEIVED: "citizenReceived", VERIFYING: "citizenVerifying", VERIFIED: "citizenVerifiedRequest",
  DUPLICATE: "citizenDuplicate", REJECTED: "citizenRejected", CONVERTED: "citizenConverted",
} as const;

// Reasons a verified upload was refused. An unknown code stays generic instead of reaching the screen.
const rejections = {
  duplicate: "rejectDuplicate", size_mismatch: "rejectSize", hash_mismatch: "rejectHash", mime_mismatch: "rejectType",
  decoded_size: "rejectDecoded", invalid_image: "rejectImage", invalid_raster: "rejectRaster", missing_crs: "rejectCrs",
  invalid_tileset: "rejectTileset", invalid_geojson: "rejectGeojson",
  authority_revoked: "rejectAuthority",
} as const;
export function rejection(t: Locale["t"], code: string | null) {
  return t(code && Object.hasOwn(rejections, code) ? rejections[code as keyof typeof rejections] : "rejectOther");
}

// Why access ended. A manager's own words are shown as written.
export function accessClosed(t: Locale["t"], reason: string) {
  return reason === "participation_ended" ? t("closedParticipation") : reason === "account_changed" ? t("closedAccount") : reason;
}

const failures = {
  ai_unavailable: "failureModel", attempts_exhausted: "failureAttempts", invalid_analysis: "failureAnalysis",
  handler_unavailable: "failureHandler", report_changed: "failureReport", invalid_road_network: "failureRoads",
  invalid_building_map: "failureBuildings", invalid_raster: "rejectRaster",
  authority_revoked: "failureAuthority",
} as const;
export function jobFailure(t: Locale["t"], code: string) {
  return t(Object.hasOwn(failures, code) ? failures[code as keyof typeof failures] : "failureOther");
}

const knownStepReasons = new Set(["preflight_failed", "worker_timeout", "model_unapproved", "capability_disabled", "missing_input"]);
export function stepReason(t: Locale["t"], code: string) {
  if (knownStepReasons.has(code)) {
    return t(`stepReason_${code as "preflight_failed" | "worker_timeout" | "model_unapproved" | "capability_disabled" | "missing_input"}`);
  }
  return t("stepReason_unknown");
}

export function groupLabel(locale: Locale, index: number, kind: string, count: number) {
  return locale.t("ingestGroup").replace("{number}", (index + 1).toLocaleString(locale.locale))
    .replace("{kind}", kind).replace("{count}", count.toLocaleString(locale.locale));
}

export function groupReason(t: Locale["t"], reason: string) {
  return t(reason === "missing_gps" ? "skip_missing_gps" : reason === "conflicting_thermal_tags" ? "ingestThermalConflict" : "ingestGroupReview");
}

// Fill {name} placeholders of a translated template.
export function fill(template: string, values: Record<string, string>) {
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => values[name] ?? whole);
}

// Today's times need no date beside them.
export function moment({ locale }: Locale, at: number) {
  const when = new Date(at);
  return when.toDateString() === new Date().toDateString() ? when.toLocaleTimeString(locale) : when.toLocaleString(locale);
}

// Lengths and times the way people say them on the road.
export function distance({ locale, t }: Locale, metres: number) {
  return metres < 1000 ? t("mapMetres").replace("{n}", (Math.round(metres / 10) * 10).toLocaleString(locale)) :
    t("mapKilometres").replace("{n}", (metres / 1000).toLocaleString(locale, { maximumFractionDigits: 1 }));
}
export function minutes({ locale, t }: Locale, seconds: number) {
  return t("mapMinutes").replace("{n}", Math.max(1, Math.round(seconds / 60)).toLocaleString(locale));
}
