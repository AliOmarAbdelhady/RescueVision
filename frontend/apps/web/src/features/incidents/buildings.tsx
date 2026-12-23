import { category } from "../map/category";
import { Estimates } from "./estimates";
import { MapImport } from "./road-import";
import { BuildingForm } from "./building-form";
import { BuildingEvidence } from "./building-evidence";
import { Building2, Clock3, Images, X } from "lucide-react";
import { useMemo, useState } from "react";
import { buildings, type Buildings } from "@rescuevision/api/src/buildings";
import type { components } from "@rescuevision/api";
import { Action, RecoveryBoundary } from "@rescuevision/ui";
import { fill, Results } from "../common";
import { AreaMap } from "../map/area-map";
import { MapContent } from "../map/slot";
import { RecordRow } from "../record";
import { Area } from "./area";
import type { Locale, Props } from "./manage";
import { FactsGhost, Known } from "../ghosts";
import { BuildingsWait, TotalsWait } from "./shelf-ghosts";

type Building = components["schemas"]["Building"];
interface Panel { reviewer?: boolean; proposer?: boolean; writable?: boolean; api: Buildings; locale: Locale }
function Summary({ api, locale }: Panel) {
  const query = api.useSummary();
  const rows = query.isSuccess && query.isFetchedAfterMount ? query.data : undefined;
  const { t } = locale;
  return <section className="grid gap-3">
    <h3>{t("damageTotals")}</h3>
    <Results held={query.isSuccess && !query.isFetchedAfterMount} query={query} locale={locale} empty={rows?.length === 0} pending={<TotalsWait />}>
      {rows && rows.length > 0 && <ul className="grid gap-2 @xl:grid-cols-2 @4xl:grid-cols-4">{rows.map(row => <li key={row.damage_grade} className="grid gap-1 rounded-lg border border-border bg-field/40 p-3 text-xs text-fg-muted tabular-nums">
        <strong className="flex items-center gap-2 text-sm text-fg"><span aria-hidden data-grade={row.damage_grade} className="block-2 inline-2 rounded-full" />{t(row.damage_grade)}</strong>
        {fill(t("damageCounts"), {
        total: row.count.toLocaleString(locale.locale), confirmed: row.confirmed.toLocaleString(locale.locale),
        pending: row.pending.toLocaleString(locale.locale),
      })}</li>)}</ul>}
    </Results>
  </section>;
}

function Description({ row, locale }: { row: Omit<Building, "footprint">; locale: Locale }) {
  const { t } = locale;
  return <>
    <span>{t(row.occupancy === "RESIDENTIAL" ? "buildingHome" : row.occupancy)} · {t(row.construction)}</span>
    <span>{t("buildingArea")} · {row.area_m2.toLocaleString(locale.locale, { maximumFractionDigits: 0 })}</span>
    {row.review_status && <span>{t(row.review_status === "PENDING" ? "gradePending" : row.review_status)}</span>}
    <strong className="flex items-center gap-1.5 text-fg"><span aria-hidden data-grade={row.damage_grade ?? "UNCLASSIFIED"} className="block-2 inline-2 rounded-full" />{t(row.damage_grade ?? "UNCLASSIFIED")}</strong>
  </>;
}

