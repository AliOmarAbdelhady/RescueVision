import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { intent, storageOrigin, type Profile } from "@rescuevision/api";
import { Action, Command } from "@rescuevision/ui";
import { describe } from "../common";
import { download } from "./download";
import { ImportJob } from "./import-job";
import { reportLanguage, type Decision } from "./report-actions";

export function Pdf({ row, actor, api, locale, rejectRead, busy }: Omit<Decision, "actor"> & { actor?: Profile; busy: boolean }) {
  const { t } = locale;
  const [attempt] = useState(() => intent());
  const [job, follow] = useState<string>();
  const [failure, fail] = useState<string>();
  const [pending, wait] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => { request.current?.abort(); }, []);
  const origin = storageOrigin(import.meta.env.VITE_STORAGE_ORIGIN as unknown);
  const generate = actor?.permissions.includes("report.generate");
  const permitted = generate && actor?.permissions.includes("analysis.run");
  async function check(signal: AbortSignal) {
    try { await api.recheck(row, signal); }
    catch (cause) {
      if (!signal.aborted) rejectRead(describe(locale, cause).message);
      throw cause;
    }
  }
  async function save(storage: string) {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    wait(true);
    fail(undefined);
    try {
      await check(controller.signal);
      const file = await api.pdf(row.id, storage, controller.signal);
      await check(controller.signal);
      controller.signal.throwIfAborted();
      download(file, row.id + ".pdf");
    } catch (cause) {
      if (!controller.signal.aborted) fail(describe(locale, cause).message);
    } finally { request.current = null; wait(false); }
  }
  return <>
    {generate && !permitted && <p role="note">{t("errors.report_queue_owner_required")}</p>}
    {permitted && !job && !busy && !pending && <Command locale={locale} label={t("reportExport")}
      inputs={[reportLanguage(locale)]} after={() => Promise.resolve()} describe={error => describe(locale, error)}
      run={async values => {
        const controller = new AbortController();
        request.current = controller;
        const language = z.enum(["en", "ar"]).parse(values.locale);
        try {
          await check(controller.signal);
          follow(await attempt.send({ id: row.id, language }, key => api.enqueue(row.id, language, key)));
          return t("done");
        } finally { request.current = null; }
      }} />}
    {job && permitted && <>
      <ImportJob api={api.jobs} locale={locale} initial={job} kind="REPORT" writable={false} lock={wait} />
      <p>{t("reportCheckFile")}</p>
    </>}
    {failure && <p role="alert">{failure}</p>}
    {row.pdf_ready && (origin ? <Action disabled={busy || pending} label={t(pending ? "loading" : "reportDownload")}
      onPress={() => { void save(origin); }} /> : <p>{t("uploadOrigin")}</p>)}
  </>;
}
