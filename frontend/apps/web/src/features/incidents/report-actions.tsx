import { CircleCheck, Globe2, Pencil, Plus, SendHorizontal, Undo2 } from "lucide-react";
import { Share } from "./share";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import type { Profile } from "@rescuevision/api";
import type { Report, Reports } from "@rescuevision/api/src/reports";
import { Command, Invalid } from "@rescuevision/ui";
import { describe, text, useCommand, value } from "../common";
import { pick, type Locale } from "./manage";

const types = ["SITUATION_REPORT", "DAMAGE_AND_COST", "CASUALTY_SUMMARY", "MISSION_AFTER_ACTION", "FULL_INCIDENT"] as const;
const optional = (schema: z.ZodType) => z.union([z.literal(""), schema]);
const nullable = (raw?: string) => raw === "" ? null : raw ?? null;
const date = z.iso.datetime({ offset: true });
interface Panel { api: Reports; locale: Locale }
export function reportLanguage(locale: Locale) {
  return { key: "locale", label: locale.t("reportLocale"), initial: locale.locale, limit: 2, schema: z.enum(["ar", "en"]),
    choices: [{ value: "ar", label: locale.t("reportArabic") }, { value: "en", label: locale.t("reportEnglish") }] };
}
export function Draft({ api, locale }: Panel) {
  const { t } = locale;
  const command = useCommand({ api, locale });
  return <>
    <p>{t("reportPeriod")}</p>
    <Command icon={Plus} {...command} label={t("reportNew")} inputs={[
      text("title", t("reportTitle"), "", 200), pick(t, "report_type", t("reportType"), types), reportLanguage(locale),
      { key: "period_from", label: t("reportStart"), limit: 40, schema: optional(date) },
      { key: "period_to", label: t("reportEnd"), limit: 40, schema: optional(date) },
      { key: "scope_zone_id", label: t("reportScope"), limit: 36, schema: optional(z.uuid()) },
      { key: "mission_id", label: t("reportMission"), limit: 36, schema: optional(z.uuid()) },
    ]} run={async values => {
      const kind = z.enum(types).parse(values.report_type);
      if ((kind === "MISSION_AFTER_ACTION") !== !!values.mission_id) throw new Invalid({ mission_id: t("invalidField") });
      if (values.period_from && values.period_to && Date.parse(values.period_from) > Date.parse(values.period_to)) {
        throw new Invalid({ period_to: t("invalidField") });
      }
      const created = await api.create({ report_type: kind, title: value(values, "title"),
        locale: z.enum(["ar", "en"]).parse(values.locale), period_from: nullable(values.period_from),
        period_to: nullable(values.period_to), scope_zone_id: nullable(values.scope_zone_id), mission_id: nullable(values.mission_id) });
      return t("done") + " · " + created.id;
    }} />
  </>;
}

export interface Decision extends Panel { rejectRead: (error: string) => void; actor: Profile; row: Report }
export function ReportActions({ rejectRead, actor, row, api, locale }: Decision) {
  const { t } = locale;
  const command = useCommand({ api, locale });
  const [error, fail] = useState<string>();
  const [busy, wait] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => { request.current?.abort(); }, []);
  async function act(write: () => Promise<Report>) {
    if (request.current) throw new Invalid({});
    const controller = new AbortController();
    request.current = controller;
    wait(true);
    try {
      await api.recheck(row, controller.signal).catch((cause: unknown) => {
        if (!controller.signal.aborted) rejectRead(describe(locale, cause).message);
        throw cause;
      });
      await write();
      return t("done");
    } catch (cause) {
      fail(describe(locale, cause).message);
      throw cause;
    }
  }
  const generate = actor.permissions.includes("report.generate");
  const approve = actor.permissions.includes("report.approve");
  if (error) return <p role="alert">{error} {t("reportRecheck")}</p>;
  if (busy) return <p role="status">{t("loading")}</p>;
  if (row.status === "DRAFT" && generate) return <>
    <Command icon={Pencil} {...command} label={t("reportEdit")} inputs={[
      ...(approve ? [text("title", t("reportTitle"), row.title, 200)] : []),
      { key: "commentary", label: t("reportCommentary"), initial: row.commentary ?? "", limit: 10000, schema: z.string().max(10000) },
    ]} run={values => act(() => api.edit(row, approve
      ? { title: value(values, "title"), commentary: nullable(values.commentary) }
      : { commentary: nullable(values.commentary) }))} />
    <Command icon={SendHorizontal} {...command} label={t("reportSubmit")} run={() => act(() => api.submit(row))} />
  </>;
  if (actor.role_code !== "COMMANDER") return null;
  if (row.status === "PUBLISHED" && actor.permissions.includes("report.share")) {
    return <Share api={api} actor={actor} row={row} locale={locale} act={act} />;
  }
  if (!approve) return null;
  if (row.status === "APPROVED") return <Command icon={Globe2} {...command} label={t("reportPublish")} run={() => act(() => api.publish(row))} />;
  if (row.status === "PENDING_APPROVAL") return <>
    <Command icon={Undo2} {...command} label={t("reportReturn")} inputs={[
      { key: "review_note", label: t("reportReviewNote"), limit: 2000, schema: z.string().trim().min(3).max(2000) },
    ]} run={values => act(() => api.sendBack(row, value(values, "review_note")))} />
    <Command icon={CircleCheck} {...command} label={t("reportApprove")} inputs={[
      { key: "review_note", label: t("reportReviewNote"), limit: 2000, schema: z.string().max(2000) },
    ]} run={values => act(() => api.approve(row, nullable(values.review_note?.trim()) ?? undefined))} />
  </>;
  return null;
}
