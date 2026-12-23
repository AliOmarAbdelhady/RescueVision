import { ClipboardCheck, UserRoundPlus } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import type { AssistanceCase, Cases } from "@rescuevision/api";
import { Command, Invalid } from "@rescuevision/ui";
import { describe, Results, useCommand } from "../common";
import type { Locale } from "./manage";
import { Knob } from "../ghosts";

interface Props { api: Cases; locale: Locale; row: AssistanceCase; assign: boolean }
type Decide = (write: () => Promise<unknown>) => Promise<string>;

function Assignment({ api, locale, row, decide }: Props & { decide: Decide }) {
  const { t } = locale;
  const command = useCommand({ api, locale });
  const query = api.useMissions();
  const available = query.isSuccess && query.isFetchedAfterMount ? query.data.pages.flatMap(page => page.items)
    .filter(mission => mission.incident_id === row.incident_id && mission.status !== "CANCELLED" && mission.status !== "COMPLETED") : [];
  return <Results query={query} locale={locale} empty={!available.length} pending={<Knob size="lg" />}>
    {!query.isFetching && <Command icon={UserRoundPlus} {...command} label={t("caseAssign")} inputs={[{
      key: "mission_id", label: t("caseChooseMission"), schema: z.uuid(), limit: 36,
      choices: available.map(item => ({ value: item.id, label: item.code + " · " + item.title })),
    }]} run={values => {
      const chosen = available.find(item => item.id === values.mission_id);
      if (!chosen) throw new Invalid({ mission_id: t("invalidField") });
      return decide(() => api.assign(row.id, chosen.id));
    }} />}
  </Results>;
}

export function Decisions(props: Props) {
  const { api, row, locale, assign } = props;
  const { t } = locale;
  const command = useCommand(props);
  const [failure, report] = useState<string>();
  async function decide(write: () => Promise<unknown>) {
    try {
      await write();
      return t("done");
    } catch (error) {
      // CS-12 and CS-13 are unkeyed. Require a fresh detail before another attempt.
      report(describe(locale, error).message);
      throw error;
    }
  }
  if (failure) return <p role="alert">{failure} {t("caseRecheck")}</p>;
  if (row.status === "VERIFIED" && assign) return <Assignment {...props} decide={decide} />;
  if (row.status !== "DETECTED") return null;
  return <>
    <p>{t("caseManual")}</p>
    <Command icon={ClipboardCheck} {...command} label={t("caseVerify")} inputs={[
      { key: "note", label: t("caseVerifyNote"), limit: 500, schema: z.string().trim().max(500) },
    ]} run={values => decide(() => api.verify(row.id, values.note?.trim() ? values.note.trim() : null))} />
  </>;
}
