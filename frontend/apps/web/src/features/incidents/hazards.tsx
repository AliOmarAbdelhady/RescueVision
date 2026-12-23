import { ImageIcon, SlidersHorizontal, X, TriangleAlert, Zap } from "lucide-react";
import { Area } from "./area";
import { AreaMap } from "../map/area-map";
import { MapContent } from "../map/slot";
import { Location } from "./location";
import { AssetActions, AssetShape } from "./asset-actions";
import { Report, Review } from "./hazard-actions";
import { useEffect, useMemo, useState } from "react";
import { hazards, staffMedia, storageOrigin, type Gateway, type Hazards, type Scope } from "@rescuevision/api";
import { Bone, times, PreviewImage, Action, RecoveryBoundary } from "@rescuevision/ui";
import { describe, fill, Heading, Results } from "../common";
import { RecordRow } from "../record";
import type { Locale, Props } from "./manage";
import { FactsGhost, Lines, cycle } from "../ghosts";
import { sheet } from "./ghosts";
import { RecordGhost } from "../record";

interface Panel { locale: Locale; api: Hazards; writer?: Props["user"] }
interface MediaContext { client: Gateway; scope: Scope; incident: string }
interface Layer extends Panel { bbox?: string; mapped: boolean }

function PhotoPreview({ client, scope, incident, locale, origin, id }: MediaContext & { locale: Locale; origin: string; id: string }) {
  const [url, show] = useState<string>();
  const [failure, fail] = useState<{ error: unknown }>();
  useEffect(() => {
    const controller = new AbortController();
    let local: string | undefined;
    staffMedia(client, scope, incident, origin).download(id, controller.signal).then(blob => {
      if (controller.signal.aborted) return;
      local = URL.createObjectURL(blob);
      show(local);
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) fail({ error });
    });
    return () => {
      controller.abort();
      if (local) URL.revokeObjectURL(local);
    };
  }, [client, scope, incident, origin, id]);
  if (failure) return <p role="alert">{describe(locale, failure.error).message}</p>;
  return <PreviewImage label={locale.t("loading")} src={url} alt={locale.t("intakePhotoAlt")} onError={() => { fail({ error: new Error("decode") }); }} />;
}

function HazardPhotos({ client, scope, incident, locale, ids }: MediaContext & { locale: Locale; ids: string[] }) {
  const [selected, select] = useState<string>();
  const storage = storageOrigin(import.meta.env.VITE_STORAGE_ORIGIN as unknown);
  if (!storage) return <p role="status">{locale.t("intakePhotoUnavailable")}</p>;
  if (selected && ids.includes(selected)) return <>
    <Action icon={X} compact label={locale.t("intakePhotoClose")} variant="secondary" onPress={() => { select(undefined); }} />
    <PhotoPreview key={selected} client={client} scope={scope} incident={incident} locale={locale} origin={storage} id={selected} />
  </>;
  return <div className="flex flex-wrap gap-2">{ids.map((id, index) => <Action icon={ImageIcon} key={id} variant="secondary"
    label={fill(locale.t("intakePhoto"), { number: (index + 1).toLocaleString(locale.locale) })} onPress={() => { select(id); }} />)}</div>;
}

function Detail({ api, locale, id, writer, client, scope, incident }: Panel & MediaContext & { id: string }) {
  const query = api.useDetail(id);
  const { t } = locale;
  const row = query.data;
  return <Results locale={locale} query={query} pending={<FactsGhost count={4} />}>
    {row && <>
      <div data-facts="" className="grid min-inline-0 gap-x-6 gap-y-2 text-sm @md:grid-cols-2 @3xl:grid-cols-3">
      <p>{t(row.status)} · {t(row.origin)}</p>
      <p className="tabular-nums">{fill(t("hazardObserved"), { time: new Date(row.observed_at).toLocaleString(locale.locale) })}</p>
      {row.expires_at && <p>{fill(t("hazardExpiry"), { time: new Date(row.expires_at).toLocaleString(locale.locale) })}</p>}
      {row.media_ids.length > 0 && <HazardPhotos client={client} scope={scope} incident={incident} locale={locale} ids={row.media_ids} />}
      </div>
      {writer && query.isSuccess && <Review key={row.status} user={writer} api={api} locale={locale} row={row} />}
      <h4>{t("hazardAlerts")}</h4>
      {!row.alert_ids.length && <p className="text-sm text-fg-muted">{t("noRecords")}</p>}
      <ul>{row.alert_ids.map(alert => <li key={alert} className="wrap-anywhere"><bdi>{alert}</bdi></li>)}</ul>
    </>}
  </Results>;
}

function Reports({ api, locale, writer, mapped, bbox, client, scope, incident }: Layer & MediaContext) {
  const query = api.useHazards(bbox);
  const [selected, select] = useState<string>();
  const { t } = locale;
  const rows = useMemo(() => query.data?.pages.flatMap(page => page.items), [query.data]);
  return <section className="grid min-inline-0 gap-3 border-bs border-border pbs-4" aria-label={t("hazards")}>
    <Heading title={t("hazards")} />
    <Results locale={locale} query={query} empty={!rows?.length} pending={<RecordGhost icon={TriangleAlert} count={5} meta={["sm", "md"]} />}>
      {mapped && rows && query.isSuccess && <MapContent layer="hazards">
        <RecoveryBoundary locale={locale}>
          <AreaMap layer="hazards" locale={locale} rows={rows} selected={selected} select={select} />
        </RecoveryBoundary>
      </MapContent>}
      {rows?.map(row => <RecordRow key={row.id} id={"hazards-" + row.id} icon={TriangleAlert} label={t(row.hazard_type)}
        expanded={query.isSuccess && selected === row.id} toggle={() => { select(selected === row.id ? undefined : row.id); }}
        meta={<><strong data-level={row.severity}>{t("severity")} {row.severity.toLocaleString(locale.locale)}</strong>{selected !== row.id && <span>{t(row.status)} · {t(row.origin)}</span>}</>}>
        <Location geom={row.geom} locale={locale} />
        <Detail writer={writer} api={api} locale={locale} client={client} scope={scope} incident={incident} id={row.id} />
      </RecordRow>)}
    </Results>
  </section>;
}

