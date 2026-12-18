import { AdminRecord } from "./record";
import { Calculator } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import type { Gateway, components } from "@rescuevision/api";
import { currency, prices, rate, ratio, type Prices } from "@rescuevision/api/src/prices";
import { Command, Invalid } from "@rescuevision/ui";
import { ascii, Results, text, useCommand, value, type AdminProps } from "../common";
import { buildingChoices, material, occupancy } from "../incidents/building-form";
import { pick, type Locale } from "../incidents/manage";

export const grades = ["NO_DAMAGE", "MINOR", "MAJOR", "DESTROYED", "UNCLASSIFIED"] as const;
interface Props { api: Prices; locale: Locale }
type Profile = components["schemas"]["ProfileDetail"];
function Metadata({ api, locale, row }: Props & { row?: Profile }) {
  const { t } = locale;
  const command = useCommand({ api, locale });
  return <Command {...command} label={t(row ? "profileEdit" : "profileCreate")} inputs={[
    text("name", t("name"), row?.name), text("region", t("region"), row?.region),
    text("source", t("priceSource"), row?.source, 300),
    { key: "valid_from", label: t("validFrom"), initial: row?.valid_from, limit: 10, schema: z.preprocess(ascii, z.iso.date()) },
    ...(row ? [] : [{ key: "currency", label: t("currency"), limit: 3, schema: currency }]),
  ]} run={async values => {
    const body = { name: value(values, "name"), region: value(values, "region"), source: value(values, "source"),
      valid_from: ascii(values.valid_from) };
    if (row) await api.edit(row.id, body);
    else await api.create({ ...body, currency: currency.parse(values.currency) });
    return t("done");
  }} />;
}

function Range({ api, locale, row, repair }: Props & { row: Profile; repair: boolean }) {
  const { t } = locale;
  const command = useCommand({ api, locale });
  const schema = z.preprocess(ascii, repair ? ratio : rate);
  return <Command {...command} label={t(repair ? "priceRatio" : "priceRate")} inputs={[
    ...(repair ? [pick(t, "damage_grade", t("damageGrade"), grades)] : buildingChoices(t)),
    { key: "low", label: t("priceLow"), limit: 13, schema }, { key: "high", label: t("priceHigh"), limit: 13, schema },
  ]} run={async values => {
    const low = schema.parse(values.low);
    const high = schema.parse(values.high);
    if (Number(high) < Number(low)) throw new Invalid({ high: t("priceOrder") });
    if (repair) await api.edit(row.id, { repair_ratios: [{
      damage_grade: z.enum(grades).parse(values.damage_grade), ratio_low: low, ratio_high: high,
    }] });
    else await api.edit(row.id, { unit_rates: [{
      occupancy: occupancy.parse(values.occupancy), construction: material.parse(values.construction),
      cost_per_m2_low: low, cost_per_m2_high: high,
    }] });
    return t("done");
  }} />;
}

export function PriceTable({ row, locale }: { row: Profile; locale: Locale }) {
  const { t } = locale;
  return <div className="@container grid min-inline-0 gap-4 wrap-anywhere">
    <div className="flex flex-wrap items-baseline gap-2 text-sm">
      <bdi className="font-semibold">{row.region}</bdi>
      <bdi className="rounded-md bg-field px-2 py-1 font-mono">{row.currency}</bdi>
      <bdi className="tabular-nums">{row.valid_from}</bdi>
      <bdi className="text-fg-muted">{row.source}</bdi>
    </div>
    <div className="grid items-start gap-5 @3xl:grid-cols-2">
      <div>
        <h4>{t("buildingMaterial")}</h4>
        {!row.unit_rates.length && <p className="text-sm text-fg-muted">{t("noRecords")}</p>}
        <dl className="divide-y divide-border text-sm">
          {row.unit_rates.map(r => <div className="flex flex-wrap justify-between gap-2 py-2" key={r.occupancy + r.construction}>
            <dt>{t(r.occupancy === "RESIDENTIAL" ? "buildingHome" : r.occupancy)} · {t(r.construction)}</dt>
            <dd className="font-medium tabular-nums"><bdi dir="ltr">{r.cost_per_m2_low} – {r.cost_per_m2_high} {row.currency}</bdi></dd>
          </div>)}
        </dl>
      </div>
      <div>
        <h4>{t("damageGrade")}</h4>
        {!row.repair_ratios.length && <p className="text-sm text-fg-muted">{t("noRecords")}</p>}
        <dl className="divide-y divide-border text-sm">
          {row.repair_ratios.map(r => <div className="flex flex-wrap justify-between gap-2 py-2" key={r.damage_grade}>
            <dt>{t(r.damage_grade)}</dt>
            <dd className="font-medium tabular-nums"><bdi dir="ltr">{r.ratio_low} – {r.ratio_high}</bdi></dd>
          </div>)}
        </dl>
      </div>
    </div>
  </div>;
}

function Detail({ api, locale, id }: Props & { id: string }) {
  const query = api.useDetail(id);
  const row = query.isSuccess && query.isFetchedAfterMount && query.data;
  return <Results query={query} locale={locale}>
    {row && <>
      <PriceTable row={row} locale={locale} />
      {!query.isFetching && <div key={query.dataUpdatedAt} className="grid gap-2">
        <Metadata row={row} api={api} locale={locale} />
        <Range row={row} api={api} locale={locale} repair={false} />
        <Range row={row} api={api} locale={locale} repair />
      </div>}
    </>}
  </Results>;
}

export default function Pricing({ client, user, locale }: Omit<AdminProps, "api"> & { client: Gateway }) {
  const api = prices(client, { channel: "web", actor: user.id, agency: user.agency?.id });
  const [id, select] = useState<string>();
  const query = api.useList();
  const rows = query.isSuccess && query.isFetchedAfterMount ? query.data.pages.flatMap(page => page.items) : undefined;
  return <>
    {rows && <Metadata api={api} locale={locale} />}
    <Results query={query} locale={locale} empty={rows?.length === 0}>
      {rows?.map(row => <AdminRecord key={row.id} icon={Calculator} label={row.name}
        expanded={id === row.id} toggle={() => { select(id === row.id ? undefined : row.id); }}>
        {id === row.id && <Detail api={api} locale={locale} id={id} />}
      </AdminRecord>)}
    </Results>
  </>;
}
