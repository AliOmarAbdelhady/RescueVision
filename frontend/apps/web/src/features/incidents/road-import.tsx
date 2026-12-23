import { FolderOpen, FolderUp, RefreshCw, Upload } from "lucide-react";
import { ImportJob } from "./import-job";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { imports, intent, storageOrigin, type Imports } from "@rescuevision/api";
import { Action, Command, FileField } from "@rescuevision/ui";
import { describe, Results } from "../common";
import { pick, type Locale, type Props } from "./manage";
import { rejection } from "@rescuevision/i18n";
import { DetailWait } from "./shelf-ghosts";

const accept = ".geojson,.json,application/geo+json";
const states = {
  PENDING: "uploadPending", UPLOADED: "uploadReceived", VERIFYING: "uploadChecking",
  ACCEPTED: "uploadAccepted", REJECTED: "uploadRejected", EXPIRED: "uploadExpired",
} as const;

function Verification({ buildings, api, locale, id, retry, lock }: { buildings: boolean; api: Imports; locale: Locale; id: string; retry: () => void; lock: (busy: boolean) => void }) {
  const { t } = locale;
  const query = api.useStatus(id);
  const row = query.data;
  const [attempt] = useState(() => intent());
  const [job, queued] = useState<string>();
  return <Results locale={locale} query={query} pending={<DetailWait lines={["md"]} tools={["md"]} />}>
    {row && <>
      <p role="status">{t(states[row.status])}</p>
      {row.status === "REJECTED" && <p className="wrap-anywhere">{rejection(t, row.reject_code)}</p>}
      {query.isSuccess && row.status === "PENDING" && <Action icon={RefreshCw} label={t("retry")} disabled={query.isFetching} onPress={retry} />}
      {job ? <ImportJob kind={buildings ? "IMPORT_BUILDINGS" : "IMPORT_ROADS"} api={api.jobs} initial={job} lock={lock} locale={locale} /> :
        query.isSuccess && query.isFetchedAfterMount && !query.isFetching && row.status === "ACCEPTED" && row.result_id && <Command icon={FolderUp} locale={locale} label={t(buildings ? "buildingImport" : "roadImport")}
          inputs={[pick(t, "source", t(buildings ? "buildingSource" : "roadSource"), ["OSM", "OVERTURE"])]}
          after={() => Promise.resolve()} describe={error => describe(locale, error)} run={async values => {
            const source = z.enum(["OSM", "OVERTURE"]).parse(values.source);
            lock(true);
            try {
              queued(await attempt.send({ id, source }, key => buildings ? api.footprints(id, source, key) : api.enqueue(id, source, key)));
            } finally {
              lock(false);
            }
            return t("done");
          }} />}
    </>}
  </Results>;
}

interface Draft { file: File; create: string; complete: string }

export function MapImport({ buildings = false, client, scope, incident, locale, origin }: Pick<Props, "client" | "scope" | "locale"> & {
  buildings?: boolean; incident: string; origin?: unknown;
}) {
  const { t } = locale;
  const [api] = useState(() => imports(client, scope, incident));
  const [version, reset] = useState(0);
  const [draft, save] = useState<Draft>();
  const [id, track] = useState<string>();
  const [submitting, lock] = useState(false);
  const [busy, wait] = useState(false);
  const [failure, fail] = useState<string>();
  const running = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => { running.current?.abort(); }, []);
  const storage = storageOrigin(origin);
  if (!storage) return <p role="status">{t("uploadOrigin")}</p>;
  function choose(file?: File) {
    track(undefined);
    fail(undefined);
    save(undefined);
    if (!file) return;
    if (!/\.geojson$|\.json$/i.test(file.name) || file.size < 1 || file.size > 32 * 1024 * 1024) {
      fail(t("invalidField"));
      return;
    }
    save({ file, create: crypto.randomUUID(), complete: crypto.randomUUID() });
  }
  function send() {
    if (running.current || !storage || !draft) return;
    const controller = new AbortController();
    running.current = controller;
    wait(true);
    fail(undefined);
    api.transfer(storage, draft.file, draft.create, draft.complete, controller.signal, track, id)
      .catch((error: unknown) => { if (!controller.signal.aborted) fail(describe(locale, error).message); })
      .finally(() => { running.current = undefined; wait(false); });
  }
  return <section className="grid gap-2" aria-label={t(buildings ? "buildingImport" : "roadImport")}>
    <h4>{t(buildings ? "buildingImport" : "roadImport")}</h4>
    <p>{t(buildings ? "buildingFileHelp" : "roadFileHelp")}</p>
    <FileField key={version} label={t(buildings ? "buildingFile" : "roadFile")} accept={accept} choose={choose} disabled={busy || submitting} />
    {id && !busy && <Action icon={FolderOpen} variant="secondary" label={t("chooseNewUpload")} disabled={submitting}
      onPress={() => { choose(); reset(value => value + 1); }} />}
    {failure && <p role="alert">{failure}</p>}
    {busy ? <p role="status">{t("loading")}</p> : id ?
      <Verification buildings={buildings} key={id} api={api} locale={locale} id={id} retry={send} lock={lock} /> :
      <Action icon={Upload} variant="secondary" label={t("roadUpload")} disabled={!draft} onPress={send} />}
  </section>;
}
