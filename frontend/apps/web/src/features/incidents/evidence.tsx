import { cases, type Cases } from "@rescuevision/api";
import { Conversion, snapshot } from "./conversion";
import { Original } from "./original";
import { lazy, Suspense, useEffect, useState } from "react";
import { evidence, type Evidence } from "@rescuevision/api/src/imagery";
import { Action, RecoveryBoundary } from "@rescuevision/ui";
import { fill, Results } from "../common";
import { Area } from "./area";
import type { Locale, Props } from "./manage";

const DetectionMap = lazy(() => import("./detection-map"));

interface Panel { compare?: Cases; api: Evidence; locale: Locale }
const reviews = { PENDING: "detectionPending", CONFIRMED: "CONFIRMED", REJECTED: "detectionRejected" } as const;
const percent = (n: number, locale: Locale) => n.toLocaleString(locale.locale, { style: "percent", maximumFractionDigits: 2 });

function Detection({ api, locale, id }: Panel & { id: number }) {
  const { t } = locale;
  const query = api.useDetection(id);
  const [mapped, show] = useState(false);
  const row = query.isSuccess && query.isFetchedAfterMount && query.data;
  return <Results query={query} locale={locale}>
    {row && <>
      <p>{t("AI_DETECTED")} · {t(reviews[row.review_status])}</p>
      <bdi>{row.model_name} · {row.model_version}</bdi>
      <p>{t("detectionScore")} · {percent(row.confidence, locale)}</p>
      <p>{t(row.posture)} · {t(row.visibility)}</p>
      {row.occlusion_ratio !== null && <p>{t("detectionOcclusion")} · {percent(row.occlusion_ratio, locale)}</p>}
      <bdi>{row.location.lat} · {row.location.lon}</bdi>
      <p>{fill(t("caseAccuracy"), { distance: String(row.location_error_m) })}</p>
      {query.fetchStatus === "idle" && <>
        <Action label={t(mapped ? "hideDetection" : "showDetection")} variant="secondary" onPress={() => { show(!mapped); }} />
        {mapped && <RecoveryBoundary locale={locale}>
          <Suspense fallback={<p role="status">{t("loading")}</p>}>
            <DetectionMap id={String(id)} location={row.location} radius={row.location_error_m} locale={locale} />
          </Suspense>
        </RecoveryBoundary>}
      </>}
      <time dateTime={row.detected_at}>{new Date(row.detected_at).toLocaleString(locale.locale)}</time>
      <bdi>{row.image_id}</bdi>
      <p>{t("detectionBox")} · <bdi>{[row.bbox_x, row.bbox_y, row.bbox_w, row.bbox_h].join(", ")}</bdi></p>
      {row.review_note && <bdi>{row.review_note}</bdi>}
      <Original key={JSON.stringify([row.image_id, row.bbox_x, row.bbox_y, row.bbox_w, row.bbox_h])} api={api} locale={locale} row={row} />
      <p role="note">{t("errors.detection_review_owner_required")}</p>
    </>}
  </Results>;
}

function Track({ compare, api, locale, id }: Panel & { id: string }) {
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
  return <Results query={query} locale={locale}>
    {row && <>
      <p>{t("AI_DETECTED")} · {t(stale ? "caseOld" : row.movement_state)}</p>
      <p>{t("trackAge")} · {age.toLocaleString(locale.locale)}</p>
      <time dateTime={row.last_seen_at}>{new Date(row.last_seen_at).toLocaleString(locale.locale)}</time>
      <bdi>{row.last_position.lat} · {row.last_position.lon}</bdi>
      {row.last_position_error_m !== null && <p>{fill(t("caseAccuracy"), { distance: String(row.last_position_error_m) })}</p>}
      {row.max_confidence !== null && <p>{t("detectionScore")} · {percent(row.max_confidence, locale)}</p>}
      <p>{t("trackRequests")} · {row.nearby_request_ids.length}</p>
      {row.nearby_request_ids.map(request => <bdi key={request}>{request}</bdi>)}
      <p>{t("trackPath")}</p>
      {!row.detection_ids.length && <p>{t("trackNoEvidence")}</p>}
      <ol>{row.detection_ids.map((detection, i) => <li key={detection}>
        <Action label={String(detection)} variant="secondary" onPress={() => { inspect(detection); }} />
        <bdi>{row.path[i]?.lat} · {row.path[i]?.lon}</bdi>
      </li>)}</ol>
      {compare && !stale && row.detection_ids.length > 0 &&
        <Conversion key={snapshot(row)} api={api} compare={compare} locale={locale} row={row} refresh={query.refetch} />}
      {sample && row.detection_ids.includes(sample) && <Detection key={sample} api={api} locale={locale} id={sample} />}
    </>}
  </Results>;
}

function Detections({ api, locale, area }: Panel & { area?: string }) {
  const query = api.useDetections(area);
  const [id, select] = useState<number>();
  const rows = query.isSuccess && query.isFetchedAfterMount ? query.data.pages.flatMap(page => page.items) : undefined;
  return <Results query={query} locale={locale} empty={rows?.length === 0}>
    {rows?.map(row => <article key={row.id} className="grid min-inline-0 gap-2 border-bs border-border py-3">
      <Action label={String(row.id)} variant="secondary" onPress={() => { select(id === row.id ? undefined : row.id); }} />
      {id === row.id ? <Detection api={api} locale={locale} id={row.id} /> :
        <p>{locale.t("AI_DETECTED")} · {locale.t(reviews[row.review_status])} · {percent(row.confidence, locale)}</p>}
    </article>)}
  </Results>;
}

function Tracks({ compare, api, locale, area }: Panel & { area?: string }) {
  const query = api.useTracks(area);
  const [id, select] = useState<string>();
  const rows = query.isSuccess && query.isFetchedAfterMount ? query.data.pages.flatMap(page => page.items) : undefined;
  return <Results query={query} locale={locale} empty={rows?.length === 0}>
    {rows?.map(row => <article key={row.id} className="grid min-inline-0 gap-2 border-bs border-border py-3">
      <Action label={row.id} variant="secondary" onPress={() => { select(id === row.id ? undefined : row.id); }} />
      <time dateTime={row.last_seen_at}>{new Date(row.last_seen_at).toLocaleString(locale.locale)}</time>
      {id === row.id && <Track compare={compare} api={api} locale={locale} id={row.id} />}
    </article>)}
  </Results>;
}

export default function EvidencePanel({ review, writable, client, scope, incident, locale }: Omit<Props, "user"> & { incident: string; writable?: boolean; review?: string }) {
  const { t } = locale;
  const api = evidence(client, scope, incident);
  const [area, apply] = useState<string>();
  const [tracks, toggle] = useState(false);
  if (review) return <RecoveryBoundary locale={locale}>
      <Track key={review} id={review} api={api} locale={locale} compare={writable ? cases(client, scope, incident) : undefined} />
    </RecoveryBoundary>;
  return <section className="grid min-inline-0 gap-2 wrap-anywhere" aria-label={t("evidencePanel")}>
    <Area locale={locale} label={t("positionArea")} apply={apply} />
    {area && <><bdi>{area}</bdi><Action label={t("removeBounds")} onPress={() => { apply(undefined); }} /></>}
    <Action label={t(tracks ? "detections" : "tracks")} onPress={() => { toggle(!tracks); }} />
    <RecoveryBoundary key={area} locale={locale}>
      {tracks ? <Tracks compare={writable ? cases(client, scope, incident) : undefined} api={api} locale={locale} area={area} /> : <Detections api={api} locale={locale} area={area} />}
    </RecoveryBoundary>
  </section>;
}
