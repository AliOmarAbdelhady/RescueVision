import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { Marker } from "maplibre-gl";
import type { Surface } from "./stage";
import { mapDuration } from "../map/layout";
import type { Point } from "./model";

const levels = ["z-0", "z-5", "z-10", "z-15"] as const;

// A marker that slides to a new position instead of jumping, unless the person prefers less motion.
export function Pin({ surface, at, tip = false, priority = 0, children }: { surface: Surface; at: Point; tip?: boolean; priority?: 0 | 1 | 2 | 3; children: ReactNode }) {
  const [element] = useState(() => document.createElement("div"));
  const marker = useRef<Marker>(undefined);
  const [lon, lat] = at;
  const first = useRef(at);
  useEffect(() => {
    const item = new surface.kit.Marker({ element, anchor: tip ? "bottom" : "center" }).setLngLat(first.current).addTo(surface.map);
    marker.current = item;
    return () => { item.remove(); };
  }, [surface, element, tip]);
  useEffect(() => {
    const level = levels[priority];
    element.classList.add(level, "focus-within:z-16");
    return () => { element.classList.remove(level, "focus-within:z-16"); };
  }, [element, priority]);
  useEffect(() => {
    const item = marker.current;
    if (!item) return;
    first.current = [lon, lat];
    const from = item.getLngLat();
    const glide = mapDuration("unit");
    if (!glide || (from.lng === lon && from.lat === lat)) {
      item.setLngLat([lon, lat]);
      return;
    }
    let frame = 0;
    const began = performance.now();
    const step = (now: number) => {
      const part = Math.min(1, (now - began) / glide);
      item.setLngLat([from.lng + (lon - from.lng) * part, from.lat + (lat - from.lat) * part]);
      if (part < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(frame); };
  }, [lon, lat, surface]);
  return createPortal(children, element);
}
