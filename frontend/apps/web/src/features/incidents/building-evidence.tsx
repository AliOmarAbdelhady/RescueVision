import { ClipboardPen } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { intent } from "@rescuevision/api";
import { Review } from "./review";
import type { Buildings } from "@rescuevision/api/src/buildings";
import { Bone, Command, RecoveryBoundary } from "@rescuevision/ui";
import { grades } from "../admin/prices";
import { Results, useCommand, value } from "../common";
import { pick, type Locale } from "./manage";
import { Original } from "./original";
import { Knob } from "../ghosts";
import { DetailWait } from "./shelf-ghosts";

interface Props { reviewer?: boolean; proposer?: boolean; api: Buildings; locale: Locale; id: string }
function Photos({ api, locale, id }: Props) {
  const query = api.useImagery(id);
  const { t } = locale;
  const rows = query.isSuccess && query.isFetchedAfterMount && query.data;
  return <Results held={query.isSuccess && !query.isFetchedAfterMount} query={query} locale={locale} pending={<div className="grid gap-2 md:grid-cols-2">{(["PRE_EVENT", "POST_EVENT"] as const).map(phase => <article key={phase} className="grid min-inline-0 content-start gap-2"><h4>{t(phase)}</h4><Bone size="xl" /><Bone size="md" /><Knob size="lg" /></article>)}</div>}>
    {rows && <div className="grid gap-2 md:grid-cols-2">
      {(["PRE_EVENT", "POST_EVENT"] as const).map(phase => {
        const image = rows.find(item => item.phase === phase);
        return <article key={phase} aria-label={t(phase)} className="grid min-inline-0 gap-2">
          <h4>{t(phase)}</h4>
          {image ? <>
            <bdi>{image.image_id}</bdi>
            {image.captured_at && <time dateTime={image.captured_at}>{new Date(image.captured_at).toLocaleString(locale.locale)}</time>}
            <Original key={image.session_id + image.image_id} api={api} locale={locale} row={image} />
          </> : <p>{t("buildingPhaseGap")}</p>}
        </article>;
      })}
    </div>}
  </Results>;
}

function History({ reviewer, api, locale, id }: Props) {
  const query = api.useAssessments(id);
  const { t } = locale;
  const rows = query.isSuccess && query.isFetchedAfterMount ? query.data.pages.flatMap(page => page.items) : undefined;
  return <Results held={query.isSuccess && !query.isFetchedAfterMount} query={query} locale={locale} empty={rows?.length === 0} pending={<DetailWait lines={["sm", "lg", "md", "md"]} />}>
    {rows?.map(row => <article key={row.id} className="grid gap-2">
      {row.is_current && <strong>{t("buildingCurrent")}</strong>}
      <p>{t(row.review_status === "PENDING" ? "gradePending" : row.review_status)} · {t(row.damage_grade)}</p>
      <p>{row.method === "AI_BEFORE_AFTER" || row.method === "AI_POST_ONLY" || row.method === "FIELD_INSPECTION" ?
        t(row.method) : t("UNKNOWN")}</p>
      <time dateTime={row.created_at}>{new Date(row.created_at).toLocaleString(locale.locale)}</time>
      {row.inference_run_id && <bdi>{row.inference_run_id}</bdi>}
      {row.review_note && <bdi>{row.review_note}</bdi>}
      {row.reviewed_at && <time dateTime={row.reviewed_at}>{new Date(row.reviewed_at).toLocaleString(locale.locale)}</time>}
      {reviewer && !query.isFetching && row.review_status === "PENDING" &&
        <Review key={query.dataUpdatedAt} api={api} locale={locale} row={row} />}
    </article>)}
  </Results>;
}
function Propose({ api, locale, id }: Pick<Props, "api" | "locale" | "id">) {
  const { t } = locale;
  const command = useCommand({ api, locale });
  const [attempt] = useState(() => intent());
  return <Command icon={ClipboardPen} {...command} label={t("gradePropose")} inputs={[
    pick(t, "damage_grade", t("damageGrade"), grades),
    { key: "reason", label: t("gradeReason"), limit: 500, schema: z.string().trim().min(3).max(500) },
  ]} run={async values => {
    const body = { damage_grade: z.enum(grades).parse(values.damage_grade), reason: value(values, "reason") };
    await attempt.send({ id, body }, key => api.propose(id, body, key));
    return t("gradeProposed");
  }} />;
}

export function BuildingEvidence(props: Props) {
  return <>
    {props.proposer && <Propose api={props.api} locale={props.locale} id={props.id} />}
    <RecoveryBoundary locale={props.locale}><Photos {...props} /></RecoveryBoundary>
    <RecoveryBoundary locale={props.locale}><History {...props} /></RecoveryBoundary>
  </>;
}
