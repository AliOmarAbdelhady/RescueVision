import { coordinates } from "@rescuevision/i18n";
import { Camera, ImageOff, ListFilter, MapPin, Images as ImagesIcon } from "lucide-react";
import { Similar } from "./similar";
import { JobList, Submit } from "./analysis";
import { RasterRegistration } from "./register";
import { CaptureUpload } from "./capture-upload";
import { useState } from "react";
import { z } from "zod";
import { captures, type Captures } from "@rescuevision/api/src/imagery";
import { Bone, Action, Command, Invalid, RecoveryBoundary } from "@rescuevision/ui";
import { ascii, Results, useCommand, value } from "../common";
import { pick, point, pointFields, type Locale, type Props } from "./manage";
import { SlipGhost } from "../ghosts";
import { CapturesWait, DetailWait, CaptureSummaryWait, counts } from "./shelf-ghosts";

const sources = ["DRONE", "SATELLITE", "SIMULATION", "FIELD_PHONE"] as const;
const phases = ["PRE_EVENT", "POST_EVENT"] as const;
const time = z.union([z.literal(""), z.iso.datetime({ offset: true })]);
const altitude = z.preprocess(ascii, z.string().regex(/^-?\d{1,6}(\.\d{1,3})?$/)
  .refine(v => Number(v) >= -1000 && Number(v) <= 100000));
const agl = z.preprocess(ascii, z.string().regex(/^(\d{1,5}(\.\d{1,3})?)?$/)
  .refine(v => v === "" || (Number(v) >= 0 && Number(v) <= 99999)));
const gpsAccuracy = z.preprocess(ascii, z.string().regex(/^\d{1,5}(\.\d{1,3})?$/)
  .refine(v => Number(v) >= 0 && Number(v) <= 10000));
interface Panel { analyst?: boolean; uploader?: boolean; api: Captures; locale: Locale }

function Create({ api, locale }: Panel) {
  const { t } = locale;
  const command = useCommand({ api, locale });
  return <Command icon={Camera} {...command} label={t("captureAdd")} inputs={[
    pick(t, "source_type", t("captureSource"), sources), pick(t, "phase", t("capturePhase"), phases),
    { key: "provider", label: t("captureProvider"), schema: z.string().trim().max(120), limit: 120 },
    { key: "mission_id", label: t("captureMission"), schema: z.union([z.literal(""), z.uuid()]), limit: 36 },
    { key: "captured_from", label: t("captureFrom"), schema: time, limit: 40 },
    { key: "captured_to", label: t("captureTo"), schema: time, limit: 40 },
  ]} run={async values => {
    const start = time.parse(values.captured_from);
    const end = time.parse(values.captured_to);
    if (start && end && Date.parse(start) > Date.parse(end)) throw new Invalid({ captured_to: t("invalidField") });
    const saved = await api.create({ source_type: z.enum(sources).parse(values.source_type), phase: z.enum(phases).parse(values.phase),
      ...(values.provider?.trim() && { provider: value(values, "provider") }), ...(values.mission_id && { mission_id: values.mission_id }),
      ...(start && { captured_from: start }), ...(end && { captured_to: end }) });
    return t("done") + " · " + saved.id;
  }} />;
}

function ImageDetail({ analyst, uploader, api, locale, session, id }: Panel & { session: string; id: string }) {
  const { t } = locale;
  const query = api.useImage(session, id);
  const command = useCommand({ api, locale });
  const row = query.isSuccess && query.isFetchedAfterMount && query.data;
  return <Results held={query.isSuccess && !query.isFetchedAfterMount} query={query} locale={locale} pending={<DetailWait lines={["lg", "md", "lg"]} tools={["md", "md"]} />}>
    {row && <>
      <p>{t(row.media_kind)} · {t(row.spectral_band)} · <bdi>{row.width_px.toLocaleString(locale.locale)} × {row.height_px.toLocaleString(locale.locale)}</bdi></p>
      {row.captured_at && <time className="text-sm text-fg-muted tabular-nums" dateTime={row.captured_at}>{new Date(row.captured_at).toLocaleString(locale.locale)}</time>}
      {row.camera_position ? <bdi>{coordinates(locale, row.camera_position)}</bdi> : <p>{t("captureMissing")}</p>}
      {analyst && !row.excluded && <Similar key={row.id} api={api} locale={locale} image={row.id} />}
      {row.excluded && <p>{t("captureExcludedOne")} · <bdi>{t(row.excluded_reason === "BY_UPLOADER" ? "imageByUploader" : row.excluded_reason === "BLURRY" ? "imageBlurry" : "UNKNOWN")}</bdi></p>}
      {uploader && !row.excluded && !row.camera_position && !query.isFetching && <Command icon={MapPin} {...command} label={t("imageSetLocation")} inputs={[
        ...pointFields(t),
        { key: "altitude", label: t("imageAltitude"), limit: 12, schema: altitude },
        { key: "gps_accuracy_m", label: t("imageGpsAccuracy"), limit: 10, schema: gpsAccuracy },
        { key: "altitude_agl_m", label: t("imageAltitudeAgl"), limit: 10, schema: agl },
      ]} run={async values => {
        const [lon, lat] = point(t, values);
        const aglValue = agl.parse(values.altitude_agl_m);
        await api.setLocation(session, row.id, {
          camera_position: { lat, lon, altitude: Number(altitude.parse(values.altitude)) },
          gps_accuracy_m: Number(gpsAccuracy.parse(values.gps_accuracy_m)),
          ...(aglValue !== "" ? { altitude_agl_m: Number(aglValue) } : {}),
        });
        return t("done");
      }} />}
      {uploader && !row.excluded && !query.isFetching && <Command icon={ImageOff} destructive {...command} label={t("imageExclude")} inputs={[]} run={async () => {
        await api.exclude(session, row.id);
        return t("imageExcluded");
      }} />}
    </>}
  </Results>;
}

