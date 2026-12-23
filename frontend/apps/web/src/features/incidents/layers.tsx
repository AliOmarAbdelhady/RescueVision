import { Download, Expand, Layers2 } from "lucide-react";
import { download } from "./download";
import { Rasters } from "./rasters";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { z } from "zod";
import { layers, mapProducts } from "@rescuevision/api/src/imagery";
import { Skeleton, Action, Command, RecoveryBoundary } from "@rescuevision/ui";
import { describe, Results } from "../common";
import { Area } from "./area";
import { pick, type Props } from "./manage";
import { LayersWait } from "./shelf-ghosts";
import { MapGhost } from "../ghosts";

const Overlay = lazy(() => import("./overlay"));

type Api = ReturnType<typeof mapProducts>;
function Export({ api, locale, names }: Pick<Props, "locale"> & { api: Api; names: (typeof layers[number])[] }) {
  const { t } = locale;
  const [area, apply] = useState<string>();
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => { active.current?.abort(); }, [area]);
  return <>
    <p>{t("exportNotice")}</p>
    <Area locale={locale} label={t("positionArea")} apply={apply} />
    {area && <><bdi>{area}</bdi><Action icon={Expand} label={t("exportWhole")} onPress={() => { apply(undefined); }} /></>}
    {area && <div><RecoveryBoundary locale={locale}>
      <Suspense fallback={<Skeleton label={t("loading")}><MapGhost /></Skeleton>}>
        <Overlay key={area} api={api} locale={locale} names={names} area={area} />
      </Suspense>
    </RecoveryBoundary></div>}
    <Command icon={Download} key={area} locale={locale} label={t("exportLayer")} inputs={[pick(t, "layer", t("exportLayerName"), names)]}
      describe={cause => describe(locale, cause)} after={() => Promise.resolve()} run={async input => {
        const name = z.enum(layers).parse(input.layer);
        const controller = new AbortController();
        active.current = controller;
        const blob = await api.exportLayer(name, area, controller.signal);
        controller.signal.throwIfAborted();
        download(blob, name + ".geojson");
        return t("done");
      }} />
  </>;
}

export default function Layers({ client, scope, incident, locale }: Omit<Props, "user"> & { incident: string }) {
  const { t } = locale;
  const [open, toggle] = useState(false);
  const api = mapProducts(client, scope, incident);
  const query = api.useLayers();
  const data = query.isSuccess && query.isFetchedAfterMount && query.data;
  const names = layers.filter(name => data && data.layers.some(row => row.layer === name && row.count > 0));
  return <Results held={query.isSuccess && !query.isFetchedAfterMount} query={query} locale={locale} pending={<LayersWait locale={locale} />}>
    {data && <>
      {data.ai_unavailable && <p role="status">{t("mapAiUnavailable")}</p>}
      {!data.layers.length && <p>{t("noRecords")}</p>}
      <div className="grid grid-cols-2 gap-2 text-sm @2xl:grid-cols-4 empty:hidden">{data.layers.map(row => <p key={row.layer} className="grid content-start gap-1 rounded-lg bg-field px-3 py-2 font-medium tabular-nums">{t(row.layer)} · {row.count.toLocaleString(locale.locale)}
        {row.updated_at && <time className="text-xs font-normal text-fg-muted" dateTime={row.updated_at}>{new Date(row.updated_at).toLocaleString(locale.locale)}</time>}
      </p>)}</div>
      <div data-toolbar="" className="flex min-inline-0 flex-wrap items-center gap-2 empty:hidden">
        {data.layers.some(row => row.layer === "rasters") && <>
          <Action icon={Layers2} expanded={open} label={t("rasters")} variant="secondary" onPress={() => { toggle(!open); }} />
          {open && <div><Rasters client={client} scope={scope} incident={incident} locale={locale} /></div>}
        </>}
        {names.length > 0 && <Export api={api} locale={locale} names={names} />}
      </div>
    </>}
  </Results>;
}
