import { useState } from "react";
import { Text, View } from "react-native";
import { useNativeVariable } from "react-native-css/native";
import { Camera, Map, type StyleSpecification } from "@maplibre/maplibre-react-native";
import type { ContextLayer, Shape } from "./route-context";
import { routeBounds } from "./route-bounds";

export default function FieldMap({ points, unavailable, shapes, layers }: { points: [number, number][]; unavailable: string; shapes: Shape[]; layers: ContextLayer[] }) {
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
  // W1 MapLibre style JSON uses the compiled semantic tokens. No remote style or tile source.
  const colour: ["match", ["get", string], string, string, string, string, string] =
    ["match", ["get", "layer"], "roads", danger, "hazards", gold, accent];
  const mapStyle: StyleSpecification = {
    version: 8,
    sources: {
      context: { type: "geojson", data: { type: "FeatureCollection", features: shapes.map((geometry, index) =>
        ({ type: "Feature", properties: { layer: layers[index] }, geometry })) } },
      route: { type: "geojson", data: { type: "Feature", properties: {},
      geometry: { type: "LineString", coordinates: points } } } },
    layers: [
      { id: "surface", type: "background", paint: { "background-color": surface } },
      { id: "areas", type: "fill", source: "context", filter: ["==", ["geometry-type"], "Polygon"],
        paint: { "fill-color": colour, "fill-opacity": 0.25 } },
      { id: "edges", type: "line", source: "context", filter: ["!=", ["geometry-type"], "Point"],
        paint: { "line-color": colour, "line-width": 6, "line-dasharray": [2, 2] } },
      { id: "points", type: "circle", source: "context", filter: ["==", ["geometry-type"], "Point"],
        paint: { "circle-color": colour, "circle-radius": 7 } },
      { id: "route", type: "line", source: "route", paint: { "line-color": ink, "line-width": 4 } },
    ],
  };
  return <View className="block-80 overflow-hidden rounded-lg border border-border">
    <Map mapStyle={mapStyle} touchRotate={false} touchPitch={false} onDidFailLoadingMap={() => { fail(true); }}>
      <Camera initialViewState={{ bounds }} />
    </Map>
  </View>;
}
