import { Building2, ClipboardList, Milestone, Route, TriangleAlert, VectorSquare } from "lucide-react";
import { Action } from "@rescuevision/ui";
import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useSearch } from "@tanstack/react-router";
import type { Layout } from "@rescuevision/api";
import type { language } from "@rescuevision/i18n";
import { incidentSearch } from "../incidents/search";

const layerIcons = { zones: VectorSquare, roads: Milestone, routes: Route, hazards: TriangleAlert, cases: ClipboardList, damage: Building2 };
const options = ["zones", "roads", "routes", "hazards", "cases", "damage"] as const;
type Layer = typeof options[number];
const labels = { zones: "zones", roads: "roads", routes: "routeLayer", hazards: "hazards", cases: "caseMapLayer", damage: "buildings" } as const;
const hints = { zones: "mapNeedsDetails", roads: "roadMapHint", routes: "routeMapHint", hazards: "hazardMapHint", cases: "caseMapHint", damage: "buildingHint" } as const;
type Target = { element: HTMLDivElement; layer: Layer } | null;
const Destination = createContext<Target>(null);
const Register = createContext<(target: Target) => void>(() => undefined);

// The preset chooses placement. IncidentDetail owns the map lifetime, so loss of
// scope unmounts both representations together, with a single SSE subscription.
export function MapPlacement({ children }: { children: ReactNode }) {
  const [target, register] = useState<Target>(null);
  return <Register.Provider value={register}>
    <Destination.Provider value={target}>{children}</Destination.Provider>
  </Register.Provider>;
}

function Surface({ layer }: { layer: Layer }) {
  const register = useContext(Register);
  const attach = useCallback((element: HTMLDivElement | null) => {
    register(element && { element, layer });
  }, [register, layer]);
  return <div ref={attach} data-surface="" className="peer grid min-inline-0 gap-3" />;
}

export function MapSlot({ locale, layers }: { locale: ReturnType<typeof language>; layers: Layout["layers"] }) {
  const { incident } = useSearch({ strict: false, select: incidentSearch });
  const [choice, choose] = useState<Layer>("zones");
  const available = options.filter(name => layers.includes(name));
  const layer = available.includes(choice) ? choice : available[0];
  if (!layer) return <p role="status">{locale.t("noMapLayers")}</p>;
  if (!incident) return <p role="status">{locale.t("chooseIncidentForMap")}</p>;
  return <>
    {available.length > 1 && <div data-segments="" className="flex flex-wrap gap-1">
      {available.map(name => <Action icon={layerIcons[name]} key={name} label={locale.t(labels[name])}
        pressed={name === layer} variant={name === layer ? "primary" : "secondary"} onPress={() => { choose(name); }} />)}
    </div>}
    <Surface layer={layer} />
    <p className="hidden peer-empty:block" role="status">{locale.t(hints[layer])}</p>
  </>;
}

export function MapContent({ children, layer = "zones" }: { children: ReactNode; layer?: Layer }) {
  const target = useContext(Destination);
  return target?.layer === layer && createPortal(children, target.element);
}