function Assets({ api, locale, writer, mapped, bbox }: Layer) {
  const [selected, select] = useState<string>();
  const allowed = writer?.permissions.some(value => value === "analysis.run" || value === "alert.resolve");
  const query = api.useAssets(bbox);
  const { t } = locale;
  const rows = useMemo(() => query.data?.pages.flatMap(page => page.items), [query.data]);
  return <section className="grid min-inline-0 gap-3 border-bs border-border pbs-4" aria-label={t("assets")}>
    <Heading title={t("assets")}>{allowed && query.isSuccess && <AssetShape api={api} locale={locale} />}</Heading>
    <Results locale={locale} query={query} empty={!rows?.length} pending={<div className="grid min-inline-0 gap-3 @3xl:grid-cols-2">{times(4, index => <article key={index} className={sheet + " text-sm"}><h4><Bone size={cycle(index)} /></h4><Lines sizes={["sm", "md", "lg", "md"]} /></article>)}</div>}>
      {mapped && rows && query.isSuccess && <MapContent layer="hazards">
        <RecoveryBoundary locale={locale}>
          <AreaMap layer="assets" locale={locale} rows={rows} selected={selected} select={select} />
        </RecoveryBoundary>
      </MapContent>}
      {rows && rows.length > 0 && <div className="grid min-inline-0 gap-3 @3xl:grid-cols-2">{rows.map(row => <article tabIndex={-1} id={"assets-" + row.id} className="grid content-start gap-1.5 rounded-xl border border-border bg-field/40 p-4 text-sm" key={row.id}>
        <h4>{t(row.asset_type)}</h4>
        <bdi className="font-mono text-sm wrap-anywhere text-fg-muted">{row.id.slice(-6).toUpperCase()}</bdi>
        {row.operator && <bdi className="wrap-anywhere">{row.operator}</bdi>}
        <Location geom={row.geom} locale={locale} />
        <strong className="flex items-center gap-2"><Zap aria-hidden className="block-4 inline-4 shrink-0" />{t(row.power_state === "UNKNOWN" ? "powerUnknown" : row.power_state)}</strong>
        {row.state_updated_at && <p>{fill(t("powerUpdated"), { time: new Date(row.state_updated_at).toLocaleString(locale.locale) })}</p>}
        {row.voltage_kv !== null && <p>{fill(t("assetVoltage"), { voltage: row.voltage_kv.toLocaleString(locale.locale) })}</p>}
        {allowed && query.isSuccess && <>
          <Action icon={SlidersHorizontal} expanded={selected === row.id} variant="secondary" label={t("manageAsset")} onPress={() => { select(selected === row.id ? undefined : row.id); }} />
          {selected === row.id && <AssetActions key={JSON.stringify([row.operator, row.voltage_kv, row.state_updated_at])}
            locale={locale} api={api} row={row} />}
        </>}
      </article>)}</div>}
    </Results>
  </section>;
}

export function HazardPanel({ client, user, scope, locale, incident, writable }: Props & { incident: string; writable: boolean }) {
  const [api] = useState(() => hazards(client, scope, incident));
  const [bbox, apply] = useState<string>();
  const [assets, switchLayer] = useState(false);
  const [open, toggle] = useState(false);
  if (!user.permissions.includes("incident.view")) return null;
  return <section data-fold="" className="grid min-inline-0 gap-3 border-bs border-border pbs-4" aria-label={locale.t("hazardArea")}>
    <Action icon={TriangleAlert} expanded={open} variant="secondary" label={locale.t(open ? "hideHazards" : "hazardArea")} onPress={() => { toggle(!open); }} />
    {open && <>
      <div data-toolbar="" className="flex min-inline-0 flex-wrap items-center gap-2">
        {writable && <Report api={api} locale={locale} client={client} scope={scope} incident={incident} user={user} />}
        <Area locale={locale} label={locale.t("hazardBounds")} apply={apply} />
      </div>
      {bbox && <><bdi>{bbox}</bdi><Action icon={X} variant="secondary" label={locale.t("removeBounds")} onPress={() => { apply(undefined); }} /></>}
      <MapContent layer="hazards">
        <Action icon={assets ? TriangleAlert : Zap} variant="secondary" label={locale.t(assets ? "showHazardMap" : "showAssetMap")}
          onPress={() => { switchLayer(!assets); }} />
      </MapContent>
      <Reports key={"reports-" + (bbox ?? "")} bbox={bbox} mapped={!assets} writer={writable ? user : undefined}
        api={api} locale={locale} client={client} scope={scope} incident={incident} />
      <Assets key={"assets-" + (bbox ?? "")} bbox={bbox} mapped={assets} writer={writable ? user : undefined} api={api} locale={locale} />
    </>}
  </section>;
}
