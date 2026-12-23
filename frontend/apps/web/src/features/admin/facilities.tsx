import { coordinates } from "@rescuevision/i18n";
import { RecordRow } from "../record";
import { Pencil, Plus, Building2 } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { facilityAdmin, useFacilities, type Facility, type Gateway, type Scope } from "@rescuevision/api";
import { Command, Invalid, type Input } from "@rescuevision/ui";
import { ascii, Results, text, useCommand, value, type AdminProps } from "../common";
import { FacilitiesWait, Resting } from "./ghosts";

type Props = Omit<AdminProps, "api"> & { client: Gateway };
const kinds = ["HOSPITAL", "FIELD_HOSPITAL", "SHELTER", "FIRE_STATION", "POLICE_STATION"] as const;
const number = z.string().trim().transform(v => ascii(v).replace("٫", "."));
const coord = (limit: number) => number.pipe(z.string().regex(/^-?\d+(?:\.\d+)?$/)).transform(Number)
  .pipe(z.number().min(-limit).max(limit));
const capacity = number.pipe(z.string().regex(/^\d*$/)).transform(v => v === "" ? undefined : Number(v))
  .pipe(z.int().min(0).max(10000000).optional());

function Editor({ locale, api, row }: Pick<Props, "locale"> & { api: ReturnType<typeof facilityAdmin>; row?: Facility }) {
  const { t } = locale;
  const command = useCommand({ locale, api });
  const inputs: Input[] = [text("name", t("name"), row?.name, 160)];
  if (!row) inputs.push({ key: "facility_type", label: t("facilityType"), limit: 20, schema: z.enum(kinds),
    choices: kinds.map(code => ({ value: code, label: t(code) })) });
  inputs.push({ key: "lat", label: t("latitude"), initial: String(row?.geom.lat ?? ""), limit: 24, schema: coord(90) },
    { key: "lon", label: t("longitude"), initial: String(row?.geom.lon ?? ""), limit: 24, schema: coord(180) },
    { key: "capacity_total", label: t("capacityTotal"), initial: String(row?.capacity_total ?? ""), limit: 8, schema: capacity },
    { key: "capacity_available", label: t("capacityAvailable"), initial: String(row?.capacity_available ?? ""), limit: 8, schema: capacity });
  return <Command icon={row ? Pencil : Plus} compact={Boolean(row)} {...command} label={t(row ? "editFacility" : "addFacility")} inputs={inputs} run={async values => {
    const name = value(values, "name");
    const geom = { lat: coord(90).parse(values.lat), lon: coord(180).parse(values.lon) };
    const total = capacity.parse(values.capacity_total) ?? row?.capacity_total;
    const available = capacity.parse(values.capacity_available) ?? row?.capacity_available;
    if (typeof total === "number" && typeof available === "number" && available > total) {
      throw new Invalid({ capacity_available: t("errors.facility_capacity_invalid") });
    }
    const changes = { ...(total !== row?.capacity_total && { capacity_total: total }),
      ...(available !== row?.capacity_available && { capacity_available: available }) };
    if (row) {
      const patch = { ...changes, ...(name !== row.name && { name }),
        ...(geom.lat !== row.geom.lat || geom.lon !== row.geom.lon ? { geom } : {}) };
      if (!Object.keys(patch).length) throw new Invalid({ name: t("unchangedAdmin") });
      await api.edit(row.id, patch);
    } else await api.add({ name, geom, facility_type: z.enum(kinds).parse(values.facility_type), ...changes });
    return t("done");
  }} />;
}

export default function Facilities({ client, user, locale }: Props) {
  const { t } = locale;
  const scope: Scope = { actor: user.id, channel: "web", agency: user.agency?.id };
  const api = facilityAdmin(client, scope);
  const query = useFacilities(client, scope);
  const rows = query.data?.pages.flatMap(page => page.items);
  const [selected, select] = useState<string>();
  const fresh = query.isSuccess && query.isFetchedAfterMount && !query.isFetching;
  const platform = user.role_code === "PLATFORM_ADMIN";
  return <>
    <p className="text-sm text-fg-muted">{t("capacityHint")}</p>
    {(platform || user.agency) && (fresh ? <Editor locale={locale} api={api} /> : query.isFetchedAfterMount && query.isSuccess && <Resting label={t("addFacility")} />)}
    <Results held={query.isSuccess && !query.isFetchedAfterMount} locale={locale} query={query} empty={!rows?.length} pending={<FacilitiesWait locale={locale} />}>
      {query.isFetchedAfterMount && rows?.map(row => <RecordRow key={row.id} icon={Building2} label={row.name}
        meta={t(row.facility_type)}
        expanded={selected === row.id} toggle={() => { select(selected === row.id ? undefined : row.id); }}>
        {selected === row.id && <>
          <bdi className="font-mono text-sm text-fg-muted">{coordinates(locale, row.geom)}</bdi>
          <dl className="grid gap-3 tabular-nums @sm:grid-cols-2">
            {row.capacity_total !== null && <div><dt className="text-sm text-fg-muted">{t("capacityTotal")}</dt>
              <dd className="text-xl font-semibold">{row.capacity_total.toLocaleString(locale.locale)}</dd></div>}
            {row.capacity_available !== null && <div><dt className="text-sm text-fg-muted">{t("capacityAvailable")}</dt>
              <dd className="text-xl font-semibold">{row.capacity_available.toLocaleString(locale.locale)}</dd></div>}
          </dl>
          {fresh && (platform || row.agency_id === user.agency?.id) && <Editor locale={locale} api={api} row={row} />}
        </>}
      </RecordRow>)}
    </Results>
  </>;
}
