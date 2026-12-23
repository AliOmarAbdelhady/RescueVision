import { localizedNumber } from "@rescuevision/i18n";
import { Box, Download, Expand, FileImage, Layers2, X } from "lucide-react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { storageOrigin } from "@rescuevision/api";
import { rasters } from "@rescuevision/api/src/imagery";
import { Bone, Skeleton, Action, RecoveryBoundary } from "@rescuevision/ui";
import { describe, Results } from "../common";
import { Area } from "./area";
import { download } from "./download";
import type { Locale, Props } from "./manage";
import { SlipGhost, ModelGhost, PictureGhost } from "../ghosts";

const Mosaic = lazy(() => import("./mosaic"));
const Mesh = lazy(() => import("./mesh"));
const isMask = (product: string) => product.endsWith("_MASK");

interface FileProps {
  locale: Locale; api: ReturnType<typeof rasters>; id: string; cursor?: string; product: string;
}
function File({ locale, api, id, cursor, product }: FileProps) {
  const mesh = product === "MESH_3D_TILES";
  const { t } = locale;
  const origin = storageOrigin(import.meta.env.VITE_STORAGE_ORIGIN as unknown);
  const [error, fail] = useState<string>();
  const [preview, toggle] = useState(false);
  const [source] = useState(() => (signal: AbortSignal) => api.preview(origin ?? "", id, cursor, mesh ? "MESH_3D_TILES" : "ORTHOMOSAIC", signal));
  const [busy, wait] = useState(false);
  const running = useRef<AbortController | null>(null);
  useEffect(() => () => { running.current?.abort(); }, []);
  if (!origin) return <p>{t("uploadOrigin")}</p>;
  function start() {
    if (!origin || running.current) return;
    const controller = new AbortController();
    running.current = controller;
    fail(undefined);
    wait(true);
    api.download(origin, id, cursor, controller.signal).then(blob => {
      if (!controller.signal.aborted) download(blob, id + (mesh ? ".zip" : ".tif"));
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) fail(describe(locale, cause).message);
    }).finally(() => { running.current = null; wait(false); });
  }
  return <>
    <Action icon={Download} label={t(busy ? "loading" : "rasterDownload")} disabled={busy} onPress={start} />
    {(mesh || product === "ORTHOMOSAIC") && origin === window.location.origin && <>
      <Action icon={preview ? X : mesh ? Box : Layers2} label={t(mesh ? preview ? "meshClose" : "meshTitle" : preview ? "mosaicClose" : "mosaicTitle")} variant="secondary" onPress={() => { toggle(!preview); }} />
      {preview && <RecoveryBoundary locale={locale}>
        <Suspense fallback={<Skeleton label={t("loading")}>{mesh ? <ModelGhost /> : <PictureGhost />}</Skeleton>}>
          {mesh ? <Mesh locale={locale} open={source} /> : <Mosaic locale={locale} open={source} />}
        </Suspense>
      </RecoveryBoundary>}
    </>}
    {error && <p role="alert">{error}</p>}
  </>;
}

export function Rasters({ client, scope, incident, locale }: Omit<Props, "user"> & { incident: string }) {
  const { t } = locale;
  const [area, apply] = useState<string>();
  const [selected, select] = useState<string>();
  const api = rasters(client, scope, incident, area);
  const query = api.useList();
  const data = query.isSuccess && query.isFetchedAfterMount && query.data;
  function change(next?: string) { select(undefined); apply(next); }
  return <>
    <Area locale={locale} label={t("rasterArea")} apply={change} />
    {area && <><bdi>{area}</bdi><Action icon={Expand} label={t("exportWhole")} onPress={() => { change(); }} /></>}
    <Results held={query.isSuccess && !query.isFetchedAfterMount} query={query} locale={locale} empty={data && !data.pages.some(page => page.items.length)} pending={<SlipGhost icon={FileImage}><p><Bone size="xl" /></p></SlipGhost>}>
      {data && data.pages.map((page, i) => page.items.map(row =>
        <article key={row.id} className="grid min-inline-0 gap-2 rounded-lg bg-surface-raised p-3">
          <Action icon={FileImage} label={row.id} variant="secondary" onPress={() => { select(selected === row.id ? undefined : row.id); }} />
          <p>{t(row.product_type)} · {new Date(row.created_at).toLocaleString(locale.locale)}</p>
          {selected === row.id && <>
            <bdi>{row.session_id}</bdi>
            {row.resolution_m !== null && <p>{t("rasterResolution")} · {localizedNumber(locale, row.resolution_m)}</p>}
            {isMask(row.product_type) && (row.provenance ?
              <dl className="wrap-anywhere">
                <dt>{t("maskRun")}</dt><dd><bdi>{row.provenance.run_id}</bdi></dd>
                <dt>{t("maskSource")}</dt><dd><bdi>{row.provenance.source_raster_id}</bdi></dd>
                <dt>{t("modelTask")}</dt><dd>{t(row.provenance.task)}</dd>
                <dt>{t("modelVersion")}</dt><dd><bdi>{row.provenance.model_name} · {row.provenance.model_version}</bdi></dd>
                <dt>{t("modelDigest")}</dt><dd><bdi>{row.provenance.model_digest}</bdi></dd>
              </dl> : <p>{t("maskMissing")}</p>)}
            {row.available ? query.fetchStatus === "idle" && <File api={api} locale={locale} id={row.id} cursor={data.pages[i - 1]?.next_cursor ?? undefined} product={row.product_type} /> :
              <p>{t("rasterUnavailable")}</p>}
          </>}
        </article>))}
    </Results>
  </>;
}
