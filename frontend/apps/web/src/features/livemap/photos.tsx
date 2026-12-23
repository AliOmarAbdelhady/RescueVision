import { Scene, Skeleton } from "@rescuevision/ui";
import { mapDuration } from "../map/layout";
import { useEffect, useRef, useState } from "react";
import { storageOrigin } from "@rescuevision/api";
import { board } from "@rescuevision/api/src/board";
import { rasters } from "@rescuevision/api/src/imagery";
import type { Props } from "../incidents/manage";
import { decodeMosaic } from "../incidents/mosaic-data";
import type { Surface } from "./stage";

export type View = "streets" | "before" | "after";
const names = ["before", "after"] as const;

function paint(map: Surface["map"], name: string, picture: Awaited<ReturnType<typeof decodeMosaic>>) {
  if (!picture.coordinates) throw new Error("Unplaced orthomosaic");
  const canvas = document.createElement("canvas");
  canvas.width = picture.w;
  canvas.height = picture.h;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Missing canvas");
  context.putImageData(new ImageData(picture.data, picture.w, picture.h), 0, 0);
  const id = "photo-" + name;
  map.addSource(id, { type: "canvas", canvas, coordinates: picture.coordinates, animate: false });
  map.addLayer({ id, type: "raster", source: id, paint: { "raster-opacity": 0, "raster-opacity-transition": { duration: mapDuration("photo") }, "raster-fade-duration": 0 } }, "live-area");
}

// Whole-area photographs from before and after the event, laid on the streets and faded between.
export function Photographs({ locale, client, scope, incident, surface, view, fail }: Pick<Props, "locale" | "client" | "scope"> & {
  incident: string; surface: Surface; view: View; fail: (failed: boolean) => void;
}) {
  const [pending, wait] = useState(false);
  const [api] = useState(() => board(client, scope, incident));
  const found = api.usePhotographs().data;
  const loaded = useRef<{ map: Surface["map"]; names: Set<string> }>(undefined);
  const id = view === "streets" ? undefined : found?.[view];
  useEffect(() => {
    const { map } = surface;
    if (loaded.current?.map !== map) loaded.current = { map, names: new Set() };
    const done = loaded.current.names;
    const controller = new AbortController();
    const reveal = () => {
      for (const name of names) if (map.getLayer("photo-" + name)) map.setPaintProperty("photo-" + name, "raster-opacity", name === view ? 1 : 0);
    };
    async function load(photo: string) {
      const origin = storageOrigin(import.meta.env.VITE_STORAGE_ORIGIN as unknown) ?? "";
      const file = await rasters(client, scope, incident, undefined).preview(origin, photo, undefined, "ORTHOMOSAIC", controller.signal);
      const picture = await decodeMosaic(file, controller.signal);
      controller.signal.throwIfAborted();
      paint(map, view, picture);
      done.add(view);
      reveal();
    }
    fail(false);
    wait(Boolean(id && !done.has(view)));
    if (!id || done.has(view)) reveal();
    else load(id).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      fail(true);
      console.warn("Photograph unavailable", error);
    }).finally(() => {
      if (!controller.signal.aborted) wait(false);
    });
    return () => { controller.abort(); };
  }, [client, scope, incident, surface, view, id, fail]);
  return pending ? <Skeleton fill label={locale.t("loading")}><Scene kind="picture" /></Skeleton> : null;
}
