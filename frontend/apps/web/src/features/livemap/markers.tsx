import { useEffect, useState } from "react";
import { MapPin } from "lucide-react";
import type { BoardFeature } from "@rescuevision/api/src/board";
import { iconFor } from "./icons";
import { pinPriority, type Place } from "./model";
import { Pin } from "./pins";
import type { Surface } from "./stage";

export interface Mark { place: Place; feature?: BoardFeature }
const most = 400;

const tones = {
  critical: "bg-severity-critical text-surface", high: "bg-severity-high text-surface", moderate: "bg-severity-moderate text-surface",
  low: "bg-severity-low text-surface", info: "bg-severity-info text-surface", muted: "bg-fg-muted text-surface", accent: "bg-accent text-surface",
  gold: "bg-gold text-surface", agency: "bg-agency text-surface",
} as const;
const triage: Partial<Record<string, keyof typeof tones>> = { IMMEDIATE: "critical", DELAYED: "moderate", MINOR: "low", EXPECTANT: "muted", UNTRIAGED: "info" };

function tone({ place, feature }: Mark): keyof typeof tones {
  const row = feature?.properties;
  switch (place.layer) {
    case "sos": case "alert": return "critical";
    case "unit": return "agency";
    case "mission": return "gold";
    case "case": return triage[row?.category ?? ""] ?? "info";
    case "hazard": return row?.category === "FLOOD_WATER" ? "info" : (row?.severity ?? 0) >= 4 ? "critical" : "high";
    case "asset": return row?.status === "ENERGIZED" ? "moderate" : "muted";
    default: return "accent";
  }
}

export function Markers({ surface, marks, selected, select }: { surface: Surface; marks: readonly Mark[]; selected?: string; select: (place: Place) => void }) {
  const [detailed, setDetailed] = useState(() => surface.map.getZoom() >= 16);
  useEffect(() => {
    const update = () => { setDetailed(surface.map.getZoom() >= 16); };
    update();
    surface.map.on("zoomend", update);
    return () => { surface.map.off("zoomend", update); };
  }, [surface]);
  return marks.slice(0, most).map(mark => {
    const { place, feature } = mark;
    const service = place.unit?.agency_type;
    const Icon = iconFor(place.layer, place.unit ? service : feature?.properties.category);
    const on = selected === place.id, square = place.layer === "facility" || place.layer === "mission";
    return <Pin key={place.layer + place.id} surface={surface} at={place.at} priority={pinPriority(place.layer, on)}>
      <button type="button" data-agency={service?.toLowerCase()} aria-pressed={on} aria-label={[place.title, ...place.detail].join(" · ")} title={place.title}
        onClick={event => { event.stopPropagation(); select(place); }}
        className={"relative grid block-8 inline-8 cursor-pointer place-items-center border-2 border-surface shadow-panel transition-transform hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent aria-pressed:scale-125 " +
          (square ? "rounded-md " : "rounded-full ") + tones[tone(mark)] + (place.unit?.is_stale ? " opacity-60" : "")}>
        {(place.layer === "sos" || place.layer === "alert") && <span aria-hidden className="absolute inset-0 rounded-full bg-severity-critical/60 motion-safe:animate-ping" />}
        <Icon aria-hidden className="relative block-4 inline-4" />
      </button>
      {place.unit && (on || detailed) && <span aria-hidden className="absolute inset-bs-full start-1/2 mbs-0.5 -translate-x-1/2 rounded-sm bg-glass px-1 text-xs font-semibold whitespace-nowrap text-fg rtl:translate-x-1/2">{place.title}</span>}
    </Pin>;
  });
}

// The chosen point, the start and the destination, drawn as map pins that point at the exact spot.
export function Flag({ surface, place, kind }: { surface: Surface; place: Place; kind: "point" | "start" | "end" }) {
  return <Pin surface={surface} at={place.at} tip={kind !== "start"} priority={3}>
    {kind === "start" ? <span aria-hidden className="block block-5 inline-5 rounded-full border-4 border-accent bg-surface shadow-panel" /> :
      <MapPin aria-hidden className={"block-10 inline-10 fill-surface " + (kind === "end" ? "text-severity-critical" : "text-accent")} />}
  </Pin>;
}
