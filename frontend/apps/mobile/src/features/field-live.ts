import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { useLiveIncident, type Gateway, type Scope } from "@rescuevision/api";

export function useFieldLive(client: Gateway, scope: Scope, incident: string) {
  const [active, setActive] = useState(AppState.currentState !== "background" && AppState.currentState !== "inactive");
  useEffect(() => {
    const subscription = AppState.addEventListener("change", state => { setActive(state === "active"); });
    return () => { subscription.remove(); };
  }, []);
  return useLiveIncident(client, scope, incident, active);
}
