import { createContext, useContext, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useSearch } from "@tanstack/react-router";
import type { Layout } from "@rescuevision/api";
import type { language } from "@rescuevision/i18n";
import { incidentSearch } from "../incidents/search";

type Target = HTMLDivElement | null;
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

export function MapSlot({ locale, layers }: { locale: ReturnType<typeof language>; layers: Layout["layers"] }) {
  const register = useContext(Register);
  const { incident } = useSearch({ strict: false, select: incidentSearch });
  if (!layers.includes("zones")) return <p role="status">{locale.t("noMapLayers")}</p>;
  if (!incident) return <p role="status">{locale.t("chooseIncidentForMap")}</p>;
  return <>
    <div ref={register} className="peer grid min-inline-0 gap-3" />
    <p className="hidden peer-empty:block" role="status">{locale.t("mapNeedsDetails")}</p>
  </>;
}

export function MapContent({ children }: { children: ReactNode }) {
  const target = useContext(Destination);
  return target && createPortal(children, target);
}
