import { useCallback, useSyncExternalStore } from "react";
import { skipToken, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { denied, IncidentAccessLost, subscribe, type LiveState } from "./live";
import type { Gateway } from "./client";
import type { Scope } from "./pages";

export function watchIncident(cache: QueryClient, client: Gateway, scope: Scope, incident: string,
  signal: AbortSignal, update: (state: LiveState) => void) {
  const target = { queryKey: [{ ...scope, incident }] };
  const list = { queryKey: [scope, "incidents"] };
  const assigned = { queryKey: [scope, "assignedCases"] };
  const reads = scope.channel === "mobile" ? [target, list, assigned] : [target, list];
  const detail = [...target.queryKey, "incident"];
  subscribe({
    client, incident, signal,
    review(track) {
      if (scope.channel === "web") cache.setQueryData([...target.queryKey, "reviewTrack"], track);
    },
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
        ...reads.slice(1).map(filter => cache.invalidateQueries(filter)),
      ]);
      signal.throwIfAborted();
      const queries = cache.getQueryCache();
      const parent = queries.find({ queryKey: detail, exact: true, type: "active" });
      if (denied(parent?.state.error)) throw new IncidentAccessLost();
      if (reads.some(filter => queries.findAll({ ...filter, type: "active" })
        .some(query => query.state.status === "error" || query.state.fetchStatus === "paused"))) {
        throw new Error("Incomplete incident refresh");
      }
    },
  });
}

interface Entry {
  controller: AbortController;
  listeners: Set<() => void>;
  state: LiveState;
}
const streams = new WeakMap<QueryClient, Map<string, Entry>>();

function listen(cache: QueryClient, client: Gateway, scope: Scope, incident: string,
  key: string, notify: () => void) {
  const registry = streams.get(cache) ?? new Map<string, Entry>();
  streams.set(cache, registry);
  const existing = registry.get(key);
  const entry: Entry = existing ?? { controller: new AbortController(), listeners: new Set(), state: "connecting" };
  entry.listeners.add(notify);
  if (!existing) {
    registry.set(key, entry);
    watchIncident(cache, client, scope, incident, entry.controller.signal, next => {
      entry.state = next;
      for (const fn of entry.listeners) fn();
    });
  }
  return () => {
    entry.listeners.delete(notify);
    if (!entry.listeners.size) {
      registry.delete(key);
      entry.controller.abort();
    }
  };
}

export function useLiveIncident(client: Gateway, { actor, agency, channel }: Scope, incident: string, active = true) {
  const cache = useQueryClient();
  const key = JSON.stringify([actor, agency, channel, incident]);
  const attach = useCallback((notify: () => void) => {
    if (!active) return () => undefined;
    return listen(cache, client, { actor, agency, channel }, incident, key, notify);
  }, [client, actor, agency, channel, incident, cache, key, active]);
  return useSyncExternalStore(attach, (): LiveState => active ? streams.get(cache)?.get(key)?.state ?? "connecting" : "stale");
}

// One review hint per incident. A fresh CS-05 read is required before showing movement state.
export function useReviewTrack(scope: Scope, incident: string) {
  return useQuery<string>({ queryKey: [{ ...scope, incident }, "reviewTrack"], queryFn: skipToken, gcTime: 0 }).data;
}
