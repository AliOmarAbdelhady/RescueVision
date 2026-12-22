import { Maximize } from "lucide-react";
import { Skeleton, Action } from "@rescuevision/ui";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { useEffect, useRef, useState } from "react";
import type { Map as Surface, GeoJSONSource, CanvasSourceSpecification, ExpressionSpecification } from "maplibre-gl";
import type { language } from "@rescuevision/i18n";
import { framing } from "./layout";
import { palette } from "./palette";
import type { Collection } from "./features";
import { controls } from "./controls";

type Locale = ReturnType<typeof language>;
interface Props { mosaic?: CanvasSourceSpecification; raised?: boolean; data: Collection; selected?: string; select: (id: string) => void; locale: Locale; label: string }

// Map style exception (FRONTEND.md): colours come from theme tokens at build time; the paint widths,
// radii and opacity below are MapLibre style values, not interface sizes.
// Stable layer IDs (W7): the map is created once and only its data and selection filter change.
const source = "incident-features";
const layers = ["zone-fill", "zone-line", "zone-point", "zone-selected-line", "zone-selected-point"] as const;

export function webgl() {
  try {
    return document.createElement("canvas").getContext("webgl2") !== null;
  } catch {
    return false;
  }
}

export function bounds(data: Collection): [number, number, number, number] | undefined {
  let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
  for (const { geometry } of data.features) {
    const rings = geometry.type === "Point" ? [[geometry.coordinates]] :
      geometry.type === "LineString" ? [geometry.coordinates] : geometry.coordinates;
    for (const ring of rings) {
      for (const [lon = NaN, lat = NaN] of ring) {
        west = Math.min(west, lon);
        east = Math.max(east, lon);
        south = Math.min(south, lat);
        north = Math.max(north, lat);
      }
    }
  }
  if (west <= east) return [west, south, east, north];
}

