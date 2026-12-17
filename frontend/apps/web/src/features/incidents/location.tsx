import type { AreaGeometry } from "../map/features";
import { fill } from "../common";
import type { Locale } from "./manage";

type Geometry = AreaGeometry | { type: "MultiPoint"; coordinates: number[][] } |
  { type: "MultiLineString"; coordinates: number[][][] };

export function Location({ geom, locale }: { geom: Geometry; locale: Locale }) {
  const pair = geom.type === "Point" ? geom.coordinates : geom.type === "LineString" || geom.type === "MultiPoint" ? geom.coordinates[0] :
    geom.type === "Polygon" || geom.type === "MultiLineString" ? geom.coordinates[0]?.[0] : geom.coordinates[0]?.[0]?.[0];
  const [lon, lat] = pair ?? [];
  const format = (n: number) => n.toLocaleString(locale.locale, { maximumFractionDigits: 6 });
  return lon !== undefined && lat !== undefined &&
    <p>{fill(locale.t(geom.type === "Point" ? "zonePoint" : "geometryStart"), { lon: format(lon), lat: format(lat) })}</p>;
}
