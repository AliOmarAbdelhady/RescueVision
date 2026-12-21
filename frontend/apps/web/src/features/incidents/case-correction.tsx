import { Pencil } from "lucide-react";
import { z } from "zod";
import type { AssistanceCase, Cases, Intent, components } from "@rescuevision/api";
import { Command, Invalid } from "@rescuevision/ui";
import { ascii, useCommand } from "../common";
import { degrees, point, type Locale } from "./manage";

const optional = (schema: z.ZodType) => z.union([z.literal(""), schema]);
export const count = z.preprocess(ascii, z.string().regex(/^\d{1,3}$/).transform(Number).pipe(z.int().min(1).max(500)));
const accuracy = z.preprocess(ascii, z.string().regex(/^\d{1,5}(\.\d{1,6})?$/).transform(Number).pipe(z.number().positive().max(10000)));

export function Correction({ api, locale, row, attempt }: {
  api: Cases; locale: Locale; row: AssistanceCase; attempt: Intent;
}) {
  const { t } = locale;
  const command = useCommand({ api, locale });
  return <>
    <p>{t("caseCorrectionHint")}</p>
    <Command icon={Pencil} {...command} label={t("caseCorrect")} inputs={[
      { key: "people_count", label: t("casePeople"), limit: 3, schema: optional(count) },
      { key: "lat", label: t("latitude"), limit: 12, schema: optional(degrees) },
      { key: "lon", label: t("longitude"), limit: 12, schema: optional(degrees) },
      { key: "location_error_m", label: t("hazardAccuracy"), limit: 12, schema: optional(accuracy) },
      { key: "building_id", label: t("caseBuildingId"), limit: 36, schema: optional(z.uuid()) },
      { key: "transported_to_facility_id", label: t("caseFacilityId"), limit: 36, schema: optional(z.uuid()) },
    ]} run={async values => {
      const body: components["schemas"]["Patch"] = {};
      if (values.people_count && count.parse(values.people_count) !== row.people_count) body.people_count = count.parse(values.people_count);
      if (values.lat || values.lon) {
        for (const key of ["lat", "lon", "location_error_m"]) {
          if (!values[key]) throw new Invalid({ [key]: t("invalidField") });
        }
        const [lon, lat] = point(t, values);
        if (lat !== row.location.lat || lon !== row.location.lon) body.location = { lat, lon };
      }
      if (values.location_error_m) {
        const metres = accuracy.parse(values.location_error_m);
        if (metres !== row.location_error_m || body.location) body.location_error_m = metres;
      }
      for (const key of ["building_id", "transported_to_facility_id"] as const) {
        if (values[key] && values[key] !== row[key]) body[key] = values[key];
      }
      if (!Object.keys(body).length) throw new Invalid({ people_count: t("caseUnchanged") });
      await attempt.send(body, key => api.correct(row.id, body, key));
      return t("done");
    }} />
  </>;
}
