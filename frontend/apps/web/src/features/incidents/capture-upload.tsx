import { FolderOpen, RefreshCw, UploadCloud } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { z } from "zod";
import { storageOrigin } from "@rescuevision/api";
import { captureUpload } from "@rescuevision/api/src/imagery";
import { Action, Command, FileField, Invalid, type Input } from "@rescuevision/ui";
import { ascii, describe, fill, Results } from "../common";
import { pick, type Locale, type Props } from "./manage";
import { rejection } from "@rescuevision/i18n";
import { DetailWait } from "./shelf-ghosts";

const states = { PENDING: "uploadPending", UPLOADED: "uploadReceived", VERIFYING: "uploadChecking",
  ACCEPTED: "uploadAccepted", REJECTED: "uploadRejected", EXPIRED: "uploadExpired" } as const;
const media = ["PHOTO", "VIDEO_FRAME"] as const;
const bands = ["RGB", "THERMAL"] as const;

const frame = z.string().transform(ascii).pipe(z.string().regex(/^\d{0,10}$/)).refine(v => Number(v) <= 2147483647);
type Api = ReturnType<typeof captureUpload>;
type Draft = ReturnType<Api["prepare"]>;

type Accepted = (id: string, lock: (busy: boolean) => void) => ReactNode;
function Status({ api, id, locale, retry, accepted, lock }: { api: Pick<Api, "useStatus">; accepted?: Accepted; lock: (busy: boolean) => void; id: string; locale: Locale; retry: () => void }) {
  const query = api.useStatus(id);
  const row = query.isSuccess && query.isFetchedAfterMount && query.data;
  const { t } = locale;
  return <Results held={query.isSuccess && !query.isFetchedAfterMount} query={query} locale={locale} pending={<DetailWait lines={["md"]} />}>
    {row && <>
      <p role="status">{t(states[row.status])}</p>
      {row.status === "PENDING" && <Action icon={RefreshCw} disabled={query.isFetching} label={t("retry")} onPress={retry} />}
      {row.status === "REJECTED" && <p className="wrap-anywhere">{rejection(t, row.reject_code)}</p>}
      {row.status === "ACCEPTED" && row.result_id && <bdi className="wrap-anywhere">{row.result_id}</bdi>}
      {row.status === "ACCEPTED" && row.result_id && accepted?.(id, lock)}
    </>}
  </Results>;
}

export function CaptureUpload({ client, scope, incident, session, locale }: Pick<Props, "client" | "scope" | "locale"> & {
  incident: string; session: string;
}) {
  const { t } = locale;
  const api = captureUpload(client, scope, incident, session);
  return <Upload api={api} locale={locale} accept="image/jpeg,image/png,image/tiff" max={500}
    label={t("captureUpload")} fileLabel={t("captureFile")} inputs={[pick(t, "media_kind", t("captureKind"), media),
          pick(t, "spectral_band", t("captureBand"), bands),
          { key: "frame_index", label: t("captureFrame"), schema: frame, limit: 10 }]} prepare={(origin, file, values) => {
          const media_kind = z.enum(media).parse(values.media_kind);
          const index = frame.parse(values.frame_index);
          if (Boolean(index) !== (media_kind === "VIDEO_FRAME")) throw new Invalid({ frame_index: t("invalidField") });
          return api.prepare(origin, file, { media_kind, spectral_band: z.enum(bands).parse(values.spectral_band),
            multipart: values.multipart === "yes", ...(index && { frame_index: Number(index) }) });
    }} />;
}

interface UploadProps {
  api: Pick<Api, "useStatus">; locale: Locale; accept: string; max: number; label: string; fileLabel: string; inputs: Input[];
  prepare: (origin: string, file: File, values: Record<string, string>) => Draft;
  accepted?: Accepted;
}
export function Upload({ api, locale, accept, max, label, fileLabel, inputs, prepare, accepted }: UploadProps) {
  const { t } = locale;
  const [submitting, hold] = useState(false);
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
      show(fill(t("uploadParts"), { sent: sent.toLocaleString(locale.locale), total: count.toLocaleString(locale.locale) }));
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) fail(describe(locale, cause).message);
    }).finally(() => { running.current = null; lock(false); });
  }
  return <section aria-label={label} className="grid min-inline-0 gap-2">
    <p>{t("uploadKeep")}</p>
    {!draft && <>
      <FileField label={fileLabel} accept={accept} disabled={busy} choose={candidate => {
        fail(undefined);
        if (candidate && (!accept.split(",").includes(candidate.type) || !candidate.size || candidate.size > max * 1024 * 1024)) {
          fail(t("invalidField")); choose(undefined); return;
        }
        choose(candidate);
      }} />
      {file && <Command icon={UploadCloud} locale={locale} after={() => Promise.resolve()} describe={cause => describe(locale, cause)}
        label={label} inputs={[...inputs,
          pick(t, "multipart", t("uploadMultipart"), ["yes", "no"], "no")]}
        run={async values => {
          const next = prepare(origin, file, values);
          save(next);
          send(next);
          return Promise.resolve(t("loading"));
        }} />}
    </>}
    {error && <p role="alert">{error}</p>}
    {busy && <p role="status">{progress ?? t("loading")}</p>}
    {draft && !busy && <>
      {id ? <Status accepted={accepted} lock={hold} api={api} id={id} locale={locale} retry={() => { send(draft); }} /> :
        <Action icon={RefreshCw} label={t("retry")} onPress={() => { send(draft); }} />}
      <Action icon={FolderOpen} disabled={submitting} label={t("chooseNewUpload")} variant="secondary" onPress={() => {
        save(undefined); issued(undefined); choose(undefined); fail(undefined); show(undefined);
      }} />
    </>}
  </section>;
}
