import { RecordRow } from "../record";
import { Pencil, Percent, Plus, Calculator } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import type { Gateway, components } from "@rescuevision/api";
import { currency, prices, rate, ratio, type Prices } from "@rescuevision/api/src/prices";
import { Command, Invalid } from "@rescuevision/ui";
import { ascii, Results, text, useCommand, value, type AdminProps } from "../common";
import { buildingChoices, material, occupancy } from "../incidents/building-form";
import { pick, type Locale } from "../incidents/manage";
import { PriceGhost, PricesWait } from "./ghosts";

export const grades = ["NO_DAMAGE", "MINOR", "MAJOR", "DESTROYED", "UNCLASSIFIED"] as const;
interface Props { api: Prices; locale: Locale }
type Profile = components["schemas"]["ProfileDetail"];
function Metadata({ api, locale, row }: Props & { row?: Profile }) {
  const { t } = locale;
  const command = useCommand({ api, locale });
  return <Command icon={row ? Pencil : Plus} {...command} label={t(row ? "profileEdit" : "profileCreate")} inputs={[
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
  return <Command icon={repair ? Percent : Calculator} {...command} label={t(repair ? "priceRatio" : "priceRate")} inputs={[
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
  const money = new Intl.NumberFormat(locale.locale, { maximumFractionDigits: 2 });
  const share = new Intl.NumberFormat(locale.locale, { style: "percent", maximumFractionDigits: 1 });
  const uses = [...new Set(row.unit_rates.map(r => r.occupancy))];
  const materials = [...new Set(row.unit_rates.map(r => r.construction))];
  return <div className="@container grid min-inline-0 gap-5 wrap-anywhere">
    <div className="flex flex-wrap items-baseline gap-2 text-sm">
      <bdi className="font-semibold">{row.region}</bdi>
      <bdi className="rounded-md bg-field px-2 py-0.5 font-mono text-xs">{row.currency}</bdi>
      <bdi className="tabular-nums">{new Date(row.valid_from).toLocaleDateString(locale.locale, { timeZone: "UTC" })}</bdi>
      <bdi className="text-fg-muted">{row.source}</bdi>
    </div>
    <div className="grid min-inline-0 gap-2">
      <h4>{t("damageGrade")}</h4>
      <p className="text-sm text-fg-muted">{t(row.repair_ratios.length ? "ratioShare" : "noRecords")}</p>
      <dl className="grid grid-cols-2 gap-2 text-sm @2xl:grid-cols-4">
        {row.repair_ratios.map(r => <div className="grid gap-1 rounded-lg bg-field px-3 py-2" key={r.damage_grade}>
          <dt className="flex items-center gap-2 text-fg-muted"><span aria-hidden data-grade={r.damage_grade} className="block-2 inline-2 rounded-full" />{t(r.damage_grade)}</dt>
          <dd className="font-semibold tabular-nums"><bdi dir="ltr">{share.format(Number(r.ratio_low))} – {share.format(Number(r.ratio_high))}</bdi></dd>
        </div>)}
      </dl>
    </div>
    <div className="grid min-inline-0 gap-2">
      <h4>{t("ratePerMetre")} · <bdi>{row.currency}</bdi></h4>
      {!uses.length ? <p className="text-sm text-fg-muted">{t("noRecords")}</p> :
        <div role="region" tabIndex={0} aria-label={t("ratePerMetre")} className="overflow-auto rounded-lg border border-border">
          <table className="inline-full">
            <thead className="text-fg-muted"><tr>
              <th scope="col">{t("buildingUse")}</th>
              {materials.map(kind => <th scope="col" key={kind}>{t(kind)}</th>)}
            </tr></thead>
            <tbody>{uses.map(use => <tr key={use} className="border-bs border-border hover:bg-field">
              <th scope="row" className="font-medium">{t(use === "RESIDENTIAL" ? "buildingHome" : use)}</th>
              {materials.map(kind => {
                const found = row.unit_rates.find(r => r.occupancy === use && r.construction === kind);
                return <td key={kind} className="whitespace-nowrap tabular-nums"><bdi dir="ltr">
                  {found ? money.format(Number(found.cost_per_m2_low)) + " – " + money.format(Number(found.cost_per_m2_high)) : "—"}</bdi></td>;
              })}
            </tr>)}</tbody>
          </table>
        </div>}
    </div>
  </div>;
}

function Detail({ api, locale, id }: Props & { id: string }) {
  const query = api.useDetail(id);
  const row = query.isSuccess && query.isFetchedAfterMount && query.data;
  return <Results held={query.isSuccess && !query.isFetchedAfterMount} query={query} locale={locale} pending={<PriceGhost locale={locale} />}>
    {row && <>
      <PriceTable row={row} locale={locale} />
      {!query.isFetching && <div key={query.dataUpdatedAt} data-toolbar="" className="flex flex-wrap gap-2">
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
    <Results held={query.isSuccess && !query.isFetchedAfterMount} query={query} locale={locale} empty={rows?.length === 0} pending={<PricesWait locale={locale} />}>
      {rows?.map(row => <RecordRow key={row.id} icon={Calculator} label={row.name}
        expanded={id === row.id} toggle={() => { select(id === row.id ? undefined : row.id); }}>
        {id === row.id && <Detail api={api} locale={locale} id={id} />}
      </RecordRow>)}
    </Results>
  </>;
}
