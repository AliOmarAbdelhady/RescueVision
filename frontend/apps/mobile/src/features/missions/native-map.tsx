import { Skeleton } from "@rescuevision/ui/native";
import { MapGhost } from "../ghosts";
import { useRef, useState } from "react";
import { Text, View } from "react-native";
import { useNativeVariable } from "react-native-css/native";
import { Camera, Map, type StyleSpecification } from "@maplibre/maplibre-react-native";
import type { ContextLayer, Shape } from "./route-context";
import { routeBounds } from "./route-bounds";
import { streets } from "@rescuevision/ui/streets";
import { serviceOrigin as origin } from "../services";

const round = { "line-cap": "round", "line-join": "round" } as const;
const face = ["Noto Sans Regular"];
// The palette token tells which look is on: a light surface asks for the light street map.
const bright = (hex: string) => parseInt(hex.slice(1, 3), 16) > 127;

export default function FieldMap({ loading, points, unavailable, shapes, layers, lang }: { loading: string; lang: string; points: [number, number][]; unavailable: string; shapes: Shape[]; layers: ContextLayer[] }) {
  const [ready, show] = useState(false);
  const styled = useRef(false);
  const [failed, fail] = useState(false);
  const surface = useNativeVariable("--rs-surface");
  const ink = useNativeVariable("--rs-fg");
  const accent = useNativeVariable("--rs-accent");
  const danger = useNativeVariable("--rs-severity-critical");
  const gold = useNativeVariable("--rs-gold");
  const bounds = routeBounds(points);
  if (failed || !bounds || typeof surface !== "string" || typeof ink !== "string" || typeof accent !== "string" || typeof danger !== "string" || typeof gold !== "string") {
    return <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{unavailable}</Text>;
  }
  // W1 MapLibre style JSON uses the compiled semantic tokens. Streets come only from this service's own
  // public archive; without it the route still draws on a plain surface.
  const colour: ["match", ["get", string], string, string, string, string, string] =
    ["match", ["get", "layer"], "roads", danger, "hazards", gold, accent];
  const mapStyle: StyleSpecification = {
    version: 8,
    ...(origin && { glyphs: origin + "/maps/fonts/{fontstack}/{range}.pbf" }),
    sources: {
      ...(origin && { basemap: { type: "vector", url: "pmtiles://" + origin + "/maps/basemap.pmtiles" } }),
      context: { type: "geojson", data: { type: "FeatureCollection", features: shapes.map((geometry, index) =>
        ({ type: "Feature", properties: { layer: layers[index] }, geometry })) } },
      route: { type: "geojson", data: { type: "Feature", properties: {},
      geometry: { type: "LineString", coordinates: points } } },
      ends: { type: "geojson", data: { type: "FeatureCollection", features: [points[0], points.at(-1)].flatMap((at, index) => at ?
        [{ type: "Feature" as const, properties: { end: index ? "finish" : "start" }, geometry: { type: "Point" as const, coordinates: at } }] : []) } } },
    layers: [
      { id: "surface", type: "background", paint: { "background-color": surface } },
      ...(origin ? streets(bright(surface), lang, face) : []),
      { id: "areas", type: "fill", source: "context", filter: ["==", ["geometry-type"], "Polygon"],
        paint: { "fill-color": colour, "fill-opacity": 0.25 } },
      { id: "edges", type: "line", source: "context", filter: ["!=", ["geometry-type"], "Point"],
        paint: { "line-color": colour, "line-width": 6, "line-dasharray": [2, 2] } },
      { id: "points", type: "circle", source: "context", filter: ["==", ["geometry-type"], "Point"],
        paint: { "circle-color": colour, "circle-radius": 7 } },
      { id: "route-edge", type: "line", source: "route", layout: round, paint: { "line-color": surface, "line-width": 11 } },
      { id: "route", type: "line", source: "route", layout: round, paint: { "line-color": accent, "line-width": 7 } },
      { id: "ends", type: "circle", source: "ends", paint: { "circle-color": ["match", ["get", "end"], "start", ink, danger],
        "circle-radius": 8, "circle-stroke-color": surface, "circle-stroke-width": 3 } },
    ],
  };
  return <View className="block-96 overflow-hidden rounded-lg border border-border">
    {/* The route is drawn in the first frame after the style. Streets may still be on their way, so the wait must not cover it. */}
    <Map mapStyle={mapStyle} onDidFailLoadingMap={() => { fail(true); }} onDidFinishLoadingMap={() => { show(true); }}
      onDidFinishLoadingStyle={() => { styled.current = true; }}
      {...(!ready && { onDidFinishRenderingFrame: () => { if (styled.current) show(true); } })}>
      <Camera initialViewState={{ bounds }} />
    </Map>
    {!ready && <Skeleton fill label={loading}><MapGhost /></Skeleton>}
  </View>;
}
