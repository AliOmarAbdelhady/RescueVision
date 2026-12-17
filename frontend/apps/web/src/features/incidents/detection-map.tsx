import { useMemo, useRef, useState } from "react";
import Canvas, { webgl } from "../map/canvas";
import { areaFeatures, type AreaGeometry } from "../map/features";
import type { Locale } from "./manage";

interface Site { id: string; location: { lon: number; lat: number }; radius: number }

// Great-circle destinations on a mean-radius sphere. Omit a ring that crosses
// the dateline or leaves Web Mercator instead of wrapping it across the map.
export function uncertainty({ id, location: { lon, lat }, radius }: Site) {
  if (Math.abs(lat) > 85 || !(radius >= 0 && radius <= 100000)) return;
  const rows: { id: string; geom: AreaGeometry }[] = [{ id, geom: { type: "Point", coordinates: [lon, lat] } }];
  if (!radius) return areaFeatures(rows);
  const radians = Math.PI / 180;
  const start = lat * radians;
  const arc = radius / 6371008.8;
  const ring: number[][] = [];
  for (let i = 0; i < 64; i++) {
    const angle = -i * Math.PI / 32;
    const phi = Math.asin(Math.sin(start) * Math.cos(arc) + Math.cos(start) * Math.sin(arc) * Math.cos(angle));
    if (Math.abs(phi / radians) > 85) return;
    const delta = Math.atan2(Math.sin(angle) * Math.sin(arc) * Math.cos(start), Math.cos(arc) - Math.sin(start) * Math.sin(phi));
    ring.push([lon + delta / radians, phi / radians]);
  }
  const first = ring[0];
  if (!first) return;
  ring.push(first);
  rows.push({ id, geom: { type: "Polygon", coordinates: [ring] } });
  return areaFeatures(rows);
}

export default function DetectionMap({ id, location, radius, locale }: Site & { locale: Locale }) {
  const [supported] = useState(webgl);
  const summary = useRef<HTMLParagraphElement>(null);
  const data = useMemo(() => uncertainty({ id, location, radius }), [id, location, radius]);
  if (!supported || !data) return <p role="status">{locale.t("detectionMapMissing")}</p>;
  const label = locale.t("detectionRadius");
  return <>
    <p tabIndex={-1} ref={summary}>{label}</p>
    <Canvas data={data} select={() => { summary.current?.focus(); }} locale={locale} label={label} />
  </>;
}
