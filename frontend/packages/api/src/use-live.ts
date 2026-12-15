import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { subscribe, type LiveState } from "./live";
import type { Gateway } from "./client";
import type { Scope } from "./pages";

export function useLiveIncident(client: Gateway, { actor, agency, channel }: Scope, incident: string) {
  const [state, update] = useState<LiveState>("connecting");
  const cache = useQueryClient();
  useEffect(() => {
    const controller = new AbortController();
    const scope = { actor, agency, channel };
    const target = { queryKey: [{ ...scope, incident }] };
    const list = { queryKey: [scope, "incidents"] };
    subscribe({
      client, incident, signal: controller.signal,
      update(next) {
        update(next);
        if (next === "denied") {
          cache.removeQueries(target);
          cache.removeQueries(list);
        }
      },
      async refresh(reset) {
        if (reset) await cache.resetQueries(target, { throwOnError: true });
        else await cache.invalidateQueries(target, { throwOnError: true });
        await cache.invalidateQueries(list);
      },
    });
    return () => { controller.abort(); };
  }, [client, actor, agency, channel, incident, cache]);
  return state;
}
