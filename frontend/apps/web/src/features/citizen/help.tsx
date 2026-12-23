import { ArrowLeft, Bandage, Flame, HeartPulse, LifeBuoy, LocateFixed, MessageCircle, Paperclip, RefreshCw, SendHorizontal, Trash2, TriangleAlert, Upload, UserRoundSearch } from "lucide-react";
import { useForm } from "@tanstack/react-form";
import { useEffect, useRef, useState } from "react";
import { helpKinds as kinds, helpNames as names, helpSchema, helpLimits } from "@rescuevision/ui";
import { ApiError, storageOrigin, type CitizenSession, type Intent, type components } from "@rescuevision/api";
import type { language } from "@rescuevision/i18n";
import { Action, Field, FileField, RecoveryBoundary, type Failure } from "@rescuevision/ui";
import { describe, fill, Results } from "../common";
import { DetailWait } from "../incidents/shelf-ghosts";

type Locale = ReturnType<typeof language>;
type Requests = ReturnType<CitizenSession["requests"]>;
type Photos = ReturnType<Requests["photos"]>;
type Draft = ReturnType<Photos["draft"]>;
type Body = components["schemas"]["Help"];
interface Props { api: Requests; locale: Locale; close: () => void; submission: Intent }

const requestIcons = { TRAPPED: LifeBuoy, INJURED: Bandage, MEDICAL: HeartPulse, FIRE: Flame, HAZARD: TriangleAlert, MISSING_PERSON: UserRoundSearch, OTHER: MessageCircle };
const paths = { latitude: "location.lat", longitude: "location.lon", sosAccuracy: "location_accuracy_m",
  helpCount: "people_count", helpNotes: "description" } as const;
const states = { PENDING: "uploadPending", UPLOADED: "uploadReceived", VERIFYING: "uploadChecking",
  ACCEPTED: "uploadAccepted", REJECTED: "uploadRejected", EXPIRED: "uploadExpired" } as const;

function Verify({ photos, draft, id, locale, attach }: {
  photos: Photos; draft: Draft; id: string; locale: Locale; attach: (id: string) => void;
}) {
  const query = photos.useStatus(id);
  const row = query.isSuccess && !query.isFetching ? query.data : undefined;
  const accepted = row && draft.accepted(row);
  return <Results locale={locale} query={query} pending={<DetailWait lines={["md"]} />}>
    {row && <p role="status">{locale.t(states[row.status])}</p>}
    {accepted && <Action icon={Paperclip} variant="secondary" label={locale.t("helpPhotoAttach")} onPress={() => { attach(accepted); }} />}
  </Results>;
}

function Photo({ api, locale, attach }: Pick<Props, "api" | "locale"> & { attach: (id: string) => void }) {
  const { t } = locale;
  const [photos] = useState(() => {
    const origin = storageOrigin(import.meta.env.VITE_STORAGE_ORIGIN as unknown);
    return origin && api.photos(origin);
  });
  const [draft, save] = useState<Draft>();
  const [id, update] = useState<string>();
  const [failure, fail] = useState<string>();
  const [busy, wait] = useState(false);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => { active.current?.abort(); }, []);
  if (!photos) return <p className="text-sm text-fg-muted">{t("uploadOrigin")}</p>;
  function transfer(next: Draft) {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    wait(true);
    fail(undefined);
    next.transfer(controller.signal).then(update).catch((error: unknown) => {
      fail(describe(locale, error).message);
    }).finally(() => { active.current = null; wait(false); });
  }
  return <>
    <p className="text-sm text-fg-muted">{t("sosPhotoHelp")}</p>
    <FileField label={t("sosPhotoPick")} disabled={busy} accept="image/jpeg,image/png,image/webp" choose={file => {
      save(undefined);
      update(undefined);
      fail(undefined);
      if (!file) return;
      try {
        const next = photos.draft(file, crypto.randomUUID(), crypto.randomUUID());
        save(next);
        transfer(next);
      } catch { fail(t("invalidField")); }
    }} />
    {busy && <p role="status">{t("loading")}</p>}
    {failure && <p role="alert">{failure}</p>}
    {draft && failure && <Action icon={Upload} variant="secondary" label={t("helpPhotoResume")} onPress={() => { transfer(draft); }} />}
    {draft && id && <Verify photos={photos} draft={draft} id={id} locale={locale} attach={attach} />}
  </>;
}

