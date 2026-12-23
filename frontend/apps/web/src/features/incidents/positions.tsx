import { Clock3, X } from "lucide-react";
import { Area } from "./area";
import { useEffect, useState } from "react";
import { positions, type LatestPosition, type Positions, type PositionSample } from "@rescuevision/api";
import { Bone, times, Action } from "@rescuevision/ui";
import { fill, Heading, Results } from "../common";
import { type Locale, type Props } from "./manage";
import { Known, Lines, slip } from "../ghosts";
import { DetailWait } from "./shelf-ghosts";

interface Range { user_id: string; from: string; to: string }
interface Panel { api: Positions; locale: Locale }

function Fix({ row, locale }: { row: LatestPosition | PositionSample; locale: Locale }) {
  const number = (value: number) => value.toLocaleString(locale.locale, { maximumFractionDigits: 5 });
  const place = fill(locale.t("sosPlace"), {
    lat: number(row.geom.lat), lon: number(row.geom.lon), error: number(row.accuracy_m),
  });
  return <>
    <p>{place}</p>
    <time dateTime={row.recorded_at}>{new Date(row.recorded_at).toLocaleString(locale.locale)}</time>
  </>;
}

function History({ api, locale, range }: Panel & { range: Range }) {
  const query = api.useHistory(range);
  const rows = query.data?.pages.flatMap(page => page.items);
  const title = fill(locale.t("positionInterval"), {
    start: new Date(range.from).toLocaleString(locale.locale), end: new Date(range.to).toLocaleString(locale.locale),
  });
  return <section className="grid min-inline-0 gap-3 border-bs border-border pbs-4" aria-label={locale.t("positionHistory")}>
    <h4 className="font-semibold">{title}</h4>
    <Results locale={locale} query={query} empty={!rows?.length} pending={<DetailWait lines={["lg", "md", "lg", "md"]} />}>
      <ol className="grid gap-2">{rows?.map(row => <li key={row.id}><Fix row={row} locale={locale} /></li>)}</ol>
    </Results>
  </section>;
}

function Latest({ api, locale, bbox }: Panel & { bbox: string }) {
  const { t } = locale;
  const [range, select] = useState<Range>();
  const query = api.useLatest(bbox);
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => { tick(Date.now()); }, 10000);
    return () => { clearInterval(timer); };
  }, []);
  const rows = query.data?.pages.flatMap(page => page.items);
  function history(user_id: string) {
    const end = Date.now();
    select({ user_id, from: new Date(end - 3600000).toISOString(), to: new Date(end).toISOString() });
  }
  return <Results locale={locale} query={query} empty={!rows?.length} pending={times(3, index => <article key={index} className={slip}><span className="font-mono text-sm"><Bone size="xl" /></span><Lines sizes={["lg", "md"]} /><Known icon={Clock3} label={locale.t("positionHistory")} /></article>)}>
    {rows?.map(row => <article className="grid gap-2 rounded-lg bg-surface-raised p-3" key={row.user_id}>
      <bdi className="wrap-anywhere font-mono text-sm">{row.user_id}</bdi>
      {(row.is_stale || row.age_seconds * 1000 + Math.max(0, now - row.receivedAt) > 300000) && <strong className="text-severity-high">{t("positionOld")}</strong>}
      <Fix row={row} locale={locale} />
      {range?.user_id === row.user_id ? <>
        <Action icon={X} variant="secondary" label={t("positionClose")} onPress={() => { select(undefined); }} />
        <History api={api} locale={locale} range={range} />
      </> : <Action icon={Clock3} variant="secondary" label={t("positionHistory")} onPress={() => { history(row.user_id); }} />}
    </article>)}
  </Results>;
}

export function PositionPanel({ client, scope, user, locale, incident }: Props & { incident: string }) {
  const { t } = locale;
  const [api] = useState(() => positions(client, scope, incident));
  const [bbox, apply] = useState<string>();
  if (!user.permissions.includes("incident.view")) return null;
  return <section className="grid min-inline-0 gap-3 border-bs border-border pbs-4" aria-label={t("positionLatest")}>
    <Heading title={t("positionLatest")}><Area locale={locale} label={t("positionArea")} apply={apply} /></Heading>
    {bbox && <>
      <bdi>{bbox}</bdi>
      <Latest api={api} locale={locale} bbox={bbox} key={bbox} />
    </>}
  </section>;
}
