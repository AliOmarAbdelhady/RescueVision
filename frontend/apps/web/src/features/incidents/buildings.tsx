import { Estimates } from "./estimates";
import { MapImport } from "./road-import";
import { BuildingForm } from "./building-form";
import { BuildingEvidence } from "./building-evidence";
import { useMemo, useState } from "react";
import { buildings, type Buildings } from "@rescuevision/api/src/buildings";
import type { components } from "@rescuevision/api";
import { Action, RecoveryBoundary } from "@rescuevision/ui";
import { fill, Results } from "../common";
import { AreaMap } from "../map/area-map";
import { MapContent } from "../map/slot";
import { Area } from "./area";
import type { Locale, Props } from "./manage";

type Building = components["schemas"]["Building"];
interface Panel { reviewer?: boolean; proposer?: boolean; writable?: boolean; api: Buildings; locale: Locale }
function Summary({ api, locale }: Panel) {
  const query = api.useSummary();
  const rows = query.isSuccess && query.isFetchedAfterMount ? query.data : undefined;
  const { t } = locale;
  return <section className="grid gap-3">
    <h3>{t("damageTotals")}</h3>
    <Results query={query} locale={locale} empty={rows?.length === 0}>
      {rows?.map(row => <p key={row.damage_grade} className="border-be border-border py-2 text-sm tabular-nums">{t(row.damage_grade)} · {fill(t("damageCounts"), {
        total: row.count.toLocaleString(locale.locale), confirmed: row.confirmed.toLocaleString(locale.locale),
        pending: row.pending.toLocaleString(locale.locale),
      })}</p>)}
    </Results>
  </section>;
}

function Description({ row, locale }: { row: Omit<Building, "footprint">; locale: Locale }) {
  const { t } = locale;
  return <>
    <p>{t(row.occupancy === "RESIDENTIAL" ? "buildingHome" : row.occupancy)} · {t(row.construction)}</p>
    <p>{t("buildingArea")} · {row.area_m2.toLocaleString(locale.locale)}</p>
    {row.review_status && <strong>{t(row.review_status === "PENDING" ? "gradePending" : row.review_status)}</strong>}
    <p>{t(row.damage_grade ?? "UNCLASSIFIED")}</p>
  </>;
}

function Detail({ reviewer, proposer, writable, api, locale, id }: Panel & { id: string }) {
  const query = api.useBuilding(id);
  const [inspect, toggle] = useState(false);
  const row = query.isSuccess && query.isFetchedAfterMount && query.data;
  const { t } = locale;
  return <Results query={query} locale={locale}>
    {row && <>
      <Description locale={locale} row={row} />
      {row.address && <bdi>{row.address}</bdi>}
      <bdi>{row.source}</bdi>
      <time dateTime={row.created_at}>{new Date(row.created_at).toLocaleString(locale.locale)}</time>
      <p>{t("buildingFloors")} · {row.floors?.toLocaleString(locale.locale) ?? t("UNKNOWN")}</p>
      <p>{t("buildingHeight")} · {row.height_m?.toLocaleString(locale.locale) ?? t("UNKNOWN")}</p>
      <p>{t("buildingOccupants")} · {row.est_occupants?.toLocaleString(locale.locale) ?? t("UNKNOWN")}</p>
      {writable && !query.isFetching && <BuildingForm key={query.dataUpdatedAt} api={api} locale={locale} row={row} />}
      <Action expanded={inspect} label={t("buildingEvidence")} onPress={() => { toggle(!inspect); }} />
      <Estimates key={row.assessment_id} reviewer={reviewer} api={api} locale={locale} row={row} />
      {inspect && <BuildingEvidence reviewer={reviewer} proposer={proposer} api={api} locale={locale} id={row.id} />}
    </>}
  </Results>;
}

function Inventory({ reviewer, proposer, writable, api, locale, area }: Panel & { area?: string }) {
  const query = api.useBuildings(area);
  const [id, select] = useState<string>();
  const rows = useMemo(() => query.isSuccess && query.isFetchedAfterMount ?
    query.data.pages.flatMap(page => page.items) : [], [query.data, query.isFetchedAfterMount, query.isSuccess]);
  const shapes = useMemo(() => rows.map(row => ({ id: row.id, geom: row.footprint, height: row.height_m })), [rows]);
  if (query.isSuccess && !query.isFetchedAfterMount) return <p role="status">{locale.t("loading")}</p>;
  return <Results query={query} locale={locale} empty={!rows.length}>
    <MapContent layer="damage"><RecoveryBoundary locale={locale}>
      <AreaMap locale={locale} rows={shapes} layer="buildings" selected={id} select={select} />
    </RecoveryBoundary></MapContent>
    {rows.map(row => <article key={row.id} id={"buildings-" + row.id} tabIndex={-1} className="grid gap-2 border-bs border-border py-3 tabular-nums">
      <Action variant="secondary" expanded={id === row.id} label={row.id} onPress={() => { select(id === row.id ? undefined : row.id); }} />
      {id === row.id ? <Detail reviewer={reviewer} proposer={proposer} writable={writable} api={api} locale={locale} id={id} /> : <Description row={row} locale={locale} />}
    </article>)}
  </Results>;
}

export default function BuildingPanel({ reviewer, proposer, writable, client, scope, incident, locale }: Omit<Props, "user"> & { incident: string; reviewer?: boolean; proposer?: boolean; writable?: boolean }) {
  const api = buildings(client, scope, incident);
  const [area, apply] = useState<string>();
  return <section aria-label={locale.t("buildings")} className="grid min-inline-0 gap-3 wrap-anywhere">
    <RecoveryBoundary locale={locale}><Summary api={api} locale={locale} /></RecoveryBoundary>
    {writable && <MapImport buildings client={client} scope={scope} incident={incident} locale={locale}
      origin={import.meta.env.VITE_STORAGE_ORIGIN as unknown} />}
    {writable && <BuildingForm api={api} locale={locale} />}
    <Area locale={locale} label={locale.t("positionArea")} apply={apply} />
    {area && <><bdi>{area}</bdi><Action label={locale.t("removeBounds")} onPress={() => { apply(undefined); }} /></>}
    <RecoveryBoundary locale={locale} key={area}><Inventory reviewer={reviewer} proposer={proposer} writable={writable} api={api} locale={locale} area={area} /></RecoveryBoundary>
  </section>;
}
