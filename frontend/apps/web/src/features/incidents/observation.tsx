import { Construction } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { intent, type Profile, type Roads } from "@rescuevision/api";
import { Command, Invalid } from "@rescuevision/ui";
import { ascii, useCommand } from "../common";
import { pick, type Locale } from "./manage";

const conditions = ["CLEAR", "DAMAGED", "DEBRIS", "FLOODED", "BLOCKED", "UNKNOWN"] as const;
const depth = z.preprocess(ascii, z.string().regex(/^\d{0,4}$/).refine(value => Number(value) <= 2000));
interface Props { api: Roads; id: number; locale: Locale; closed: boolean; user: Profile }

export function Observation({ api, id, locale, closed, user }: Props) {
  const { t } = locale;
  const [attempt] = useState(() => intent());
  const command = useCommand({ api, locale });
  if (!user.permissions.includes("hazard.report")) return null;
  if (closed) return <p role="status">{t("errors.road_hazard_closed")}</p>;
  return <Command icon={Construction} {...command} label={t("roadReport")} inputs={[
    pick(t, "condition", t("roadCondition"), conditions),
    { key: "water_depth_cm", label: t("roadDepth"), limit: 4, schema: depth },
  ]} run={async values => {
    const condition = z.enum(conditions).parse(values.condition);
    const water = depth.parse(values.water_depth_cm);
    if (condition === "FLOODED" && !water) throw new Invalid({ water_depth_cm: t("invalidField") });
    const body = { condition, water_depth_cm: water ? Number(water) : null };
    await attempt.send({ id, body }, key => api.observe(id, body, key));
    return t("roadRecorded");
  }} />;
}
