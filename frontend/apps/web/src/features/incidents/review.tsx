import { Check, CircleX, Pencil, Undo2 } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import type { components } from "@rescuevision/api";
import type { Buildings } from "@rescuevision/api/src/buildings";
import { Action, Command } from "@rescuevision/ui";
import { grades } from "../admin/prices";
import { describe, useCommand, value } from "../common";
import { pick, type Locale } from "./manage";

interface Props { api: Buildings; locale: Locale; row: components["schemas"]["Assessment"] }
const reviewIcons = { CONFIRMED: Check, CORRECTED: Pencil, REJECTED: CircleX };
const actions = { CONFIRMED: "gradeConfirm", CORRECTED: "gradeCorrect", REJECTED: "gradeReject" } as const;
export function Review({ api, locale, row }: Props) {
  const command = useCommand({ api, locale });
  const { t } = locale;
  const [decision, choose] = useState<keyof typeof actions>();
  const [failure, fail] = useState<string>();
  const [saved, finish] = useState(false);
  const [busy, wait] = useState(false);
  if (failure) return <p role="alert">{failure}</p>;
  if (saved) return <p role="status">{t("gradeResult")}</p>;
  return <>
    {!decision && <div className="flex flex-wrap gap-2">{(["CONFIRMED", "CORRECTED", "REJECTED"] as const).map(choice =>
      <Action icon={reviewIcons[choice]} destructive={choice === "REJECTED"} key={choice} variant="secondary" label={t(actions[choice])} onPress={() => { choose(choice); }} />)}</div>}
    {decision && <Action icon={Undo2} variant="secondary" disabled={busy} label={t("gradeChange")} onPress={() => { choose(undefined); }} />}
    {decision && <Command icon={reviewIcons[decision]} destructive={decision === "REJECTED"} key={decision} {...command} label={t(actions[decision]) + " · " + t(row.damage_grade)} inputs={[
      ...(decision === "CORRECTED" ? [pick(t, "damage_grade", t("damageGrade"), grades)] : []),
      ...(decision === "CONFIRMED" ? [] : [{ key: "reason", label: t("gradeReason"), limit: 500, schema: z.string().trim().min(3).max(500) }]),
    ]} run={async values => {
      wait(true);
      try {
        await api.review(row.building_id, row.id, { decision,
          ...(decision === "CONFIRMED" ? {} : { reason: value(values, "reason") }),
          ...(decision === "CORRECTED" ? { damage_grade: z.enum(grades).parse(values.damage_grade) } : {}),
        });
        finish(true);
        return t("gradeResult");
      } catch (error) {
        fail(describe(locale, error).message);
        throw error;
      }
    }} />}
  </>;
}
