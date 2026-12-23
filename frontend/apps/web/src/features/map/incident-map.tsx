import { MapPin } from "lucide-react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { incidentSearch } from "../incidents/search";
import { useMemo, useState } from "react";
import { Overview } from "./overview";
import { zones, type useIncident, type Gateway, type Profile } from "@rescuevision/api";
import type { language } from "@rescuevision/i18n";
import { times, Action } from "@rescuevision/ui";
import { Results } from "../common";
import Canvas, { webgl } from "./canvas";
import { collection } from "./features";
import { Known, MapGhost, cycle } from "../ghosts";

type Locale = ReturnType<typeof language>;
interface Props { client: Gateway; user: Profile; locale: Locale; incident: string; area?: NonNullable<ReturnType<typeof useIncident>["data"]>["pages"][number]["area"] }

export function ZoneMap({ client, user, locale, incident, area }: Props) {
  const { t } = locale;
  const [api] = useState(() => zones(client, { channel: "web", actor: user.id, agency: user.agency?.id }, incident));
  const selection = useSearch({ strict: false, select: incidentSearch });
  const navigate = useNavigate();
  const [failed, fail] = useState(false);
  const selected = selection.zone;
  function select(zone: string | undefined) {
    fail(false);
    navigate({ to: "/", resetScroll: false, search: { ...selection, zone } }).catch(() => { fail(true); });
  }
  const [drawn] = useState(webgl);
  const query = api.useZones();
  const rows = useMemo(() => query.data?.pages.flatMap(page => page.items) ?? [], [query.data]);
  const data = useMemo(() => collection(rows), [rows]);
  const label = t("incidentMap") + " · " + t("zones");
  return <Results locale={locale} query={query} empty={!area && rows.length === 0} pending={<><MapGhost /><ul className="grid min-inline-0 gap-2 @xl:grid-cols-2 @4xl:grid-cols-3">{times(3, index => <li key={index} className="grid gap-1"><Known icon={MapPin} name={cycle(index)} /></li>)}</ul></>}>
    {failed && <p role="alert">{t("errors.unknown")}</p>}
    {area ? <Overview client={client} scope={{ channel: "web", actor: user.id, agency: user.agency?.id }} item={{ id: incident, area }} selected={selected} select={select} locale={locale} /> : drawn && data ?
      <Canvas data={data} selected={selected} select={select} locale={locale} label={label} />
      : <p role="status">{t("mapUnavailable")}</p>}
    <ul className="grid min-inline-0 gap-2 @xl:grid-cols-2 @4xl:grid-cols-3" aria-label={t("zones")}>
      {rows.map(zone => <li key={zone.id} className="grid gap-1">
        <Action icon={MapPin} pressed={selected === zone.id} variant={selected === zone.id ? "primary" : "secondary"} label={zone.name}
          onPress={() => { select(zone.id); }} />
        {selected === zone.id && <p className="text-sm text-fg-muted">{t(zone.zone_type)}</p>}
      </li>)}
    </ul>
  </Results>;
}
