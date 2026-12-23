import { RefreshCw } from "lucide-react";
import { useState, type ReactNode } from "react";
import { intent, type components, type Jobs } from "@rescuevision/api";
import { Bone, Slab, Command } from "@rescuevision/ui";
import { describe, fill, Results } from "../common";
import type { Locale } from "./manage";
import { jobFailure } from "@rescuevision/i18n";

export const jobStates = { QUEUED: "jobQueued", RUNNING: "jobRunning", FAILED: "jobFailed", SUCCEEDED: "jobSucceeded" } as const;

export function JobProgress({ locale, status, percent }: { locale: Locale; status: keyof typeof jobStates; percent: number }) {
  return <div className="grid gap-1.5">
    <p className="text-sm font-medium tabular-nums">{locale.t(jobStates[status])} · {(percent / 100).toLocaleString(locale.locale, { style: "percent" })}</p>
    <progress aria-hidden className="block-1.5 inline-full accent-brand-steel" value={percent} max={100} />
  </div>;
}

export function ImportJob({ api, locale, initial, lock, children, writable = true, kind = "IMPORT_ROADS" }: {
  children?: ReactNode; writable?: boolean; kind?: components["schemas"]["Job"]["job_type"]; api: Jobs; locale: Locale; initial: string; lock: (busy: boolean) => void;
}) {
  const { t } = locale;
  const [attempt] = useState(() => intent());
  const [job, follow] = useState<{ id: string; previous?: string }>({ id: initial });
  const query = api.useJob(job.id, kind, job.previous);
  const row = query.isSuccess && query.isFetchedAfterMount ? query.data : undefined;
  return <div className="grid gap-2 wrap-anywhere">
    <p>{fill(t(kind === "IMPORT_ROADS" ? "roadQueued" : "processingJob"), { id: job.id })}</p>
    <Results held={query.isSuccess && !query.isFetchedAfterMount} locale={locale} query={query} pending={<div className="grid gap-1.5"><p className="text-sm font-medium"><Bone size="md" /></p><Slab className="block-1.5 inline-full rounded-full" /></div>}>
      {row && <>
        {row.retried_from_job_id && <p>{fill(t("jobReplaces"), { id: row.retried_from_job_id })}</p>}
        <div role="status"><JobProgress locale={locale} status={row.status} percent={row.progress_pct} /></div>
        {row.error_code && <p role="alert">{jobFailure(t, row.error_code)}</p>}
        {row.session_id && <bdi>{row.session_id}</bdi>}
        {Boolean(row.skipped_low_resolution) && <p>{t("analysisSkipped")} · {row.skipped_low_resolution.toLocaleString(locale.locale)}</p>}
        {row.inference_run_ids.length > 0 && <p>{t("analysisRuns")} · {row.inference_run_ids.length.toLocaleString(locale.locale)}</p>}
        {row.status === "SUCCEEDED" && (kind === "ANALYZE" || kind === "EMBED") && <p>{t("analysisReview")}</p>}
        {row.status === "SUCCEEDED" && query.fetchStatus === "idle" && children}
        {writable && ["ANALYZE", "EMBED", "IMPORT_ROADS", "REGISTER_RASTER", "IMPORT_BUILDINGS"].includes(kind) && row.status === "FAILED" && !query.isFetching && <Command icon={RefreshCw} locale={locale} label={t("jobRetry")}
          describe={(error, keys) => describe(locale, error, keys)} after={() => Promise.resolve()}
          run={async () => {
            lock(true);
            try {
              const id = await attempt.send({ job: row.id }, key => api.retry(row.id, key));
              follow({ id, previous: row.id });
              return t("done");
            } finally { lock(false); }
          }} />}
      </>}
    </Results>
  </div>;
}
