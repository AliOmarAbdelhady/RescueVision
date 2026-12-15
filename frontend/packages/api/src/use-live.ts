import { useEffect, useState } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { denied, IncidentAccessLost, subscribe, type LiveState } from "./live";
import type { Gateway } from "./client";
import type { Scope } from "./pages";

export function watchIncident(cache: QueryClient, client: Gateway, scope: Scope, incident: string,
  signal: AbortSignal, update: (state: LiveState) => void) {
  const target = { queryKey: [{ ...scope, incident }] };
  const list = { queryKey: [scope, "incidents"] };
  const detail = [...target.queryKey, "incident"];
  subscribe({
    client, incident, signal,
    update(next) {
      update(next);
      if (next === "denied") {
        cache.removeQueries(target);
        cache.removeQueries(list);
      }
    },
    async refresh(reset) {
      // Wait for all active reads, even when a child fails before the incident itself.
      await Promise.all([
        reset ? cache.resetQueries(target) : cache.invalidateQueries(target),
        cache.invalidateQueries(list),
      ]);
      signal.throwIfAborted();
      const queries = cache.getQueryCache();
      const parent = queries.find({ queryKey: detail, exact: true, type: "active" });
      if (denied(parent?.state.error)) throw new IncidentAccessLost();
      if ([target, list].some(filter => queries.findAll({ ...filter, type: "active" })
        .some(query => query.state.status === "error" || query.state.fetchStatus === "paused"))) {
        throw new Error("Incomplete incident refresh");
      }
    },
  });
}

export function useLiveIncident(client: Gateway, { actor, agency, channel }: Scope, incident: string) {
  const [state, update] = useState<LiveState>("connecting");
  const cache = useQueryClient();
  useEffect(() => {
    const controller = new AbortController();
    watchIncident(cache, client, { actor, agency, channel }, incident, controller.signal, update);
    return () => { controller.abort(); };
  }, [client, actor, agency, channel, incident, cache]);
  return state;
}
