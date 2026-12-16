import { useRef, useState } from "react";
import { z } from "zod";
import { type Intake, type components } from "@rescuevision/api";
import { requestStates } from "@rescuevision/i18n";
import { Command } from "@rescuevision/ui";
import { describe, useCommand } from "../common";
import { pick, type Locale } from "./manage";
import { count } from "./case-correction";

const priority = ["UNTRIAGED", "IMMEDIATE", "DELAYED", "MINOR", "EXPECTANT"] as const;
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
      <p>{t("errors.citizen_conversion_owner_required")}</p>
      <Command {...command} label={t("intakeNew")} inputs={[
        { key: "people", label: t("casePeople"), limit: 3, schema: count, initial: row.people_count?.toString() },
        pick(t, "triage", t("intakeTriage"), priority, "UNTRIAGED"),
      ]} run={values => submit(() => api.verify(row.id, { outcome: "NEW_CASE",
        people_count: count.parse(values.people), triage: z.enum(priority).parse(values.triage) }))} />
      <Command {...command} label={t("intakeReject")} inputs={[
        { key: "reason", label: t("intakeReason"), limit: 500, schema: z.string().trim().min(3).max(500) },
      ]} run={values => submit(() => api.reject(row.id, values.reason ?? ""))} />
    </>,
    duplicate: (original: string) => <Command {...command} label={t("intakeDuplicate")}
      run={() => submit(() => api.duplicate(row.id, original))} />,
    link: (id: string) => <Command {...command} label={t("intakeLink")}
      run={() => submit(() => api.verify(row.id, { outcome: "LINK_CASE", existing_case_id: id }))} />,
  };
}
export type Review = ReturnType<typeof useReview>;
