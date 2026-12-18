import { useEffect, useRef, useState } from "react";
import { storageOrigin, type components } from "@rescuevision/api";
import type { Evidence } from "@rescuevision/api/src/imagery";
import { Action } from "@rescuevision/ui";
import { describe } from "../common";
import { download } from "./download";
import type { Locale } from "./manage";

interface Props { api: Pick<Evidence, "original">; locale: Locale; row: components["schemas"]["DetectionDetail"] | components["schemas"]["BuildingImage"] }
type ImageData = Awaited<ReturnType<Evidence["original"]>>;
export function Original({ api, locale, row }: Props) {
  const { t } = locale;
  const storage = storageOrigin(import.meta.env.VITE_STORAGE_ORIGIN as unknown);
  const [image, show] = useState<ImageData>();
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
    api.original(storage, row, controller.signal).then(result => {
      if (!controller.signal.aborted) show(result);
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) fail(describe(locale, cause).message);
    }).finally(() => { current.current = null; wait(false); });
  }
  if (!storage) return <p>{t("uploadOrigin")}</p>;
  return <>
    {error && <p role="alert">{error}</p>}
    {image ? <>
      <Action label={t("intakePhotoClose")} onPress={() => { show(undefined); }} />
      {image.mime !== "image/tiff" && <Overlay row={row} locale={locale} image={image} />}
      <Action label={t("detectionDownload")} onPress={() => {
        const suffix = image.mime === "image/png" ? ".png" : image.mime === "image/jpeg" ? ".jpg" : ".tif";
        download(image.blob, row.image_id + suffix);
      }} />
    </> : <Action variant="secondary" disabled={busy} label={t(busy ? "loading" : "detectionOriginal")} onPress={read} />}
  </>;
}

function Overlay({ locale, row, image }: Omit<Props, "api"> & { image: ImageData }) {
  const [zoom, toggle] = useState(false);
  const element = useRef<SVGImageElement>(null);
  const [failed, fail] = useState(false);
  useEffect(() => {
    const local = URL.createObjectURL(image.blob);
    element.current?.setAttribute("href", local);
    return () => { URL.revokeObjectURL(local); };
  }, [image]);
  if (failed) return <p role="alert">{locale.t("errors.unknown")}</p>;
  const detection = "bbox_x" in row ? row : undefined;
  const box = zoom && detection ? [detection.bbox_x, detection.bbox_y, detection.bbox_w, detection.bbox_h] :
    [0, 0, image.width, image.height];
  const label = "phase" in row ? row.phase : zoom ? "detectionCrop" : "detectionOverlay";
  return <>
    {detection && <Action variant="secondary" label={locale.t(zoom ? "detectionFull" : "detectionZoom")}
      onPress={() => { toggle(!zoom); }} />}
    <svg role="img" aria-label={locale.t(label)} viewBox={box.join(" ")} className="max-block-96 inline-full overflow-hidden md:max-block-144 xl:max-block-176">
      <image ref={element} width={image.width} height={image.height} onError={() => { fail(true); }} />
      {detection && <rect x={detection.bbox_x} y={detection.bbox_y} width={detection.bbox_w} height={detection.bbox_h}
        vectorEffect="non-scaling-stroke" className="fill-none stroke-accent stroke-2" />}
    </svg>
  </>;
}
