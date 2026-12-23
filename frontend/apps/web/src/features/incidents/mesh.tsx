import { ChevronLeft, ChevronRight, RotateCw, ZoomIn, ZoomOut } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Skeleton, Action, Scene } from "@rescuevision/ui";
import { ApiError } from "@rescuevision/api";
import { describe, fill } from "../common";
import type { Locale } from "./manage";
import { selectedTile, type Source } from "./tiles";
import { drawTile } from "./mesh-render";
import { modelBox } from "../ghosts";

interface Props { locale: Locale; open: (signal: AbortSignal) => Promise<Source> }
type Viewer = Awaited<ReturnType<typeof drawTile>>;

function Tile({ locale, open, index, select }: Props & { index: number; select: (index: number) => void }) {
  const { t } = locale;
  const canvas = useRef<HTMLCanvasElement>(null);
  const [error, fail] = useState<string>();
  const [ready, show] = useState<{ viewer: Viewer; name: string; count: number }>();
  useEffect(() => {
    const host = canvas.current;
    if (!host) return;
    let viewer: Viewer | undefined;
    const controller = new AbortController();
    const { signal } = controller;
    async function start(element: HTMLCanvasElement) {
      const source = await open(signal);
      const tile = await selectedTile(source, index, signal);
      signal.throwIfAborted();
      viewer = await drawTile(element, tile.bytes, signal);
      if (signal.aborted) viewer.dispose();
      else show({ viewer, name: tile.name, count: tile.count });
    }
    const lost = () => { controller.abort(); viewer?.dispose(); viewer = undefined; fail(t("meshUnavailable")); };
    host.addEventListener("webglcontextlost", lost);
    start(host).catch((cause: unknown) => {
      if (!signal.aborted) fail(cause instanceof ApiError ? describe(locale, cause).message : t("meshUnavailable"));
    });
    return () => { host.removeEventListener("webglcontextlost", lost); controller.abort(); viewer?.dispose(); };
  }, [open, index, t, locale]);
  if (error) return <p role="alert">{error}</p>;
  return <>
    <div className="relative">
      {!ready && <Skeleton fill label={t("loading")}><Scene kind="model" /></Skeleton>}
    <canvas ref={canvas} className={modelBox} role="img" aria-label={t("meshTitle")} />
    </div>
    {ready && <>
      <p>{fill(t("meshPart"), { index: (index + 1).toLocaleString(locale.locale), count: ready.count.toLocaleString(locale.locale) })} · <bdi>{ready.name}</bdi></p>
      <div className="flex flex-wrap gap-2">
        <Action icon={RotateCw} compact label={t("meshRotate")} onPress={ready.viewer.rotate} />
        <Action icon={ZoomIn} compact label={t("meshCloser")} onPress={() => { ready.viewer.zoom(0.8); }} />
        <Action icon={ZoomOut} compact label={t("meshFarther")} onPress={() => { ready.viewer.zoom(1.25); }} />
        {index > 0 && <Action icon={ChevronLeft} label={t("meshPrevious")} onPress={() => { select(index - 1); }} />}
        {index + 1 < ready.count && <Action icon={ChevronRight} label={t("meshNext")} onPress={() => { select(index + 1); }} />}
      </div>
    </>}
  </>;
}

export default function Mesh(props: Props) {
  const [index, select] = useState(0);
  return <>
    <p>{props.locale.t("meshScope")}</p>
    <Tile key={index} {...props} index={index} select={select} />
  </>;
}
