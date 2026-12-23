import { Download, ImageIcon, X, ZoomIn, ZoomOut } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { storageOrigin, type components } from "@rescuevision/api";
import type { Evidence } from "@rescuevision/api/src/imagery";
import { Action, Skeleton } from "@rescuevision/ui";
import { describe } from "../common";
import { download } from "./download";
import type { Locale } from "./manage";
import { PictureGhost } from "../ghosts";

interface Props { api: Pick<Evidence, "original">; locale: Locale; row: components["schemas"]["DetectionDetail"] | components["schemas"]["BuildingImage"] }
type Original = Awaited<ReturnType<Evidence["original"]>>;
type Shown = Original & { preview?: Blob };
async function drawable(image: Original, signal: AbortSignal): Promise<Shown> {
  if (image.mime !== "image/tiff") return { ...image, preview: image.blob };
  try {
    const { previewTiff } = await import("./mosaic-data");
    return { ...image, preview: await previewTiff(image.blob, image.width, image.height, signal) };
  } catch (error) {
    signal.throwIfAborted();
    console.warn(error instanceof Error ? error.message : "Unsupported image");
    return image;
  }
}
export function Original({ api, locale, row }: Props) {
  const { t } = locale;
  const storage = storageOrigin(import.meta.env.VITE_STORAGE_ORIGIN as unknown);
  const [image, show] = useState<Shown>();
  const [busy, wait] = useState(false);
  const [error, fail] = useState<string>();
  const current = useRef<AbortController | null>(null);
  useEffect(() => () => { current.current?.abort(); }, []);
  function read() {
    if (current.current || !storage) return;
    const controller = new AbortController();
    current.current = controller;
    fail(undefined);
    wait(true);
    api.original(storage, row, controller.signal).then(image => drawable(image, controller.signal)).then(result => {
      if (!controller.signal.aborted) show(result);
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) fail(describe(locale, cause).message);
    }).finally(() => { current.current = null; wait(false); });
  }
  if (!storage) return <p>{t("uploadOrigin")}</p>;
  return <>
    {error && <p role="alert">{error}</p>}
    {busy && !image && !error && <Skeleton label={t("loading")}><PictureGhost /></Skeleton>}
    {image ? <>
      <Action icon={X} compact label={t("intakePhotoClose")} onPress={() => { show(undefined); }} />
      {image.preview ? <Overlay row={row} locale={locale} preview={image.preview} width={image.width} height={image.height} /> :
        <p role="status">{t("originalPreview")}</p>}
      <Action icon={Download} label={t("detectionDownload")} onPress={() => {
        const suffix = image.mime === "image/png" ? ".png" : image.mime === "image/jpeg" ? ".jpg" : ".tif";
        download(image.blob, row.image_id + suffix);
      }} />
    </> : <Action icon={ImageIcon} variant="secondary" disabled={busy} label={t("detectionOriginal")} onPress={read} />}
  </>;
}

function Overlay({ locale, row, preview, width, height }: Omit<Props, "api"> & Pick<Shown, "width" | "height"> & { preview: Blob }) {
  const [zoom, toggle] = useState(false);
  const element = useRef<SVGImageElement>(null);
  const [failed, fail] = useState(false);
  useEffect(() => {
    const local = URL.createObjectURL(preview);
    element.current?.setAttribute("href", local);
    return () => { URL.revokeObjectURL(local); };
  }, [preview]);
  if (failed) return <p role="alert">{locale.t("errors.unknown")}</p>;
  const detection = "bbox_x" in row ? row : undefined;
  const box = zoom && detection ? [detection.bbox_x, detection.bbox_y, detection.bbox_w, detection.bbox_h] :
    [0, 0, width, height];
  const label = "phase" in row ? row.phase : zoom ? "detectionCrop" : "detectionOverlay";
  return <>
    {detection && <Action icon={zoom ? ZoomOut : ZoomIn} variant="secondary" label={locale.t(zoom ? "detectionFull" : "detectionZoom")}
      onPress={() => { toggle(!zoom); }} />}
    <svg role="img" aria-label={locale.t(label)} viewBox={box.join(" ")} className="max-block-96 inline-full overflow-hidden md:max-block-144 xl:max-block-176">
      <image ref={element} width={width} height={height} onError={() => { fail(true); }} />
      {detection && <rect x={detection.bbox_x} y={detection.bbox_y} width={detection.bbox_w} height={detection.bbox_h}
        vectorEffect="non-scaling-stroke" className="fill-none stroke-accent stroke-2" />}
    </svg>
  </>;
}
