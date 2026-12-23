import { Skeleton } from "@rescuevision/ui";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import type { GeoJSONSource, Map as Chart, MapMouseEvent } from "maplibre-gl";
import type { BoardFeature } from "@rescuevision/api/src/board";
import { controls } from "../map/controls";
import { boardData, overlays, planData, sources, streetHeights, touchable } from "./style";
import { framing, stillMap } from "../map/layout";
import { MapScene } from "./ghost";
import type { Locale, Point } from "./model";

export type Kit = typeof import("maplibre-gl");
export interface Surface { map: Chart; kit: Kit }
export interface Tap { at: Point; id?: string; rank?: number; street?: string }
interface Props {
  shell: RefObject<HTMLElement | null>; locale: Locale; label: string; box?: [number, number, number, number]; raised: boolean;
  features: readonly BoardFeature[]; visible: readonly string[]; plan: Parameters<typeof planData>[0]; chosen?: number;
  tap: (tap: Tap) => void; surface?: Surface; open: (surface: Surface | undefined) => void; children?: ReactNode;
}

function streetAt(map: Chart, { point }: MapMouseEvent, lang: string) {
  const near = map.queryRenderedFeatures([[point.x - 14, point.y - 14], [point.x + 14, point.y + 14]]).filter(row => row.source === "basemap");
  const row = near.find(item => item.sourceLayer === "pois" && item.properties.name) ?? near.find(item => item.sourceLayer === "roads" && item.properties.name);
  const name: unknown = row?.properties["name:" + lang] ?? row?.properties.name;
  return typeof name === "string" ? name : undefined;
}

function useTheme(shell: RefObject<HTMLElement | null>) {
  const [theme, choose] = useState<string>();
  useEffect(() => {
    const update = () => { choose(shell.current?.closest<HTMLElement>("[data-theme]")?.dataset.theme ?? "dark"); };
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, { attributes: true, subtree: true, attributeFilter: ["data-theme"] });
    update();
    return () => { observer.disconnect(); };
  }, [shell]);
  return theme;
}

