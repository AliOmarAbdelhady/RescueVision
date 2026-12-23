import { coordinates, localizedNumber } from "@rescuevision/i18n";
import { MapPinned, Waypoints, X, ScanSearch } from "lucide-react";
import { cases, type Cases } from "@rescuevision/api";
import { Conversion, snapshot } from "./conversion";
import { Original } from "./original";
import { lazy, Suspense, useEffect, useState } from "react";
import { z } from "zod";
import { evidence, type Evidence } from "@rescuevision/api/src/imagery";
import { Skeleton, Action, Command, RecoveryBoundary } from "@rescuevision/ui";
import { fill, Results, useCommand } from "../common";
import { Area } from "./area";
import { pick, type Locale, type Props } from "./manage";
import { DetailWait, DetectionsWait } from "./shelf-ghosts";
import { MapGhost } from "../ghosts";

const DetectionMap = lazy(() => import("./detection-map"));

interface Panel { compare?: Cases; writable?: boolean; api: Evidence; locale: Locale }
const reviews = { PENDING: "detectionPending", CONFIRMED: "CONFIRMED", REJECTED: "detectionRejected" } as const;
const decisions = ["CONFIRMED", "REJECTED"] as const;
const percent = (n: number, locale: Locale) => n.toLocaleString(locale.locale, { style: "percent", maximumFractionDigits: 2 });

function Detection({ api, locale, id, writable }: Panel & { id: number }) {
  const { t } = locale;
  const query = api.useDetection(id);
  const command = useCommand({ api, locale });
  const [mapped, show] = useState(false);
  const row = query.isSuccess && query.isFetchedAfterMount && query.data;
  return <Results held={query.isSuccess && !query.isFetchedAfterMount} query={query} locale={locale} pending={<DetailWait lines={["lg", "md", "xl", "lg", "md"]} tools={["md", "md"]} />}>
    {row && <>
      <p className="flex items-center gap-2 font-semibold">
        <ScanSearch aria-hidden className="block-5 inline-5 shrink-0 text-fg-muted" />
        {t("AI_DETECTED")} · {t(reviews[row.review_status])}
      </p>
      <bdi className="font-mono text-sm text-fg-muted">{row.model_name} · {row.model_version}</bdi>
      <div className="grid gap-1 rounded-lg bg-field p-3">
        <p className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
          {t("detectionScore")} <strong className="text-xl tabular-nums">{percent(row.confidence, locale)}</strong>
        </p>
        <progress aria-hidden className="block-1.5 inline-full accent-brand-steel" value={row.confidence} max={1} />
      </div>
      <p>{t(row.posture)} · {t(row.visibility)}</p>
      {row.occlusion_ratio !== null && <p>{t("detectionOcclusion")} · {percent(row.occlusion_ratio, locale)}</p>}
      <bdi>{coordinates(locale, row.location)}</bdi>
      <p>{fill(t("caseAccuracy"), { distance: localizedNumber(locale, row.location_error_m) })}</p>
      {query.fetchStatus === "idle" && <>
        <Action icon={MapPinned} expanded={mapped} label={t(mapped ? "hideDetection" : "showDetection")} variant="secondary" onPress={() => { show(!mapped); }} />
        {mapped && <RecoveryBoundary locale={locale}>
          <Suspense fallback={<Skeleton label={t("loading")}><MapGhost /></Skeleton>}>
            <DetectionMap id={String(id)} location={row.location} radius={row.location_error_m} locale={locale} />
          </Suspense>
        </RecoveryBoundary>}
      </>}
      <time className="text-sm text-fg-muted tabular-nums" dateTime={row.detected_at}>{new Date(row.detected_at).toLocaleString(locale.locale)}</time>
      <bdi>{row.image_id}</bdi>
      <p>{t("detectionBox")} · <bdi>{[row.bbox_x, row.bbox_y, row.bbox_w, row.bbox_h].map(n => localizedNumber(locale, n)).join(", ")}</bdi></p>
      {row.review_note && <bdi>{row.review_note}</bdi>}
      <Original key={JSON.stringify([row.image_id, row.bbox_x, row.bbox_y, row.bbox_w, row.bbox_h])} api={api} locale={locale} row={row} />
      {writable && !query.isFetching && <Command icon={ScanSearch} key={row.review_status + (row.reviewed_at ?? "")} {...command} label={t("detectionReview")} inputs={[
        pick(t, "decision", t("detectionDecision"), decisions),
        { key: "note", label: t("detectionNote"), limit: 500, schema: z.string().trim().max(500) },
      ]} run={async values => {
        const decision = z.enum(decisions).parse(values.decision);
        const note = (values.note ?? "").trim();
        await api.review(row.id, { decision, note: note || null });
        return t("done");
      }} />}
    </>}
  </Results>;
}