function Detail({ reviewer, proposer, writable, api, locale, id }: Panel & { id: string }) {
  const query = api.useBuilding(id);
  const [inspect, toggle] = useState(false);
  const row = query.isSuccess && query.isFetchedAfterMount && query.data;
  const { t } = locale;
  return <Results held={query.isSuccess && !query.isFetchedAfterMount} query={query} locale={locale} pending={<><FactsGhost count={10} /><div data-toolbar="" className="flex min-inline-0 flex-wrap items-center gap-2"><Known icon={Images} label={t("buildingEvidence")} expanded={false} /><Known icon={Clock3} label={t("estimateHistory")} expanded={false} /></div></>}>
    {row && <>
      <div data-facts="" className="grid min-inline-0 gap-x-6 gap-y-2 text-sm @md:grid-cols-2 @3xl:grid-cols-3">
      {row.address && <bdi className="font-semibold">{row.address}</bdi>}
      <Description locale={locale} row={row} />
      <bdi>{category(t, row.source)}</bdi>
      <time dateTime={row.created_at}>{new Date(row.created_at).toLocaleString(locale.locale)}</time>
      <p>{t("buildingFloors")} · {row.floors?.toLocaleString(locale.locale) ?? t("UNKNOWN")}</p>
      <p>{t("buildingHeight")} · {row.height_m?.toLocaleString(locale.locale) ?? t("UNKNOWN")}</p>
      <p>{t("buildingOccupants")} · {row.est_occupants?.toLocaleString(locale.locale) ?? t("UNKNOWN")}</p>
      </div>
      <div data-toolbar="" className="flex min-inline-0 flex-wrap items-center gap-2 empty:hidden">
      {writable && !query.isFetching && <BuildingForm key={query.dataUpdatedAt} api={api} locale={locale} row={row} />}
      <Action icon={Images} expanded={inspect} variant="secondary" label={t("buildingEvidence")} onPress={() => { toggle(!inspect); }} />
      <Estimates key={row.assessment_id} reviewer={reviewer} api={api} locale={locale} row={row} />
      {inspect && <div><BuildingEvidence reviewer={reviewer} proposer={proposer} api={api} locale={locale} id={row.id} /></div>}
      </div>
    </>}
  </Results>;
}

function Inventory({ reviewer, proposer, writable, api, locale, area }: Panel & { area?: string }) {
  const query = api.useBuildings(area);
  const [id, select] = useState<string>();
  const rows = useMemo(() => query.isSuccess && query.isFetchedAfterMount ?
    query.data.pages.flatMap(page => page.items) : [], [query.data, query.isFetchedAfterMount, query.isSuccess]);
  const shapes = useMemo(() => rows.map(row => ({ id: row.id, geom: row.footprint, height: row.height_m })), [rows]);
  return <Results held={query.isSuccess && !query.isFetchedAfterMount} query={query} locale={locale} empty={!rows.length} pending={<BuildingsWait />}>
    <MapContent layer="damage"><RecoveryBoundary locale={locale}>
      <AreaMap locale={locale} rows={shapes} layer="buildings" selected={id} select={select} />
    </RecoveryBoundary></MapContent>
    {rows.map(row => <RecordRow key={row.id} id={"buildings-" + row.id} icon={Building2} expanded={id === row.id}
      label={fill(locale.t("buildingName"), { ref: row.id.slice(-6).toUpperCase() })}
      toggle={() => { select(id === row.id ? undefined : row.id); }} meta={id === row.id ? undefined : <Description row={row} locale={locale} />}>
      <Detail reviewer={reviewer} proposer={proposer} writable={writable} api={api} locale={locale} id={row.id} />
    </RecordRow>)}
  </Results>;
}

export default function BuildingPanel({ reviewer, proposer, writable, client, scope, incident, locale }: Omit<Props, "user"> & { incident: string; reviewer?: boolean; proposer?: boolean; writable?: boolean }) {
  const api = buildings(client, scope, incident);
  const [area, apply] = useState<string>();
  return <section aria-label={locale.t("buildings")} className="grid min-inline-0 gap-3 wrap-anywhere">
    <RecoveryBoundary locale={locale}><Summary api={api} locale={locale} /></RecoveryBoundary>
    <div data-toolbar="" className="flex min-inline-0 flex-wrap items-center gap-2">
      {writable && <MapImport buildings client={client} scope={scope} incident={incident} locale={locale}
        origin={import.meta.env.VITE_STORAGE_ORIGIN as unknown} />}
      {writable && <BuildingForm api={api} locale={locale} />}
      <Area locale={locale} label={locale.t("positionArea")} apply={apply} />
    </div>
    {area && <><bdi>{area}</bdi><Action icon={X} label={locale.t("removeBounds")} onPress={() => { apply(undefined); }} /></>}
    <RecoveryBoundary locale={locale} key={area}><Inventory reviewer={reviewer} proposer={proposer} writable={writable} api={api} locale={locale} area={area} /></RecoveryBoundary>
  </section>;
}
