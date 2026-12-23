import { MapPinned, Search, X } from "lucide-react";
import { useState } from "react";
import type { Captures } from "@rescuevision/api/src/imagery";
import { Bone, times, Action, RecoveryBoundary } from "@rescuevision/ui";
import { Results } from "../common";
import type { Locale } from "./manage";
import { Known } from "../ghosts";
import { DetailWait } from "./shelf-ghosts";

interface Props { api: Captures; locale: Locale; image: string; building?: boolean }
function Reference({ api, locale, id }: Omit<Props, "image"> & { id: string }) {
  const query = api.useReference(id);
  const row = query.isSuccess && query.isFetchedAfterMount ? query.data.pages[0] : undefined;
  return <Results held={query.isSuccess && !query.isFetchedAfterMount} locale={locale} query={query} pending={<DetailWait lines={["lg", "md", "md"]} />}>
    {row && (row.is_historical ? <>
      <h4><bdi>{row.code} · {row.name}</bdi></h4>
      <p>{locale.t(row.disaster_type)} · {locale.t(row.status)}</p>
      <time dateTime={row.started_at}>{new Date(row.started_at).toLocaleString(locale.locale)}</time>
    </> : <p role="alert">{locale.t("errors.unknown")}</p>)}
  </Results>;
}
function Matches({ api, locale, image, building }: Props) {
  const query = api.useSimilar(image, building);
  const [selected, choose] = useState<string>();
  const rows = query.isSuccess && query.isFetchedAfterMount ? query.data : undefined;
  return <Results held={query.isSuccess && !query.isFetchedAfterMount} locale={locale} query={query} empty={rows?.length === 0} pending={<><p>{locale.t("similarHelp")}</p>{times(3, index => <article key={index} className="grid gap-2"><p><Bone size="md" /></p><Known icon={MapPinned} name="xl" /></article>)}</>}>
    <p>{locale.t("similarHelp")}</p>
    {rows?.map(row => <article key={row.incident_id} className="grid gap-2">
      <p>{locale.t("similarScore")} · {row.similarity.toLocaleString(locale.locale, { maximumFractionDigits: 4 })}</p>
      <Action icon={MapPinned} label={row.incident_id} variant="secondary" onPress={() => { choose(row.incident_id); }} />
      {selected === row.incident_id && <Reference api={api} locale={locale} id={selected} />}
    </article>)}
  </Results>;
}
export function Similar(props: Props) {
  const [open, toggle] = useState(false);
  return <RecoveryBoundary locale={props.locale}>
    <Action icon={open ? X : Search} label={props.locale.t(open ? "similarClose" : props.building ? "similarBuilding" : "similarFind")} onPress={() => { toggle(!open); }} />
    {open && <Matches {...props} />}
  </RecoveryBoundary>;
}
