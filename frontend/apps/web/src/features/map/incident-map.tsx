import { lazy, Suspense, useMemo, useState } from "react";
import { useSearch } from "@tanstack/react-router";
import { zones, type Gateway, type Layout, type Profile } from "@rescuevision/api";
import type { language } from "@rescuevision/i18n";
import { Action } from "@rescuevision/ui";
import { Results } from "../common";
import { incidentSearch } from "../incidents/search";
import { webgl } from "./canvas";
import { collection } from "./features";

type Locale = ReturnType<typeof language>;
interface Props { client: Gateway; user: Profile; locale: Locale; layers: Layout["layers"] }
const Canvas = lazy(() => import("./canvas"));

function Zones({ client, user, locale, incident }: Omit<Props, "layers"> & { incident: string }) {
  const { t } = locale;
  const [api] = useState(() => zones(client, { channel: "web", actor: user.id, agency: user.agency?.id }, incident));
  const [selected, select] = useState<string>();
  const [drawn] = useState(webgl);
  const query = api.useZones();
  const rows = useMemo(() => query.data?.pages.flatMap(page => page.items) ?? [], [query.data]);
  const data = useMemo(() => collection(rows), [rows]);
  const label = t("incidentMap") + " · " + t("zones");
  return <>
    {drawn ? <Suspense fallback={<p role="status">{t("loading")}</p>}>
      <Canvas data={data} selected={selected} select={select} locale={locale} label={label} />
    </Suspense> : <p role="status">{t("mapUnavailable")}</p>}
    <Results locale={locale} query={query} empty={rows.length === 0}>
      <ul className="grid gap-2" aria-label={t("zones")}>
        {rows.map(zone => <li key={zone.id} className="grid gap-1">
          <Action variant={selected === zone.id ? "primary" : "secondary"} label={zone.name}
            onPress={() => { select(zone.id); }} />
          {selected === zone.id && <p className="text-sm text-fg-muted">{t(zone.zone_type)}</p>}
        </li>)}
      </ul>
    </Results>
  </>;
}

// w2 incident map: preset layers that have a map source, drawn with an equivalent list (W7, W8).
export function IncidentMap(props: Props) {
  const { t } = props.locale;
  const { incident } = useSearch({ strict: false, select: incidentSearch });
  if (!props.layers.includes("zones")) return <p role="status">{t("noMapLayers")}</p>;
  if (!incident) return <p role="status">{t("chooseIncidentForMap")}</p>;
  return <Zones key={incident} {...props} incident={incident} />;
}
