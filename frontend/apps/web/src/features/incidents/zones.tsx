import { useState } from "react";
import { z } from "zod";
import { lifecycle, zones, type Zones as Api } from "@rescuevision/api";
import { Command, Invalid, type Input } from "@rescuevision/ui";
import { ascii, Results, text, useCommand, value } from "../common";
import { degrees, edges, pick, ring, type Detail, type Locale, type Props } from "./manage";

type Zone = Awaited<ReturnType<Api["create"]>>;
const kinds = ["SECTOR", "STAGING_AREA", "SAFE_ZONE", "EVACUATION_POINT", "NO_ENTRY"] as const;

function point(t: Locale["t"], values: Record<string, string>): [number, number] {
  const lat = Number(ascii(values.lat));
  const lon = Number(ascii(values.lon));
  const wrong: Record<string, string> = {};
  if (!(lat >= -90 && lat <= 90)) wrong.lat = t("errors.invalid_geometry");
  if (!(lon >= -180 && lon <= 180)) wrong.lon = t("errors.invalid_geometry");
  if (Object.keys(wrong).length) throw new Invalid(wrong);
  return [lon, lat];
}

function place(locale: Locale, zone: Zone) {
  const [lon, lat] = zone.geom.type === "Point" ? zone.geom.coordinates : [];
  if (lon === undefined || lat === undefined) return locale.t("zoneArea");
  const format = (degree: number) => degree.toLocaleString(locale.locale, { maximumFractionDigits: 5 });
  return locale.t("zonePoint").replace("{lat}", format(lat)).replace("{lon}", format(lon));
}

export function Zones(props: Props & { item: Detail }) {
  const { client, scope, user, locale, item } = props;
  const { t } = locale;
  const [api] = useState(() => zones(client, scope, item.id));
  const [changes] = useState(() => lifecycle(client, scope));
  const command = useCommand({ api: changes, locale });
  const query = api.useZones();
  const rows = query.data?.pages.flatMap(page => page.items);
  const writer = !item.is_historical && item.status !== "CLOSED" && item.participation_status === "ACTIVE" &&
    user.permissions.includes("mission.create");
  const named = (zone?: Zone): Input[] =>
    [text("name", t("name"), zone?.name, 120), pick(t, "zone_type", t("zoneType"), kinds, zone?.zone_type)];
  const basics = (values: Record<string, string>) => ({ name: value(values, "name"), zone_type: z.enum(kinds).parse(values.zone_type) });
  return <section className="grid gap-2" aria-label={t("zones")}>
    <h3 className="text-xl">{t("zones")}</h3>
    {writer && <>
      <Command {...command} label={t("addPointZone")} inputs={[...named(),
        { key: "lat", label: t("latitude"), limit: 12, schema: degrees }, { key: "lon", label: t("longitude"), limit: 12, schema: degrees }]}
        run={async values => {
          await api.create({ ...basics(values), geom: { type: "Point", coordinates: point(t, values) } });
          return t("done");
        }} />
      <Command {...command} label={t("addAreaZone")} inputs={[...named(), ...edges(t)]} run={async values => {
        await api.create({ ...basics(values), geom: { type: "Polygon", coordinates: [ring(t, values)] } });
        return t("done");
      }} />
    </>}
    <Results locale={locale} query={query} empty={!rows?.length}>
      {rows?.map(row => <article key={row.id} className="grid gap-2 rounded-lg bg-surface-raised p-3">
        <bdi className="font-semibold">{row.name}</bdi>
        <p className="text-sm text-fg-muted">{t(row.zone_type)} · {place(locale, row)}</p>
        {writer && <>
          <Command {...command} label={t("editZone")} inputs={named(row)} run={async values => {
            await api.edit(row.id, basics(values));
            return t("done");
          }} />
          <Command {...command} label={t("deleteZone")} run={async () => {
            await api.remove(row.id);
            return t("done");
          }} />
        </>}
      </article>)}
    </Results>
  </section>;
}
