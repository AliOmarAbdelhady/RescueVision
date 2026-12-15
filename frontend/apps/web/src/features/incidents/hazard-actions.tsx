import { useState } from "react";
import { z } from "zod";
import { intent, type Hazards, type Profile, type components } from "@rescuevision/api";
import { Command, Invalid, type Input } from "@rescuevision/ui";
import { ascii, useCommand } from "../common";
import { edges, pick, point, pointFields, ring, severity, type Locale } from "./manage";

type Model = components["schemas"];
interface Props { api: Hazards; locale: Locale; user: Profile }
const kinds = ["FLOOD_WATER", "FIRE", "SMOKE", "DOWNED_POWER_LINE", "GAS_LEAK",
  "COLLAPSE_RISK", "DEBRIS", "SINKHOLE", "CHEMICAL_SPILL"] as const;
const accuracy = z.preprocess(ascii, z.string().regex(/^\d{1,5}(\.\d{1,4})?$/)
  .refine(value => Number(value) >= 0.01 && Number(value) <= 10000));
const depth = z.preprocess(ascii, z.string().regex(/^\d{0,4}$/).refine(value => Number(value) <= 2000));

function evaluates(user: Profile) {
  return user.permissions.includes("analysis.run") || user.permissions.includes("alert.resolve");
}

export function Report({ api, locale, user }: Props) {
  const command = useCommand({ api, locale });
  const [attempt] = useState(() => intent());
  const { t } = locale;
  if (!user.permissions.includes("hazard.report")) return null;
  if (!evaluates(user)) return <p role="status">{t("errors.hazard_engine_owner_required")}</p>;
  const fields: Input[] = [
    pick(t, "hazard_type", t("hazardKind"), kinds), severity(locale),
    { key: "location_error_m", label: t("hazardAccuracy"), limit: 10, schema: accuracy },
    { key: "water_depth_cm", label: t("hazardWater"), limit: 4, schema: depth },
  ];
  async function submit(values: Record<string, string>, geom: Model["Report"]["geom"]) {
    const hazard_type = z.enum(kinds).parse(values.hazard_type);
    const water = depth.parse(values.water_depth_cm);
    if (water && hazard_type !== "FLOOD_WATER") throw new Invalid({ water_depth_cm: t("invalidField") });
    const body = { geom, hazard_type, severity: Number(values.severity),
      location_error_m: Number(accuracy.parse(values.location_error_m)), attributes: water ? { water_depth_cm: Number(water) } : {} };
    await attempt.send(body, key => api.report(body, key));
    return t("done");
  }
  return <>
    <p role="status">{t("errors.hazard_media_owner_required")}</p>
    <Command {...command} label={t("hazardPoint")} inputs={[...fields, ...pointFields(t)]}
      run={values => submit(values, { type: "Point", coordinates: point(t, values) })} />
    <Command {...command} label={t("hazardPolygon")} inputs={[...fields, ...edges(t)]}
      run={values => submit(values, { type: "Polygon", coordinates: [ring(t, values)] })} />
  </>;
}

export function Review({ api, locale, user, row }: Props & { row: Pick<Model["Hazard"], "id" | "status" | "expires_at"> }) {
  const command = useCommand({ api, locale });
  const { t } = locale;
  const [opened] = useState(Date.now);
  if (!evaluates(user) || !(user.permissions.includes("case.verify") || user.permissions.includes("alert.resolve"))) return null;
  if (row.status !== "SUSPECTED" && row.status !== "CONFIRMED") return null;
  const choices: Model["Change"]["status"][] = ["MITIGATED", "EXPIRED"];
  if (row.status === "SUSPECTED" && (!row.expires_at || Date.parse(row.expires_at) > opened)) choices.unshift("CONFIRMED");
  return <Command {...command} label={t("hazardChange")} inputs={[
    pick(t, "status", t("status"), choices),
    { key: "note", label: t("hazardNote"), limit: 500, schema: z.string().trim().max(500) },
  ]} run={async values => {
    const status = z.enum(choices).parse(values.status);
    if (status === "CONFIRMED" && row.expires_at && Date.parse(row.expires_at) <= Date.now()) {
      throw new Invalid({ status: t("errors.hazard_transition") });
    }
    const note = (values.note ?? "").trim();
    await api.change(row.id, { status, note: note || null });
    return t("done");
  }} />;
}
