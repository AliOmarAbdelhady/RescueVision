import { useState } from "react";
import { intent, type Jobs } from "@rescuevision/api";
import { Command } from "@rescuevision/ui";
import { describe, fill, Results } from "../common";
import type { Locale } from "./manage";

const states = { QUEUED: "jobQueued", RUNNING: "jobRunning", FAILED: "jobFailed", SUCCEEDED: "jobSucceeded" } as const;

export function ImportJob({ api, locale, initial, lock, kind = "IMPORT_ROADS" }: {
  kind?: "IMPORT_ROADS" | "REGISTER_RASTER"; api: Jobs; locale: Locale; initial: string; lock: (busy: boolean) => void;
}) {
  const { t } = locale;
  const [attempt] = useState(() => intent());
  const [job, follow] = useState<{ id: string; previous?: string }>({ id: initial });
  const query = api.useJob(job.id, kind, job.previous);
  const row = query.isSuccess && query.isFetchedAfterMount ? query.data : undefined;
  return <div className="grid gap-2 wrap-anywhere">
    <p>{fill(t(kind === "IMPORT_ROADS" ? "roadQueued" : "processingJob"), { id: job.id })}</p>
    <Results locale={locale} query={query}>
      {row && <>
        {row.retried_from_job_id && <p>{fill(t("jobReplaces"), { id: row.retried_from_job_id })}</p>}
        <p role="status">{t(states[row.status])} · {(row.progress_pct / 100).toLocaleString(locale.locale, { style: "percent" })}</p>
        {row.error_code && <bdi role="alert">{row.error_code}</bdi>}
        {row.status === "FAILED" && !query.isFetching && <Command locale={locale} label={t("jobRetry")}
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