function Track({ compare, writable, api, locale, id }: Panel & { id: string }) {
  const { t } = locale;
  const query = api.useTrack(id);
  const row = query.isSuccess && query.isFetchedAfterMount ? query.data : undefined;
  const [sample, inspect] = useState<number>();
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => { tick(Date.now()); }, 1000);
    return () => { clearInterval(timer); };
  }, []);
  const age = (row?.age_seconds ?? 0) + Math.max(0, Math.floor((now - query.dataUpdatedAt) / 1000));
  const stale = (row?.is_outdated ?? true) || age >= 300;
  return <Results held={query.isSuccess && !query.isFetchedAfterMount} query={query} locale={locale} pending={<DetailWait lines={["lg", "md", "md", "lg", "md"]} tools={["sm", "sm"]} />}>
    {row && <>
      <p className="font-semibold">{t("AI_DETECTED")} · {t(stale ? "caseOld" : row.movement_state)}</p>
      <p className="font-medium tabular-nums">{t("trackAge")} · {age.toLocaleString(locale.locale)}</p>
      <time className="text-sm text-fg-muted tabular-nums" dateTime={row.last_seen_at}>{new Date(row.last_seen_at).toLocaleString(locale.locale)}</time>
      <bdi>{coordinates(locale, row.last_position)}</bdi>
      {row.last_position_error_m !== null && <p>{fill(t("caseAccuracy"), { distance: localizedNumber(locale, row.last_position_error_m) })}</p>}
      {row.max_confidence !== null && <p>{t("detectionScore")} · {percent(row.max_confidence, locale)}</p>}
      <p>{t("trackRequests")} · {row.nearby_request_ids.length.toLocaleString(locale.locale)}</p>
      {row.nearby_request_ids.map(request => <bdi key={request}>{request}</bdi>)}
      <h4>{t("trackPath")}</h4>
      {!row.detection_ids.length && <p>{t("trackNoEvidence")}</p>}
      <ol className="grid gap-2">{row.detection_ids.map((detection, i) => <li key={detection} className="flex flex-wrap items-center gap-3 border-s-2 border-field-edge ps-3 text-sm tabular-nums">
        <Action label={String(detection)} pressed={sample === detection} variant={sample === detection ? "primary" : "secondary"} onPress={() => { inspect(detection); }} />
        {row.path[i] && <bdi>{coordinates(locale, row.path[i])}</bdi>}
      </li>)}</ol>
      {compare && !stale && row.detection_ids.length > 0 &&
        <Conversion key={snapshot(row)} api={api} compare={compare} locale={locale} row={row} refresh={query.refetch} />}
      {sample && row.detection_ids.includes(sample) && <Detection key={sample} writable={writable} api={api} locale={locale} id={sample} />}
    </>}
  </Results>;
}

function Detections({ api, locale, area, writable }: Panel & { area?: string }) {
  const query = api.useDetections(area);
  const [id, select] = useState<number>();
  const rows = query.isSuccess && query.isFetchedAfterMount ? query.data.pages.flatMap(page => page.items) : undefined;
  return <Results held={query.isSuccess && !query.isFetchedAfterMount} query={query} locale={locale} empty={rows?.length === 0} pending={<DetectionsWait />}>
    {rows?.map(row => <article key={row.id} className="grid min-inline-0 gap-2 border-bs border-border py-3">
      <Action icon={ScanSearch} expanded={id === row.id} label={String(row.id)} variant="secondary" onPress={() => { select(id === row.id ? undefined : row.id); }} />
      {id === row.id ? <Detection writable={writable} api={api} locale={locale} id={row.id} /> :
        <p className="text-sm font-medium tabular-nums">{locale.t("AI_DETECTED")} · {locale.t(reviews[row.review_status])} · {percent(row.confidence, locale)}</p>}
    </article>)}
  </Results>;
}

function Tracks({ compare, writable, api, locale, area }: Panel & { area?: string }) {
  const query = api.useTracks(area);
  const [id, select] = useState<string>();
  const rows = query.isSuccess && query.isFetchedAfterMount ? query.data.pages.flatMap(page => page.items) : undefined;
  return <Results held={query.isSuccess && !query.isFetchedAfterMount} query={query} locale={locale} empty={rows?.length === 0} pending={<DetectionsWait tracks />}>
    {rows?.map(row => <article key={row.id} className="grid min-inline-0 gap-2 border-bs border-border py-3">
      <Action icon={Waypoints} expanded={id === row.id} label={row.id} variant="secondary" onPress={() => { select(id === row.id ? undefined : row.id); }} />
      <time className="text-sm text-fg-muted tabular-nums" dateTime={row.last_seen_at}>{new Date(row.last_seen_at).toLocaleString(locale.locale)}</time>
      {id === row.id && <Track compare={compare} writable={writable} api={api} locale={locale} id={row.id} />}
    </article>)}
  </Results>;
}

export default function EvidencePanel({ review, writable, client, scope, incident, locale }: Omit<Props, "user"> & { incident: string; writable?: boolean; review?: string }) {
  const { t } = locale;
  const api = evidence(client, scope, incident);
  const [area, apply] = useState<string>();
  const [tracks, toggle] = useState(false);
  if (review) return <RecoveryBoundary locale={locale}>
      <Track key={review} id={review} writable={writable} api={api} locale={locale} compare={writable ? cases(client, scope, incident) : undefined} />
    </RecoveryBoundary>;
  return <section className="grid min-inline-0 gap-2 wrap-anywhere" aria-label={t("evidencePanel")}>
    <Area locale={locale} label={t("positionArea")} apply={apply} />
    {area && <><bdi>{area}</bdi><Action icon={X} label={t("removeBounds")} onPress={() => { apply(undefined); }} /></>}
    <div data-segments="" className="flex flex-wrap gap-1">
      <Action icon={ScanSearch} label={t("detections")} pressed={!tracks} variant={tracks ? "secondary" : "primary"} onPress={() => { toggle(false); }} />
      <Action icon={Waypoints} label={t("tracks")} pressed={tracks} variant={tracks ? "primary" : "secondary"} onPress={() => { toggle(true); }} />
    </div>
    <RecoveryBoundary key={area} locale={locale}>
      {tracks ? <Tracks compare={writable ? cases(client, scope, incident) : undefined} writable={writable} api={api} locale={locale} area={area} /> : <Detections writable={writable} api={api} locale={locale} area={area} />}
    </RecoveryBoundary>
  </section>;
}
