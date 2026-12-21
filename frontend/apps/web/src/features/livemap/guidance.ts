import type { useLiveIncident } from "@rescuevision/api";

type Connection = ReturnType<typeof useLiveIncident>;
interface Read { isError: boolean; isFetchedAfterMount: boolean; fetchStatus: "fetching" | "paused" | "idle" }

// An incident, its board and the chosen route each refresh independently. Cached
// geography can remain visible during a reconnect, but never turn-by-turn guidance.
export function guidance(connection: Connection, query: Read) {
  if (connection === "stale" || connection === "denied" || query.isError || query.fetchStatus === "paused") return "stale";
  if (connection === "connecting" || !query.isFetchedAfterMount || query.fetchStatus === "fetching") return "connecting";
  return "live";
}

export type Guidance = ReturnType<typeof guidance>;

export function activeRoute<T extends { status: string; invalidated_by_alert_id: string | null }>(
  connection: Guidance, route: T | null | undefined,
) {
  return connection === "live" && route?.status === "ACTIVE" && !route.invalidated_by_alert_id ? route : undefined;
}

interface Mission { id: string; agency_id: string; status: string }

export function dispatchable(row: Mission, agency: string | undefined) {
  return row.agency_id === agency && row.status !== "COMPLETED" && row.status !== "CANCELLED";
}

export function selectedMission(rows: Mission[], agency: string | undefined, id: string) {
  return rows.some(row => row.id === id && dispatchable(row, agency)) ? id : "";
}