export function Help({ api, locale, close, submission }: Props) {
  const { t } = locale;
  const [kind, select] = useState<Body["request_type"]>();
  const [media, attach] = useState<string>();
  const [receipt, confirm] = useState<string>();
  const [unconfirmed, retain] = useState<Body>();
  const [failure, fail] = useState<Failure>();
  const [expired, block] = useState(false);
  const [finding, locate] = useState(false);
  const [manual, fallback] = useState(false);
  const [stamp, record] = useState<number>();
  const [busy, wait] = useState(false);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => { active.current?.abort(); }, []);
  async function send(body: Body) {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    wait(true);
    fail(undefined);
    try {
      const result = await submission.send(body, key => api.submitOnline(body, key, controller.signal));
      confirm(result.request_id);
      retain(undefined);
    } catch (error) {
      if (error instanceof ApiError && (error.code === "idempotency_key_reused" || error.code === "idempotency_key_expired")) {
        block(true);
        retain(body);
      } else if (!(error instanceof ApiError) || !error.status || error.status >= 500 || error.code === "idempotency_request_in_progress") {
        retain(body);
      }
      fail(describe(locale, error, ["request_type", ...names.map(name => paths[name]), "media_ids"]));
    } finally { active.current = null; wait(false); }
  }
  const form = useForm({
    defaultValues: { latitude: "", longitude: "", sosAccuracy: "", helpCount: "", helpNotes: "" },
    onSubmit: async ({ value }) => {
      if (!kind || finding || unconfirmed || receipt) return;
      await send({
        request_type: kind,
        location: { lat: helpSchema.shape.latitude.parse(value.latitude), lon: helpSchema.shape.longitude.parse(value.longitude) },
        location_accuracy_m: helpSchema.shape.sosAccuracy.parse(value.sosAccuracy),
        people_count: helpSchema.shape.helpCount.parse(value.helpCount) || null,
        description: value.helpNotes.trim() || null,
        ...(media && { media_ids: [media] }),
      });
    },
  });
  function measure() {
    fallback(false);
    if (!("geolocation" in navigator)) { fallback(true); return; }
    locate(true);
    navigator.geolocation.getCurrentPosition(({ coords, timestamp }) => {
      form.setFieldValue("latitude", String(coords.latitude));
      form.setFieldValue("longitude", String(coords.longitude));
      form.setFieldValue("sosAccuracy", String(coords.accuracy));
      record(timestamp);
      locate(false);
    }, () => { fallback(true); locate(false); }, { enableHighAccuracy: true, timeout: 10000 });
  }
  return <div className="grid min-inline-0 gap-4">
    <h2 className="text-2xl font-semibold tracking-tight">{t("helpStart")}</h2>
    {receipt ? <div role="status" className="grid gap-2 border-s-2 border-gold ps-3">
      <p>{t("helpReceipt")}</p><bdi className="font-mono text-sm">{receipt}</bdi>
    </div> : unconfirmed ? <>
      <p role="alert">{t("helpUnknown")}</p>
      {!expired && <Action icon={RefreshCw} label={t("retry")} disabled={busy} onPress={() => { void send(unconfirmed); }} />}
    </> : <form className="grid min-inline-0 gap-4" onSubmit={event => {
      event.preventDefault();
      form.handleSubmit().catch(() => { fail({ message: t("invalidField") }); });
    }}>
      <fieldset disabled={busy} className="grid min-inline-0 gap-4">
        <legend className="pbe-3 font-medium">{t("helpKind")}</legend>
        <div data-segments="" className="flex flex-wrap gap-1">
          {kinds.map(value => <Action icon={requestIcons[value]} key={value} pressed={kind === value} variant={kind === value ? "primary" : "secondary"}
            label={t(value)} onPress={() => { select(value); fail(undefined); }} />)}
        </div>
        {failure?.fields?.request_type && <p role="alert">{failure.fields.request_type}</p>}
        <Action icon={LocateFixed} variant="secondary" label={t(finding ? "loading" : "sosLocate")} disabled={finding} onPress={measure} />
        {manual && <p role="alert">{t("sosManual")}</p>}
        {stamp !== undefined && <p role="status">{fill(t("sosFix"), { time: new Date(stamp).toLocaleString(locale.locale) })}</p>}
        {names.map(name => <form.Field key={name} name={name} validators={{
          onSubmit: ({ value }) => helpSchema.shape[name].safeParse(value).success ? undefined : t("invalidField"),
        }}>
          {field => <Field label={t(name)} maxLength={helpLimits[name]} value={field.state.value}
            error={field.state.meta.errors.length ? t("invalidField") : failure?.fields?.[paths[name]]}
            onChange={value => {
              if (name !== "helpCount" && name !== "helpNotes") record(undefined);
              field.handleChange(value); fail(undefined);
            }} />}
        </form.Field>)}
        {media ? <>
          <p role="status">{t("helpPhotoIncluded")}</p>
          <Action icon={Trash2} destructive variant="secondary" label={t("sosPhotoRemove")} onPress={() => { attach(undefined); }} />
        </> : <RecoveryBoundary locale={locale}><Photo api={api} locale={locale} attach={attach} /></RecoveryBoundary>}
        {failure?.fields?.media_ids && <p role="alert">{failure.fields.media_ids}</p>}
        <Action icon={SendHorizontal} submit disabled={busy || finding || !kind} label={t(busy ? "loading" : "helpSend")} onPress={() => undefined} />
      </fieldset>
    </form>}
    {failure && <p role="alert">{failure.message}</p>}
    <Action icon={ArrowLeft} variant="secondary" label={t("citizenBack")} disabled={busy} onPress={close} />
  </div>;
}
