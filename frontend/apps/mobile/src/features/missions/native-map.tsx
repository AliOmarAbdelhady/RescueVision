import { useState } from "react";
import { Text, View } from "react-native";
import { useNativeVariable } from "react-native-css/native";
import { Camera, Map, type StyleSpecification } from "@maplibre/maplibre-react-native";
import { routeBounds } from "./route-bounds";

export default function FieldMap({ points, unavailable }: { points: [number, number][]; unavailable: string }) {
  const [failed, fail] = useState(false);
  const surface = useNativeVariable("--rs-surface");
  const ink = useNativeVariable("--rs-fg");
  const bounds = routeBounds(points);
  if (failed || !bounds || typeof surface !== "string" || typeof ink !== "string") {
    return <Text accessibilityRole="alert" className="text-fg">{unavailable}</Text>;
  }
  // W1 MapLibre style JSON uses the compiled semantic tokens. No remote style or tile source.
  const mapStyle: StyleSpecification = {
    version: 8,
    sources: { route: { type: "geojson", data: { type: "Feature", properties: {},
      geometry: { type: "LineString", coordinates: points } } } },
    layers: [
      { id: "surface", type: "background", paint: { "background-color": surface } },
      { id: "route", type: "line", source: "route", paint: { "line-color": ink, "line-width": 4 } },
    ],
  };
  return <View className="block-64">
    <Map mapStyle={mapStyle} touchRotate={false} touchPitch={false} onDidFailLoadingMap={() => { fail(true); }}>
      <Camera initialViewState={{ bounds }} />
    </Map>
  </View>;
}
