import type { Gateway } from "./client";
import { catchUpPage, frames } from "./frames";
import { ApiError } from "./problem";

const path = "/api/v1/incidents/{incident_id}/events";
export type LiveState = "connecting" | "live" | "stale" | "denied";

interface Options {
  client: Gateway;
  incident: string;
  signal: AbortSignal;
  review?: (track: string) => void;
  update: (state: LiveState) => void;
  refresh: (reset: boolean) => Promise<void>;
}

async function catchUp({ client, incident, signal, refresh, review }: Options, since: string) {
  let cursor = since;
  for (let count = 0; count < 10; count++) {
    const { data } = await client.GET(path, {
      params: { path: { incident_id: incident }, query: { limit: 25 } },
      // Sending bigint as a JS number would round the server cursor.
      querySerializer: () => "since=" + cursor + "&limit=25",
      headers: { Accept: "application/json" }, parseAs: "text", signal,
    });
    if (!data) throw new Error("Missing catch-up");
    const result = catchUpPage(data, incident, cursor);
    signal.throwIfAborted();
    if (result.events.length || result.resync_required) await refresh(result.resync_required);
    signal.throwIfAborted();
    if (!result.resync_required) {
      for (const event of result.events) {
        if (event.type === "track.stationary" && typeof event.payload.track_id === "string") review?.(event.payload.track_id);
      }
    }
    cursor = result.next_since;
    if (result.resync_required || result.events.length < 25) break;
  }
  return cursor;
}

export function denied(error: unknown) {
  return error instanceof ApiError && [401, 403, 404].includes(error.status);
}

export class IncidentAccessLost extends Error {}

export function subscribe(options: Options) {
  const { client, incident, signal, refresh, update } = options;
  let cursor: string | undefined;
  let retry = 3000;
  let attempts = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  signal.addEventListener("abort", () => { clearTimeout(timer); }, { once: true });

  let stale = false;
  async function reconcile(reset: boolean) {
    try {
      await refresh(reset);
      stale = false;
    } catch (error) {
      if (error instanceof IncidentAccessLost) throw error;
      // A child query retains its own error. Keep reading this authorized stream.
      stale = true;
      if (!signal.aborted) update("stale");
    }
  }

  async function connect() {
    if (cursor !== undefined) cursor = await catchUp({ ...options, refresh: reconcile }, cursor);
    signal.throwIfAborted();
    const { data, response } = await client.GET(path, {
      params: { path: { incident_id: incident }, header: { "last-event-id": cursor } },
      headers: { Accept: "text/event-stream" }, parseAs: "stream", signal,
    });
    if (!data || response.headers.get("content-type")?.split(";")[0] !== "text/event-stream") {
      throw new Error("Missing stream");
    }
    let opening = true;
    for await (const event of frames(data, incident)) {
      signal.throwIfAborted();
      retry = event.retry ?? retry;
      const reset = event.kind === "resync";
      const recovering = stale;
      if (reset || opening || recovering || (event.kind === "event" && (cursor === undefined || BigInt(event.id) > BigInt(cursor)))) {
        await reconcile(reset);
      }
      signal.throwIfAborted();
      if (reset || cursor === undefined || BigInt(event.id) > BigInt(cursor)) {
        cursor = event.id;
        if (event.kind === "event" && typeof event.track === "string") options.review?.(event.track);
      }
      if (reset) break;
      if ((opening || recovering) && !stale) update("live");
      opening = false;
      attempts = 0;
    }
    throw new Error("Stream interrupted");
  }

  function start() {
    if (signal.aborted) return;
    connect().catch((error: unknown) => {
      if (signal.aborted) return;
      if (error instanceof IncidentAccessLost || denied(error)) {
        update("denied");
        return;
      }
      update("stale");
      // A transport without streaming support can still reconcile authorized JSON pages.
      cursor ??= "0";
      const delay = Math.max(error instanceof ApiError ? error.retryAfterMs ?? 0 : 0,
        retry, Math.min(30000, 1000 * 2 ** Math.min(5, attempts++)));
      timer = setTimeout(start, delay + Math.floor(Math.random() * 1000));
    });
  }
  start();
}
