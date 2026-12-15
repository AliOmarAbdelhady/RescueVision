import { useEffect, useState } from "react";
import { positions, viewport, type LatestPosition, type Positions, type PositionSample } from "@rescuevision/api";
import { Action, Command, Invalid } from "@rescuevision/ui";
import { ascii, describe, fill, Results } from "../common";
import { edges, type Locale, type Props } from "./manage";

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
  return <section className="grid gap-2" aria-label={locale.t("positionHistory")}>
    <h4 className="font-semibold">{title}</h4>
    <Results locale={locale} query={query} empty={!rows?.length}>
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
  const elapsed = Math.max(0, now - query.dataUpdatedAt);
  const rows = query.data?.pages.flatMap(page => page.items);
  function history(user_id: string) {
    const end = Date.now();
    select({ user_id, from: new Date(end - 3600000).toISOString(), to: new Date(end).toISOString() });
  }
  return <Results locale={locale} query={query} empty={!rows?.length}>
    {rows?.map(row => <article className="grid gap-2 rounded-lg bg-surface-raised p-3" key={row.user_id}>
      <bdi className="wrap-anywhere font-mono">{row.user_id}</bdi>
      {(row.is_stale || row.age_seconds * 1000 + elapsed > 300000) && <strong>{t("positionOld")}</strong>}
      <Fix row={row} locale={locale} />
      {range?.user_id === row.user_id ? <>
        <Action variant="secondary" label={t("positionClose")} onPress={() => { select(undefined); }} />
        <History api={api} locale={locale} range={range} />
      </> : <Action variant="secondary" label={t("positionHistory")} onPress={() => { history(row.user_id); }} />}
    </article>)}
  </Results>;
}

export function PositionPanel({ client, scope, user, locale, incident }: Props & { incident: string }) {
  const { t } = locale;
  const [api] = useState(() => positions(client, scope, incident));
  const [bbox, apply] = useState<string>();
  if (!user.permissions.includes("incident.view")) return null;
  const fields = edges(t);
  return <section className="grid gap-2" aria-label={t("positionLatest")}>
    <h3 className="text-xl">{t("positionLatest")}</h3>
    <Command locale={locale} label={t("positionArea")} inputs={fields} after={() => Promise.resolve()}
      describe={(error, keys) => describe(locale, error, keys)} run={values => {
        const box = viewport.safeParse(fields.map(field => ascii(values[field.key])).join(","));
        if (!box.success) throw new Invalid({ east: t("positionBounds") });
        apply(box.data);
        return Promise.resolve(t("done"));
      }} />
    {bbox && <>
      <bdi>{bbox}</bdi>
      <Latest api={api} locale={locale} bbox={bbox} key={bbox} />
    </>}
  </section>;
}