function Images({ analyst, uploader, api, locale, session }: Panel & { session: string }) {
  const { t } = locale;
  const [missing, filter] = useState(false);
  const [id, select] = useState<string>();
  const query = api.useImages(session, missing);
  const rows = query.isSuccess && query.isFetchedAfterMount ? query.data.pages.flatMap(page => page.items) : undefined;
  return <>
    <Action icon={ListFilter} variant="secondary" label={t(missing ? "captureAll" : "captureMissing")}
      onPress={() => { select(undefined); filter(!missing); }} />
    <Results held={query.isSuccess && !query.isFetchedAfterMount} query={query} locale={locale} empty={rows?.length === 0} pending={<SlipGhost icon={Camera}><p><Bone size="md" /></p></SlipGhost>}>
      {rows?.map(row => <div className="grid min-inline-0 gap-2 border-bs border-border pbs-3" key={row.id}>
        <Action icon={Camera} expanded={id === row.id} label={t(row.media_kind) + " · " + t(row.spectral_band)} variant="secondary" onPress={() => { select(id === row.id ? undefined : row.id); }} />
        <bdi className="font-mono text-xs text-fg-muted">{row.id}</bdi>
        {row.excluded && <p>{t("captureExcludedOne")}</p>}
        {row.id === id && <ImageDetail analyst={analyst} uploader={uploader} api={api} locale={locale} id={id} session={session} />}
      </div>)}
    </Results>
  </>;
}

function Summary({ analyst, api, locale, id, upload, registration }: Panel & { id: string; registration?: Pick<Props, "client" | "scope"> & { incident: string }; upload?: Pick<Props, "client" | "scope"> & { incident: string } }) {
  const { t } = locale;
  const query = api.useSummary(id);
  const row = query.isSuccess && query.isFetchedAfterMount && query.data;
  return <Results held={query.isSuccess && !query.isFetchedAfterMount} query={query} locale={locale} pending={<CaptureSummaryWait />}>
    {row && <>
      <div className={counts}>
        <p className="font-semibold">{t("captureValid")} · {row.valid.toLocaleString(locale.locale)}</p>
        <p>{t("captureMissing")} · {row.missing_gps.toLocaleString(locale.locale)}</p>
        <p>{t("captureExcluded")} · {row.excluded.toLocaleString(locale.locale)}</p>
        <p>{t("captureDuplicates")} · {row.own_duplicates.toLocaleString(locale.locale)}</p>
        <p>{t("captureRasters")} · {row.raster_count.toLocaleString(locale.locale)}</p>
      </div>
      {row.provider && <bdi>{row.provider}</bdi>}
      {row.mission_id && <bdi>{row.mission_id}</bdi>}
      {registration && <RecoveryBoundary locale={locale}>
        <Submit crop={analyst && row.phase === "POST_EVENT" && row.raster_count > 0 ? api : undefined} {...registration} session={id} locale={locale} />
      </RecoveryBoundary>}
      {registration && <RecoveryBoundary locale={locale}>
        <RasterRegistration {...registration} session={id} locale={locale} />
      </RecoveryBoundary>}
      {upload && (row.status === "UPLOADING" || row.status === "READY") && <RecoveryBoundary locale={locale}>
        <CaptureUpload {...upload} session={id} locale={locale} />
      </RecoveryBoundary>}
      <RecoveryBoundary locale={locale}><Images analyst={analyst} uploader={Boolean(upload)} api={api} locale={locale} session={id} /></RecoveryBoundary>
    </>}
  </Results>;
}

export default function Inventory({ client, scope, incident, user, locale, writable }: Props & { incident: string; writable: boolean }) {
  const { t } = locale;
  const [id, select] = useState<string>();
  const api = captures(client, scope, incident);
  const query = api.useSessions();
  const rows = query.isSuccess && query.isFetchedAfterMount ? query.data.pages.flatMap(page => page.items) : undefined;
  const uploader = writable && user.permissions.includes("imagery.upload");
  return <section className="grid min-inline-0 gap-3" aria-label={t("captureSessions")}>
    <RecoveryBoundary locale={locale}>
      <JobList client={client} scope={scope} incident={incident} locale={locale} writable={writable && user.permissions.includes("analysis.run")} />
    </RecoveryBoundary>
    {rows && uploader && <Create api={api} locale={locale} />}
    <Results held={query.isSuccess && !query.isFetchedAfterMount} query={query} locale={locale} empty={rows?.length === 0} pending={<CapturesWait locale={locale} uploader={uploader} />}>
      {rows?.map(row => <article key={row.id} className="grid min-inline-0 gap-2 rounded-lg bg-surface-raised p-3">
        <Action icon={Camera} expanded={id === row.id} label={t(row.source_type) + " · " + t(row.phase) + " · " + new Date(row.created_at).toLocaleString(locale.locale)} variant="secondary" onPress={() => { select(id === row.id ? undefined : row.id); }} />
        <p className="flex items-center gap-2 font-medium">
          <ImagesIcon aria-hidden className="block-4 inline-4 shrink-0 text-fg-muted" />
          {t(row.status)}
        </p>
        <bdi className="font-mono text-xs text-fg-muted">{row.id}</bdi>
        {id === row.id && <Summary analyst={user.role_code === "ANALYST" && user.permissions.includes("incident.view")} api={api} locale={locale} id={id}
          registration={writable && user.permissions.includes("analysis.run") ? { client, scope, incident } : undefined}
          upload={uploader ? { client, scope, incident } : undefined} />}
      </article>)}
    </Results>
  </section>;
}
