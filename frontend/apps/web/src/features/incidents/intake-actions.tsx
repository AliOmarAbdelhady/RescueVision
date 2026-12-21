import { CircleX, Construction, Copy, Link2, Plus, TriangleAlert } from "lucide-react";
import { useRef, useState } from "react";
import { z } from "zod";
import { hazardsForRules as kinds, type Intake, type components } from "@rescuevision/api";
import { requestStates } from "@rescuevision/i18n";
import { Command, Invalid } from "@rescuevision/ui";
import { ascii, describe, useCommand } from "../common";
import { pick, severity, type Locale } from "./manage";
import { count } from "./case-correction";

const priority = ["UNTRIAGED", "IMMEDIATE", "DELAYED", "MINOR", "EXPECTANT"] as const;
const roadConditions = ["CLEAR", "DAMAGED", "DEBRIS", "FLOODED", "BLOCKED", "UNKNOWN"] as const;
const depth = z.preprocess(ascii, z.string().regex(/^\d{0,4}$/).refine(value => Number(value) <= 2000));
const segmentId = z.preprocess(ascii, z.string().regex(/^\d{1,16}$/).refine(value => {
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0;
}));
type Report = components["schemas"]["IntakeDetail"];
type Receipt = components["schemas"]["Decision"];

export function useReview(api: Intake, locale: Locale, row: Report | undefined, writable: boolean) {
  const command = useCommand({ api, locale });
  const { t } = locale;
  const lock = useRef(false);
  const [message, show] = useState<{ failure?: string; receipt?: Receipt }>();
  if (!writable || !row || (row.status !== "RECEIVED" && row.status !== "VERIFYING")) return;
  async function submit(write: () => Promise<Receipt>) {
    if (lock.current) throw new Error("Decision already submitted");
    lock.current = true;
    show({});
    try {
      const receipt = await write();
      show({ receipt });
      return t(requestStates[receipt.status]);
    } catch (error) {
      show({ failure: describe(locale, error).message });
      throw error;
    }
  }
  if (message) return { controls: message.failure ? <p role="alert">{message.failure} {t("intakeRecheck")}</p>
    : <p role="status">{message.receipt ? t(requestStates[message.receipt.status]) : t("loading")}</p> };
  return {
    controls: <>
      <Command icon={Plus} {...command} label={t("intakeNew")} inputs={[
        { key: "people", label: t("casePeople"), limit: 3, schema: count, initial: row.people_count?.toString() },
        pick(t, "triage", t("intakeTriage"), priority, "UNTRIAGED"),
      ]} run={values => submit(() => api.verify(row.id, { outcome: "NEW_CASE",
        people_count: count.parse(values.people), triage: z.enum(priority).parse(values.triage) }))} />
      <Command icon={TriangleAlert} {...command} label={t("intakeHazard")} inputs={[
        pick(t, "hazard_type", t("hazardKind"), kinds), severity(locale),
        { key: "water_depth_cm", label: t("hazardWater"), limit: 4, schema: depth },
      ]} run={values => {
        const hazard_type = z.enum(kinds).parse(values.hazard_type);
        const water = depth.parse(values.water_depth_cm);
        if (water && hazard_type !== "FLOOD_WATER") throw new Invalid({ water_depth_cm: t("invalidField") });
        return submit(() => api.verify(row.id, {
          outcome: "HAZARD", hazard_type, severity: Number(values.severity),
          ...(water ? { water_depth_cm: Number(water) } : {}),
        }));
      }} />
      <Command icon={Construction} {...command} label={t("intakeRoad")} inputs={[
        { key: "segment_id", label: t("roadSegmentId"), limit: 16, schema: segmentId },
        pick(t, "road_condition", t("roadCondition"), roadConditions),
        { key: "water_depth_cm", label: t("roadDepth"), limit: 4, schema: depth },
      ]} run={values => {
        const road_condition = z.enum(roadConditions).parse(values.road_condition);
        const water = depth.parse(values.water_depth_cm);
        if (road_condition === "FLOODED" && !water) throw new Invalid({ water_depth_cm: t("invalidField") });
        return submit(() => api.verify(row.id, {
          outcome: "ROAD_OBSERVATION", segment_id: Number(segmentId.parse(values.segment_id)), road_condition,
          ...(water ? { water_depth_cm: Number(water) } : {}),
        }));
      }} />
      <Command icon={CircleX} destructive {...command} label={t("intakeReject")} inputs={[
        { key: "reason", label: t("intakeReason"), limit: 500, schema: z.string().trim().min(3).max(500) },
      ]} run={values => submit(() => api.reject(row.id, values.reason ?? ""))} />
    </>,
    duplicate: (original: string) => <Command icon={Copy} {...command} label={t("intakeDuplicate")}
      run={() => submit(() => api.duplicate(row.id, original))} />,
    link: (id: string) => <Command icon={Link2} {...command} label={t("intakeLink")}
      run={() => submit(() => api.verify(row.id, { outcome: "LINK_CASE", existing_case_id: id }))} />,
  };
}
export type Review = ReturnType<typeof useReview>;
