import { Skeleton } from "@rescuevision/ui";
import { useEffect, useRef, useState } from "react";
import type { CanvasSourceSpecification } from "maplibre-gl";
import { ApiError } from "@rescuevision/api";
import { describe } from "../common";
import Canvas, { webgl } from "../map/canvas";
import { areaFeatures } from "../map/features";
import type { Locale } from "./manage";
import { decodeMosaic } from "./mosaic-data";
import type { Source } from "./tiles";
import { PictureGhost } from "../ghosts";

export default function Mosaic({ locale, open }: { locale: Locale; open: (signal: AbortSignal) => Promise<Source> }) {
  const note = useRef<HTMLParagraphElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [error, fail] = useState<string>();
  const [ready, show] = useState<{ mosaic?: CanvasSourceSpecification }>();
  const { t } = locale;
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function start() {
      const { w, h, data, coordinates } = await decodeMosaic(await open(signal), signal);
      signal.throwIfAborted();
      const element = canvas.current;
      const context = element?.getContext("2d");
      if (!context || !element) throw new Error("Missing canvas");
      element.width = w;
      element.height = h;
      context.putImageData(new ImageData(data, w, h), 0, 0);
      show(coordinates && webgl() ? { mosaic: { type: "canvas", canvas: element, coordinates, animate: false } } : {});
    }
    start().catch((cause: unknown) => {
      if (!signal.aborted) fail(cause instanceof ApiError ? describe(locale, cause).message : t("mosaicUnavailable"));
    });
    return () => { controller.abort(); };
  }, [open, locale, t]);
  const mosaic = ready?.mosaic;
  const edge = mosaic && areaFeatures([{ id: "outline", geom: { type: "LineString", coordinates: [...mosaic.coordinates, mosaic.coordinates[0]] } }]);
  if (error) return <p role="alert">{error}</p>;
  return <>
    {ready ? <p tabIndex={-1} ref={note}>{t(mosaic ? "mosaicNote" : "mosaicOnly")}</p> : <Skeleton label={t("loading")}><PictureGhost /></Skeleton>}
    <canvas hidden={!ready || Boolean(mosaic)} ref={canvas} className="max-inline-full" role="img" aria-label={t("mosaicTitle")} />
    {mosaic && edge && <Canvas mosaic={mosaic} data={edge} locale={locale} label={t("mosaicTitle")}
      select={() => { note.current?.focus(); }} />}
  </>;
}