export default function Canvas({ mosaic, raised = false, data, selected, select, locale, label }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<Surface>(undefined);
  const [theme, choose] = useState<string>();
  const [credit, attribute] = useState<string>();
  const [drawn, mark] = useState(false);
  const [missing, unavailable] = useState(false);
  const [failed, fail] = useState(false);
  const latest = useRef({ data, selected, select, raised });
  useEffect(() => {
    latest.current = { data, selected, select, raised };
  }, [data, selected, select, raised]);

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const update = () => { choose(element.closest<HTMLElement>("[data-theme]")?.dataset.theme); };
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, { attributes: true, subtree: true, attributeFilter: ["data-theme"] });
    update();
    return () => { observer.disconnect(); };
  }, []);

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let live = true;
    const resize = new ResizeObserver(() => {
      const instance = map.current;
      if (!instance) return;
      instance.resize();
      const box = bounds(latest.current.data);
      if (box) instance.fitBounds(box, { padding: framing(instance.getContainer()), maxZoom: 16, animate: false });
    });
    resize.observe(element);
    Promise.all([import("maplibre-gl"), import("maplibre-gl/dist/maplibre-gl.css")]).then(([{ Map, NavigationControl, FullscreenControl, setWorkerUrl, addProtocol }]) => {
      if (!live) return;
      setWorkerUrl(new URL(workerUrl, document.baseURI).href);
      const { surface, accent, ink } = palette(theme);
      const style = getComputedStyle(element);
      const token = (key: string) => style.getPropertyValue("--rs-" + key).trim() || accent;
      const critical = token("severity-critical");
      const colour: ExpressionSpecification = ["match", ["get", "layer"],
        "buildings", ["match", ["get", "grade"], "NO_DAMAGE", token("status-ok"), "MINOR", token("gold"),
          "MAJOR", token("severity-high"), "DESTROYED", critical, token("fg-muted")],
        "hazards", critical, "zones", token("gold"), "incidentArea", accent, accent];
      const instance = new Map({ container: element, locale: controls(locale.t, label), attributionControl: false, style: { version: 8, sources: {},
        layers: [{ id: "background", type: "background", paint: { "background-color": surface, "background-opacity": 0 } }] } });
      map.current = instance;
      instance.addControl(new NavigationControl({ visualizePitch: true }), locale.dir === "rtl" ? "top-left" : "top-right");
      instance.addControl(new FullscreenControl(), locale.dir === "rtl" ? "top-left" : "top-right");
      instance.on("error", event => {
        if (!live) return;
        if ("sourceId" in event && event.sourceId === "basemap") unavailable(true);
        else fail(true);
      });
      instance.on("load", () => {
        if (!live) return;
        Promise.all([import("./basemap"), import("./base-layers")]).then(async ([base, style]) => {
          const result = await base.basemap(addProtocol);
          const streets = await style.baseLayers(result.source, theme, locale.locale);
          if (!live) return;
          instance.addSource("basemap", result.source);
          for (const layer of streets) instance.addLayer(layer, mosaic ? "orthomosaic" : "road-line");
          attribute(result.attribution);
          instance.once("idle", () => { if (live) mark(true); });
        }).catch(() => { if (live) unavailable(true); });
        if (mosaic) {
          instance.addSource("orthomosaic", mosaic);
          instance.addLayer({ id: "orthomosaic", source: "orthomosaic", type: "raster", paint: { "raster-fade-duration": 0 } });
        }
        instance.addSource(source, { type: "geojson", data: latest.current.data });
        const road = ["==", ["geometry-type"], "LineString"] as ["==", ["geometry-type"], string];
        instance.addLayer({ id: "road-line", type: "line", source, filter: ["all", road, ["any", ["==", ["get", "closed"], false], ["!", ["any", ["has", "route"], ["has", "closed"]]]]],
          paint: { "line-color": colour, "line-width": 3 } });
        instance.addLayer({ id: "road-closed", type: "line", source, filter: ["all", road, ["==", ["get", "closed"], true]],
          paint: { "line-color": ink, "line-width": 4, "line-dasharray": [2, 2] } });
        instance.addLayer({ id: "mission-route", type: "line", source, filter: ["all", road, ["has", "route"]],
          paint: { "line-color": accent, "line-width": 5 } });
        const polygon = ["==", ["geometry-type"], "Polygon"] as ["==", ["geometry-type"], string];
        const point = ["==", ["geometry-type"], "Point"] as ["==", ["geometry-type"], string];
        instance.addLayer({ id: layers[0], type: "fill", source, filter: polygon, paint: { "fill-color": colour, "fill-opacity": ["match", ["get", "layer"], "buildings", 0.82, "incidentArea", 0.09, "hazards", 0.46, 0.2] } });
        instance.addLayer({ id: layers[1], type: "line", source, filter: polygon, paint: { "line-color": colour, "line-width": ["match", ["get", "layer"], "buildings", 1, 2] } });
        instance.addLayer({ id: layers[2], type: "circle", source, filter: point, paint: { "circle-color": colour, "circle-radius": 6, "circle-stroke-color": surface, "circle-stroke-width": 2 } });
        instance.addLayer({ id: "building-height", type: "fill-extrusion", source, filter: ["all", polygon, ["has", "height"]],
          layout: { visibility: latest.current.raised ? "visible" : "none" },
          paint: { "fill-extrusion-color": colour, "fill-extrusion-height": ["get", "height"], "fill-extrusion-opacity": 0.8 } });
        if (latest.current.raised) instance.setPitch(45);
        const chosen = ["==", ["get", "id"], latest.current.selected ?? ""] as ["==", ["get", string], string];
        instance.addLayer({ id: layers[3], type: "line", source, filter: ["all", ["any", polygon, road], chosen], paint: { "line-color": ink, "line-width": 5, "line-gap-width": 4 } });
        instance.addLayer({ id: layers[4], type: "circle", source, filter: ["all", point, chosen],
          paint: { "circle-color": accent, "circle-radius": 9, "circle-stroke-color": ink, "circle-stroke-width": 3 } });
        const box = bounds(latest.current.data);
        if (box) instance.fitBounds(box, { padding: framing(instance.getContainer()), maxZoom: 16, animate: false });
      });
      instance.on("click", event => {
        if (!instance.getLayer(layers[2])) return;
        const [hit] = instance.queryRenderedFeatures(event.point, { layers: ["building-height", layers[0], layers[2], "road-line", "road-closed", "mission-route"] });
        const id: unknown = hit?.properties.id;
        if (typeof id === "string") latest.current.select(id);
      });
    }).catch(() => { if (live) fail(true); });
    return () => {
      live = false;
      resize.disconnect();
      map.current?.remove();
      map.current = undefined;
    };
  }, [label, locale, theme, mosaic]);

  useEffect(() => {
    const instance = map.current;
    if (!instance?.getLayer(layers[3])) return;
    instance.getSource<GeoJSONSource>(source)?.setData(data).catch(() => { fail(true); });
    const box = bounds(data);
    if (box) instance.fitBounds(box, { padding: framing(instance.getContainer()), maxZoom: 16, animate: false });
  }, [data]);

  useEffect(() => {
    const instance = map.current;
    if (!instance?.getLayer(layers[3])) return;
    const chosen = ["==", ["get", "id"], selected ?? ""] as ["==", ["get", string], string];
    instance.setFilter(layers[3], ["all", ["!=", ["geometry-type"], "Point"], chosen]);
    instance.setFilter(layers[4], ["all", ["==", ["geometry-type"], "Point"], chosen]);
  }, [selected]);

  useEffect(() => {
    const instance = map.current;
    if (!instance?.getLayer("building-height")) return;
    instance.setLayoutProperty("building-height", "visibility", raised ? "visible" : "none");
    instance.setPitch(raised ? 45 : 0);
  }, [raised]);

  return <>
    <div data-map-tools="" className="flex flex-wrap items-center justify-between gap-2 text-sm text-fg-muted">
      {missing && <p role="status">{locale.t("basemapMissing")}</p>}
      <Action icon={Maximize} compact variant="secondary" label={locale.t("fitBounds")} disabled={!data.features.length} onPress={() => {
        const box = bounds(data);
        if (box && map.current) map.current.fitBounds(box, { padding: framing(map.current.getContainer()), maxZoom: 16, animate: false });
      }} />
    </div>
    {credit && <p className="wrap-anywhere text-sm text-fg-muted"><bdi>{credit}</bdi></p>}
    {failed && <p role="alert">{locale.t("mapUnavailable")}</p>}
    <div data-map-grid="" className="relative block-80 inline-full min-inline-0 overflow-hidden rounded-md bg-surface-raised md:block-112 xl:block-144">
      <div ref={host} role="img" aria-label={label} className="block-full inline-full scroll-p-8" />
      {!drawn && !failed && !missing && <Skeleton shape="overlay" label={locale.t("loading")} />}
    </div>
  </>;
}
