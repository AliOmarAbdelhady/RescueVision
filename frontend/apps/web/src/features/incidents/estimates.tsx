import { localizedNumber } from "@rescuevision/i18n";
import { Calculator, Clock3, FileText } from "lucide-react";
import { useState } from "react";
import type { components } from "@rescuevision/api";
import { assumptions, type Buildings } from "@rescuevision/api/src/buildings";
import { Action, Command, RecoveryBoundary } from "@rescuevision/ui";
import { PriceTable } from "../admin/prices";
import { Results, useCommand } from "../common";
import { floors } from "./building-form";
import type { Locale } from "./manage";
import { Known } from "../ghosts";
import { DetailWait } from "./shelf-ghosts";
import { PriceGhost } from "../admin/ghosts";

type Row = Pick<components["schemas"]["Building"], "id" | "assessment_id" | "review_status" | "damage_grade" | "floors">;
interface Props { api: Buildings; locale: Locale; row: Row; reviewer?: boolean }

function History(props: Props) {
  const { api, locale, row, reviewer } = props;
  const [prepare, show] = useState(false);
  const allowed = reviewer && row.assessment_id && row.damage_grade && row.damage_grade !== "UNCLASSIFIED" &&
    (row.review_status === "CONFIRMED" || row.review_status === "CORRECTED");
  const query = api.useCosts(row.id);
  const { t } = locale;
  const rows = query.isSuccess && query.isFetchedAfterMount ? query.data.pages.flatMap(page => page.items) : undefined;
  const amount = new Intl.NumberFormat(locale.locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return <Results held={query.isSuccess && !query.isFetchedAfterMount} query={query} locale={locale} pending={<DetailWait lines={["md", "md", "lg", "md", "lg", "lg"]} />}>
    {rows?.length === 0 && <p>{t("noRecords")}</p>}
    {rows?.map(item => {
      const info = assumptions.parse(item.assumptions);
      return <article key={item.id} className="grid gap-1">
        <strong>{t(item.assessment_id === row.assessment_id ? "buildingCurrent" : "estimatePast")}</strong>
        <time dateTime={item.computed_at}>{new Date(item.computed_at).toLocaleString(locale.locale)}</time>
        <bdi>{amount.format(Number(item.cost_low))} – {amount.format(Number(item.cost_high))} {item.currency}</bdi>
        <p>{t("estimateArea")} · {localizedNumber(locale, Number(item.floor_area_m2))}</p>
        <p>{t(info.defaulted ? "estimateDefault" : "buildingFloors")} · {info.floors.toLocaleString(locale.locale)}</p>
        <p>{t("estimateRates")} · <bdi>{amount.format(info.low_rate)} – {amount.format(info.high_rate)} {item.currency}</bdi></p>
        <p>{t("estimateRatios")} · <bdi>{localizedNumber(locale, Number(item.repair_ratio_low))} – {localizedNumber(locale, Number(item.repair_ratio_high))}</bdi></p>
        <bdi>{info.source} · {new Date(info.date).toLocaleDateString(locale.locale, { timeZone: "UTC" })} · {item.cost_profile_id}</bdi>
      </article>;
    })}
      {rows && allowed && !query.isFetching && <>
        <Action icon={Calculator} label={locale.t("estimatePrepare")} onPress={() => { show(!prepare); }} />
        {prepare && <Profiles {...props} />}
      </>}
    </Results>;
}

function Calculate({ api, locale, row, profile }: Props & { profile: string }) {
  const query = api.prices.useDetail(profile);
  const command = useCommand({ api, locale });
  const item = query.isSuccess && query.isFetchedAfterMount && query.data;
  const { t } = locale;
  const id = row.assessment_id;
  return <Results held={query.isSuccess && !query.isFetchedAfterMount} query={query} locale={locale} pending={<PriceGhost locale={locale} />}>
    {item && <>
      <PriceTable row={item} locale={locale} />
      {id && !query.isFetching && <Command icon={Calculator} {...command} label={t("estimateCompute")} inputs={row.floors === null ?
        [{ key: "default_floors", label: t("estimateDefault"), limit: 3, schema: floors }] : []}
        run={async values => {
          await api.compute(row.id, id, { cost_profile_id: profile,
            ...(row.floors === null ? { default_floors: floors.parse(values.default_floors) } : {}) });
          return t("done");
        }} />}
    </>}
  </Results>;
}

function Profiles(props: Props) {
  const { api, locale } = props;
  const [id, select] = useState<string>();
  const query = api.prices.useList();
  const rows = query.isSuccess && query.isFetchedAfterMount ? query.data.pages.flatMap(page => page.items) : undefined;
  return <Results held={query.isSuccess && !query.isFetchedAfterMount} query={query} locale={locale} empty={rows?.length === 0} pending={<Known icon={FileText} name="lg" />}>
    {rows?.map(item => <article key={item.id}>
      <Action icon={FileText} label={item.name} variant="secondary" onPress={() => { select(item.id); }} />
      {id === item.id && <Calculate {...props} profile={id} />}
    </article>)}
  </Results>;
}

export function Estimates(props: Props) {
  const { locale } = props;
  const [open, toggle] = useState(false);
  return <RecoveryBoundary locale={locale}>
    <Action icon={Clock3} expanded={open} variant="secondary" label={locale.t("estimateHistory")} onPress={() => { toggle(!open); }} />
    {open && <div><History {...props} /></div>}
  </RecoveryBoundary>;
}
