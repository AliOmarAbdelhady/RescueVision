import { Activity, ScanSearch, Search } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { intent } from "@rescuevision/api";
import { Similar } from "./similar";
import { analysis, analysisTasks, type Captures } from "@rescuevision/api/src/imagery";
import { Bone, Slab, Action, Command } from "@rescuevision/ui";
import { describe, Results } from "../common";
import { ImportJob, JobProgress } from "./import-job";
import { pick, type Props } from "./manage";
import { SlipGhost } from "../ghosts";

interface Panel extends Omit<Props, "user"> { incident: string }
export function Submit({ client, scope, incident, session, locale, crop }: Panel & { session: string; crop?: Captures }) {
  const { t } = locale;
  const api = analysis(client, scope, incident);
  const [attempt] = useState(() => intent());
  const [cropAttempt] = useState(() => intent());
  const [job, follow] = useState<Awaited<ReturnType<typeof api.queue>> & { building?: string }>();
  const [busy, lock] = useState(false);
  return <>
    <p>{t("STITCH")} · {t("errors.job_type_disabled")}</p>
    {!busy && <Command icon={ScanSearch} locale={locale} label={t("analysisSubmit")} inputs={[pick(t, "task", t("modelTask"), analysisTasks)]}
      describe={cause => describe(locale, cause)} after={() => Promise.resolve()} run={async input => {
        const task = z.enum(analysisTasks).parse(input.task);
        follow(await attempt.send({ task, session }, key => api.queue(session, task, key)));
        return t("jobQueued");
      }} />}
    {crop && !busy && <>
      <p>{t("similarCoverage")}</p>
      <Command icon={Search} locale={locale} label={t("similarPrepare")} inputs={[
        { key: "building", label: t("caseBuildingId"), limit: 36, schema: z.uuid() },
      ]} describe={cause => describe(locale, cause)} after={() => Promise.resolve()} run={async input => {
        const building = z.uuid().parse(input.building);
        const result = await cropAttempt.send({ session, building }, key => api.queue(session, "IMAGE_EMBEDDING", key, building));
        follow({ ...result, building });
        return t("jobQueued");
      }} />
    </>}
    {job && <ImportJob key={job.id} kind={job.kind} initial={job.id} locale={locale} api={api.jobs} lock={lock}>
      {crop && job.building && <Similar api={crop} locale={locale} image={job.building} building />}
    </ImportJob>}
  </>;
}

export function JobList(props: Panel & { writable: boolean }) {
  const [open, toggle] = useState(false);
  return <>
    <Action icon={Activity} expanded={open} label={props.locale.t("analysisJobs")} variant="secondary" onPress={() => { toggle(!open); }} />
    {open && <List {...props} />}
  </>;
}

function List({ client, scope, incident, locale, writable }: Panel & { writable: boolean }) {
  const { t } = locale;
  const api = analysis(client, scope, incident);
  const query = api.useList();
  const [selected, select] = useState<string>();
  const [busy, lock] = useState(false);
  const rows = query.isSuccess && query.isFetchedAfterMount ? query.data.pages.flatMap(page => page.items) : undefined;
  return <Results held={query.isSuccess && !query.isFetchedAfterMount} query={query} locale={locale} empty={rows?.length === 0} pending={<SlipGhost icon={Activity}><p className="text-sm font-medium"><Bone size="lg" /></p><Slab className="block-1.5 inline-full rounded-full" /></SlipGhost>}>
    {rows?.map(row => <article key={row.id} className="grid min-inline-0 gap-2 rounded-lg bg-surface-raised p-3">
      <Action icon={Activity} expanded={selected === row.id} variant="secondary" label={row.id} disabled={busy} onPress={() => { select(selected === row.id ? undefined : row.id); }} />
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <strong>{t(row.job_type)}</strong>
        <time className="text-sm text-fg-muted" dateTime={row.queued_at}>{new Date(row.queued_at).toLocaleString(locale.locale)}</time>
      </div>
      {selected === row.id ? <ImportJob initial={row.id} kind={row.job_type} api={api.jobs} locale={locale} lock={lock} writable={writable} /> :
        <JobProgress locale={locale} status={row.status} percent={row.progress_pct} />}
    </article>)}
  </Results>;
}
