import { AssetActions, AssetShape } from "./asset-actions";
import { Report, Review } from "./hazard-actions";
import { useState } from "react";
import { hazards, type Hazards } from "@rescuevision/api";
import { Action } from "@rescuevision/ui";
import { fill, Results } from "../common";
import type { Locale, Props } from "./manage";

interface Panel { locale: Locale; api: Hazards; writer?: Props["user"] }
type Geometry = { type: "Point"; coordinates: number[] } | { type: "LineString"; coordinates: number[][] }
  | { type: "Polygon"; coordinates: number[][][] } | { type: "MultiPolygon"; coordinates: number[][][][] };

function Location({ geom, locale }: { geom: Geometry; locale: Locale }) {
  const pair = geom.type === "Point" ? geom.coordinates : geom.type === "LineString" ? geom.coordinates[0] :
    geom.type === "Polygon" ? geom.coordinates[0]?.[0] : geom.coordinates[0]?.[0]?.[0];
  const [lon, lat] = pair ?? [];
  const format = (n: number) => n.toLocaleString(locale.locale, { maximumFractionDigits: 6 });
  return lon !== undefined && lat !== undefined &&
    <p>{fill(locale.t(geom.type === "Point" ? "zonePoint" : "geometryStart"), { lon: format(lon), lat: format(lat) })}</p>;
}

function Detail({ api, locale, id, writer }: Panel & { id: string }) {
  const query = api.useDetail(id);
  const { t } = locale;
  const row = query.data;
  return <Results locale={locale} query={query}>
    {row && <>
      <p>{t(row.status)} · {t(row.origin)}</p>
      <p>{fill(t("hazardObserved"), { time: new Date(row.observed_at).toLocaleString(locale.locale) })}</p>
      {row.expires_at && <p>{fill(t("hazardExpiry"), { time: new Date(row.expires_at).toLocaleString(locale.locale) })}</p>}
      {writer && query.isSuccess && <Review key={row.status} user={writer} api={api} locale={locale} row={row} />}
      <h4>{t("hazardAlerts")}</h4>
      {!row.alert_ids.length && <p>{t("noRecords")}</p>}
      <ul>{row.alert_ids.map(alert => <li key={alert} className="wrap-anywhere"><bdi>{alert}</bdi></li>)}</ul>
    </>}
  </Results>;
}

function Reports({ api, locale, writer }: Panel) {
  const query = api.useHazards();
  const [selected, select] = useState<string>();
  const { t } = locale;
  const rows = query.data?.pages.flatMap(page => page.items);
  return <section className="grid gap-2" aria-label={t("hazards")}>
    <h3 className="text-xl">{t("hazards")}</h3>
    <Results locale={locale} query={query} empty={!rows?.length}>
      {rows?.map(row => <article className="grid gap-2 rounded-lg bg-surface-raised p-3" key={row.id}>
        <Action label={t(row.hazard_type)} variant="secondary"
          onPress={() => { select(selected === row.id ? undefined : row.id); }} />
        <p>{t("severity")} {row.severity.toLocaleString(locale.locale)}</p>
        <Location geom={row.geom} locale={locale} />
        {query.isSuccess && row.id === selected ? <Detail writer={writer} api={api} locale={locale} id={row.id} /> :
          <p>{t(row.status)} · {t(row.origin)}</p>}
      </article>)}
    </Results>
  </section>;
}

function Assets({ api, locale, writer }: Panel) {
  const [selected, select] = useState<string>();
  const allowed = writer?.permissions.some(value => value === "analysis.run" || value === "alert.resolve");
  const query = api.useAssets();
  const { t } = locale;
  const rows = query.data?.pages.flatMap(page => page.items);
  return <section className="grid gap-2" aria-label={t("assets")}>
    <h3 className="text-xl">{t("assets")}</h3>
    {allowed && query.isSuccess && <AssetShape api={api} locale={locale} />}
    <Results locale={locale} query={query} empty={!rows?.length}>
      {rows?.map(row => <article className="grid gap-2 rounded-lg bg-surface-raised p-3" key={row.id}>
        <h4>{t(row.asset_type)}</h4>
        <bdi className="wrap-anywhere">{row.id}</bdi>
        {row.operator && <bdi className="wrap-anywhere">{row.operator}</bdi>}
        <Location geom={row.geom} locale={locale} />
        <strong>{t(row.power_state === "UNKNOWN" ? "powerUnknown" : row.power_state)}</strong>
        {row.state_updated_at && <p>{fill(t("powerUpdated"), { time: new Date(row.state_updated_at).toLocaleString(locale.locale) })}</p>}
        {row.voltage_kv !== null && <p>{fill(t("assetVoltage"), { voltage: row.voltage_kv.toLocaleString(locale.locale) })}</p>}
        {allowed && query.isSuccess && <>
          <Action variant="secondary" label={t("manageAsset")} onPress={() => { select(selected === row.id ? undefined : row.id); }} />
          {selected === row.id && <AssetActions key={JSON.stringify([row.operator, row.voltage_kv, row.state_updated_at])}
            locale={locale} api={api} row={row} />}
        </>}
      </article>)}
    </Results>
  </section>;
}

export function HazardPanel({ client, user, scope, locale, incident, writable }: Props & { incident: string; writable: boolean }) {
  const [api] = useState(() => hazards(client, scope, incident));
  const [open, toggle] = useState(false);
  if (!user.permissions.includes("incident.view")) return null;
  return <section className="grid gap-3" aria-label={locale.t("hazardArea")}>
    <Action variant="secondary" label={locale.t(open ? "hideHazards" : "hazardArea")} onPress={() => { toggle(!open); }} />
    {open && <>
      {writable && <Report api={api} locale={locale} user={user} />}
      <Reports writer={writable ? user : undefined} api={api} locale={locale} />
      <Assets writer={writable ? user : undefined} api={api} locale={locale} />
    </>}
  </section>;
}
