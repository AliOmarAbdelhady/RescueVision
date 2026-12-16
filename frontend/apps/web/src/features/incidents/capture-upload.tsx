import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { storageOrigin } from "@rescuevision/api";
import { captureUpload } from "@rescuevision/api/src/imagery";
import { Action, Command, FileField, Invalid } from "@rescuevision/ui";
import { ascii, describe, fill, Results } from "../common";
import { pick, type Locale, type Props } from "./manage";

const states = { PENDING: "uploadPending", UPLOADED: "uploadReceived", VERIFYING: "uploadChecking",
  ACCEPTED: "uploadAccepted", REJECTED: "uploadRejected", EXPIRED: "uploadExpired" } as const;
const media = ["PHOTO", "VIDEO_FRAME"] as const;
const bands = ["RGB", "THERMAL"] as const;
const accept = "image/jpeg,image/png,image/tiff";
const frame = z.string().transform(ascii).pipe(z.string().regex(/^\d{0,10}$/)).refine(v => Number(v) <= 2147483647);
type Api = ReturnType<typeof captureUpload>;
type Draft = ReturnType<Api["prepare"]>;

function Status({ api, id, locale, retry }: { api: Api; id: string; locale: Locale; retry: () => void }) {
  const query = api.useStatus(id);
  const row = query.isSuccess && query.isFetchedAfterMount && query.data;
  const { t } = locale;
  return <Results query={query} locale={locale}>
    {row && <>
      <p role="status">{t(states[row.status])}</p>
      {row.status === "PENDING" && <Action disabled={query.isFetching} label={t("retry")} onPress={retry} />}
      {row.status === "REJECTED" && <bdi className="wrap-anywhere">{row.reject_code}</bdi>}
      {row.status === "ACCEPTED" && row.result_id && <bdi className="wrap-anywhere">{row.result_id}</bdi>}
    </>}
  </Results>;
}

export function CaptureUpload({ client, scope, incident, session, locale }: Pick<Props, "client" | "scope" | "locale"> & {
  incident: string; session: string;
}) {
  const { t } = locale;
  const api = captureUpload(client, scope, incident, session);
  const origin = storageOrigin(import.meta.env.VITE_STORAGE_ORIGIN as unknown);
  const [file, choose] = useState<File>();
  const [draft, save] = useState<Draft>();
  const [id, issued] = useState<string>();
  const [busy, lock] = useState(false);
  const [error, fail] = useState<string>();
  const [progress, show] = useState<string>();
  const running = useRef<AbortController | null>(null);
  useEffect(() => () => { running.current?.abort(); }, []);
  if (!origin) return <p role="status">{t("uploadOrigin")}</p>;
  function send(next: Draft) {
    if (running.current) return;
    const controller = new AbortController();
    running.current = controller;
    lock(true);
    fail(undefined);
    next.send(controller.signal, issued, (sent, count) => {
      show(fill(t("uploadParts"), { sent: String(sent), total: String(count) }));
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) fail(describe(locale, cause).message);
    }).finally(() => { running.current = null; lock(false); });
  }
  return <section aria-label={t("captureUpload")} className="grid min-inline-0 gap-2">
    <p>{t("uploadKeep")}</p>
    {!draft && <>
      <FileField label={t("captureFile")} accept={accept} disabled={busy} choose={candidate => {
        fail(undefined);
        if (candidate && (!accept.split(",").includes(candidate.type) || !candidate.size || candidate.size > 500 * 1024 * 1024)) {
          fail(t("invalidField")); choose(undefined); return;
        }
        choose(candidate);
      }} />
      {file && <Command locale={locale} after={() => Promise.resolve()} describe={cause => describe(locale, cause)}
        label={t("captureUpload")} inputs={[pick(t, "media_kind", t("captureKind"), media),
          pick(t, "spectral_band", t("captureBand"), bands),
          { key: "frame_index", label: t("captureFrame"), schema: frame, limit: 10 },
          pick(t, "multipart", t("uploadMultipart"), ["yes", "no"], "no")]}
        run={async values => {
          const media_kind = z.enum(media).parse(values.media_kind);
          const index = frame.parse(values.frame_index);
          if (Boolean(index) !== (media_kind === "VIDEO_FRAME")) throw new Invalid({ frame_index: t("invalidField") });
          const next = api.prepare(origin, file, { media_kind, spectral_band: z.enum(bands).parse(values.spectral_band),
            multipart: values.multipart === "yes", ...(index && { frame_index: Number(index) }) });
          save(next);
          send(next);
          return Promise.resolve(t("loading"));
        }} />}
    </>}
    {error && <p role="alert">{error}</p>}
    {busy && <p role="status">{progress ?? t("loading")}</p>}
    {draft && !busy && <>
      {id ? <Status api={api} id={id} locale={locale} retry={() => { send(draft); }} /> :
        <Action label={t("retry")} onPress={() => { send(draft); }} />}
      <Action label={t("chooseNewUpload")} variant="secondary" onPress={() => {
        save(undefined); issued(undefined); choose(undefined); fail(undefined); show(undefined);
      }} />
    </>}
  </section>;
}