export function Stage({ shell, locale, label, box, raised, features, visible, plan, chosen, tap, surface, open, children }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [credit, attribute] = useState<string>();
  const [drawn, mark] = useState(false);
  const [problem, report] = useState<"basemapMissing" | "mapUnavailable">();
  const theme = useTheme(shell);
  const camera = useRef<Pick<Parameters<Chart["jumpTo"]>[0], "center" | "zoom" | "pitch" | "bearing">>(undefined);
  const latest = useRef({ box, features, visible, plan, chosen, tap, raised });
  useEffect(() => { latest.current = { box, features, visible, plan, chosen, tap, raised }; });
  const placed = Boolean(box);

  useEffect(() => {
    const element = host.current, frame = shell.current;
    const start = latest.current.box;
    if (!element || !frame || !theme || !start) return;
    let instance: Chart | undefined;
    const gone = new AbortController();
    const stopped = () => gone.signal.aborted;
    async function draw(target: HTMLDivElement, around: HTMLElement, bounds: [number, number, number, number]) {
      const [kit] = await Promise.all([import("maplibre-gl"), import("maplibre-gl/dist/maplibre-gl.css")]);
      if (stopped()) return;
      kit.setWorkerUrl(new URL(workerUrl, document.baseURI).href);
      const look = getComputedStyle(target);
      const token = (name: string) => look.getPropertyValue("--rs-" + name).trim();
      const map = new kit.Map({ container: target, locale: controls(locale.t, label), attributionControl: false, maxPitch: 70,
        style: { version: 8, sources: {}, layers: [{ id: "background", type: "background", paint: { "background-color": token("surface") } }] },
        ...(camera.current ?? { bounds, fitBoundsOptions: { padding: framing(target) } }) });
      instance = map;
      const side = locale.dir === "rtl" ? "left" : "right";
      map.addControl(new kit.FullscreenControl({ container: around }), `top-${side}`);
      map.addControl(new kit.NavigationControl({ visualizePitch: true }), `top-${side}`);
      map.addControl(new kit.ScaleControl({ unit: "metric" }), `bottom-${side}`);
      map.on("error", event => {
        if (stopped()) return;
        report("sourceId" in event && event.sourceId === "basemap" ? "basemapMissing" : "mapUnavailable");
        console.warn("Map problem", event.error.message);
      });
      await map.once("load");
      try {
        const [base, style] = await Promise.all([import("../map/basemap"), import("../map/base-layers")]);
        const result = await base.basemap(kit.addProtocol);
        const streets = await style.baseLayers(result.source, theme, locale.locale);
        if (stopped()) return;
        map.addSource("basemap", result.source);
        for (const layer of streets) map.addLayer(layer);
        if (result.source.type === "vector") map.addLayer(streetHeights(token));
        attribute(result.attribution);
      } catch (error) {
        if (stopped()) return;
        report("basemapMissing");
        console.warn("Basemap unavailable", error);
      }
      const now = latest.current;
      map.addSource(sources.board, { type: "geojson", data: boardData(now.features, now.visible) });
      map.addSource(sources.plan, { type: "geojson", data: planData(now.plan, now.chosen) });
      const words = map.getStyle().layers.find(layer => layer.type === "symbol")?.id;
      for (const layer of overlays(token, now.raised)) map.addLayer(layer, words);
      map.on("click", event => {
        const [line] = map.queryRenderedFeatures(event.point, { layers: ["live-plan", "live-other"] });
        const [hit] = map.queryRenderedFeatures(event.point, { layers: touchable });
        const id: unknown = hit?.properties.id, rank: unknown = line?.properties.rank;
        latest.current.tap({ at: [event.lngLat.lng, event.lngLat.lat], id: typeof id === "string" ? id : undefined,
          rank: typeof rank === "number" ? rank : undefined, street: streetAt(map, event, locale.locale) });
      });
      map.once("idle", () => { if (!stopped()) mark(true); });
      open({ map, kit });
    }
    draw(element, frame, start).catch((error: unknown) => {
      if (stopped()) return;
      report("mapUnavailable");
      console.warn("Map unavailable", error);
    });
    return () => {
      gone.abort();
      open(undefined);
      if (!instance) return;
      camera.current = { center: instance.getCenter(), zoom: instance.getZoom(), pitch: instance.getPitch(), bearing: instance.getBearing() };
      instance.remove();
    };
  }, [shell, theme, locale, label, placed, open]);

  useEffect(() => { surface?.map.getSource<GeoJSONSource>(sources.board)?.setData(boardData(features, visible)).catch(() => { report("mapUnavailable"); }); }, [surface, features, visible]);
  useEffect(() => { surface?.map.getSource<GeoJSONSource>(sources.plan)?.setData(planData(plan, chosen)).catch(() => { report("mapUnavailable"); }); }, [surface, plan, chosen]);
  useEffect(() => {
    if (!surface) return;
    for (const [id, on] of [["live-heights", raised], ["street-heights", raised], ["live-damage", !raised]] as const) {
      if (surface.map.getLayer(id)) surface.map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
    }
    if (raised !== surface.map.getPitch() > 20) surface.map.easeTo({ animate: !stillMap(), pitch: raised ? 55 : 0, bearing: raised ? -20 : 0 });
  }, [surface, raised]);

  return <>
    <div className="absolute inset-0"><div ref={host} role="application" aria-label={label} className="block-full inline-full scroll-p-10" /></div>
    {placed && !problem && !drawn && <Skeleton fill label={locale.t("loading")}><MapScene /></Skeleton>}
    {children}
    {problem && <p role="alert" className="absolute inset-be-10 start-1/2 z-20 -translate-x-1/2 rounded-lg bg-glass px-3 py-2 text-sm shadow-panel">{locale.t(problem)}</p>}
    {credit && <p dir="ltr" className="pointer-events-none absolute inset-be-16 end-3 z-10 @lg:inset-be-11 rounded-sm bg-glass px-2 text-xs text-fg-muted">{credit}</p>}
  </>;
}
