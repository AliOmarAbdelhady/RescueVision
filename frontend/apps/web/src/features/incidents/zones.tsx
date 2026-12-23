import { MapPinPlus, Pencil, Trash2, VectorSquare } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { lifecycle, zones, type Zones as Api } from "@rescuevision/api";
import { Command, type Input } from "@rescuevision/ui";
import { Heading, Results, text, useCommand, value } from "../common";
import { edges, pick, point, pointFields, ring, type Detail, type Locale, type Props } from "./manage";
import { ZonesWait } from "./ghosts";

type Zone = Awaited<ReturnType<Api["create"]>>;
const kinds = ["SECTOR", "STAGING_AREA", "SAFE_ZONE", "EVACUATION_POINT", "NO_ENTRY"] as const;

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
  return <section className="grid min-inline-0 gap-3 border-bs border-border pbs-4" aria-label={t("zones")}>
    <Heading title={t("zones")}>{writer && <>
      <Command icon={MapPinPlus} {...command} label={t("addPointZone")} inputs={[...named(), ...pointFields(t)]}
        run={async values => {
          await api.create({ ...basics(values), geom: { type: "Point", coordinates: point(t, values) } });
          return t("done");
        }} />
      <Command icon={VectorSquare} {...command} label={t("addAreaZone")} inputs={[...named(), ...edges(t)]} run={async values => {
        await api.create({ ...basics(values), geom: { type: "Polygon", coordinates: [ring(t, values)] } });
        return t("done");
      }} />
    </>}</Heading>
    <Results locale={locale} query={query} empty={!rows?.length} pending={<ZonesWait locale={locale} writer={writer} />}>
      {rows?.map(row => <article key={row.id} data-toolbar="" data-row="" className="flex flex-wrap items-center gap-2">
        <span className="me-auto font-semibold"><bdi>{row.name}</bdi></span>
        <p className="text-sm text-fg-muted">{t(row.zone_type)} · {place(locale, row)}</p>
        {writer && <>
          <Command icon={Pencil} {...command} label={t("editZone")} inputs={named(row)} run={async values => {
            await api.edit(row.id, basics(values));
            return t("done");
          }} />
          <Command icon={Trash2} destructive {...command} label={t("deleteZone")} run={async () => {
            await api.remove(row.id);
            return t("done");
          }} />
        </>}
      </article>)}
    </Results>
  </section>;
}
