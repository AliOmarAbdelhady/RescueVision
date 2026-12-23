import { SendHorizontal, ArrowUpDown, Circle, MapPin, ShieldCheck, TriangleAlert, X } from "lucide-react";
import { useState } from "react";
import { ApiError, missions, routes, teams, useScopeChanges, type components, type RouteOption } from "@rescuevision/api";
import { distance, minutes } from "@rescuevision/i18n";
import { Action, Select, Skeleton } from "@rescuevision/ui";
import { describe, fill } from "../common";
import type { Props } from "../incidents/manage";
import { dispatchable, guidance, selectedMission, type Guidance } from "./guidance";
import { type Place, type Point } from "./model";
import { Steps } from "./steps";
import { OptionsGhost } from "./ghost";

type Request = components["schemas"]["Request"];
type Option = Omit<RouteOption, "coordinates">;
export type End = "start" | "end";
export interface Trip { start?: Place; end?: Place; vehicle?: string; picking?: End }

export function request({ start, end, vehicle }: Trip): Request | undefined {
  if (!start || !end || !vehicle) return;
  const target = end.layer === "case" ? { destination_case_id: end.id } : end.layer === "facility" ? { destination_facility_id: end.id } :
    { destination: { lon: end.at[0], lat: end.at[1] } };
  return { algorithm: "ASTAR", vehicle_id: vehicle, origin: { lon: start.at[0], lat: start.at[1] }, ...target };
}

const box = "min-block-11 inline-full min-inline-0 rounded-lg border border-border bg-field px-3 text-start text-sm text-fg focus-visible:outline-2 focus-visible:outline-accent";

export function useFleet({ client, user }: Pick<Props, "client" | "user">) {
  const [resources] = useState(() => teams(client, user));
  const query = resources.useVehicles();
  const list = query.data?.pages.flatMap(page => page.items).filter(row => row.agency_id === user.agency?.id && row.status !== "OUT_OF_SERVICE" &&
    row.vehicle_type !== "DRONE") ?? [];
  return { list, loading: query.isLoading, ready: query.isSuccess };
}

// The question is known; only its answers are on the way.
function SelectGhost({ label, loading }: { label: string; loading: string }) {
  return <Skeleton label={loading}><div className="grid gap-1 text-sm font-medium">{label}<Select value="" onChange={() => undefined}><option value="" /></Select></div></Skeleton>;
}

function Send({ client, scope, user, locale, incident, trip, option }: Props & { incident: string; trip: Trip; option?: Option }) {
  const { t } = locale;
  const [api] = useState(() => missions(client, scope, incident));
  const query = api.useMissions();
  const rows = query.data?.pages.flatMap(page => page.items) ?? [];
  const open = rows.filter(row => dispatchable(row, user.agency?.id));
  const [target, choose] = useState(trip.end?.mission ?? "");
  const mission = selectedMission(rows, user.agency?.id, target);
  const ready = guidance("live", query) === "live";
  const [state, move] = useState<{ busy?: boolean; note?: string; failed?: boolean }>({});
  const after = useScopeChanges(scope);
  const body = request(trip);
  if (!option || !open.length || !body) return null;
  async function send(plan: Request) {
    if (!ready || !mission || !option || state.busy) return;
    move({ busy: true });
    try {
      await routes(client, scope, incident, mission).save({ ...plan, mission_id: mission }, option.rank, option.segment_ids);
      move({ note: t("mapSent") });
      await after();
    } catch (error) {
      move({ note: describe(locale, error).message, failed: true });
    }
  }
  return <div className="grid gap-2 border-bs border-border pbs-3">
    {query.isLoading ? <SelectGhost label={t("mapSendTo")} loading={t("loading")} /> : <label className="grid gap-1 text-sm font-medium">{t("mapSendTo")}
      <Select value={mission} disabled={!ready || state.busy} onChange={event => { choose(event.currentTarget.value); move({}); }}>
        <option value="">{t("mapChooseMission")}</option>
        {open.map(row => <option key={row.id} value={row.id}>{row.code} · {row.title}</option>)}
      </Select>
    </label>}
    <Action icon={SendHorizontal} label={t(state.busy ? "loading" : "mapSend")} disabled={!mission || !ready || state.busy} onPress={() => { void send(body); }} />
    {state.note && <p role={state.failed ? "alert" : "status"} className={"text-sm font-medium " + (state.failed ? "text-severity-critical" : "text-status-ok")}>{state.note}</p>}
  </div>;
}

interface PlannerProps extends Props {
  incident: string; trip: Trip; change: (next: Trip) => void; close: () => void; show: (at: Point) => void;
  options: readonly Option[]; rank?: number; choose: (rank: number) => void; state: { connection: Guidance; error: Error | null; none: boolean };
}
export function Planner({ trip, change, close, show, options, rank, choose, state, ...props }: PlannerProps) {
  const { locale } = props;
  const { t } = locale;
  const fleet = useFleet(props);
  const chosen = options.find(row => row.rank === rank);
  const fastest = Math.min(...options.map(row => row.est_travel_s));
  const field = (end: End, label: string, Icon: typeof Circle) => <div className="flex min-inline-0 items-center gap-2">
    <Icon aria-hidden className={"block-4 inline-4 shrink-0 " + (end === "end" ? "text-severity-critical" : "text-accent")} />
    <button type="button" aria-pressed={trip.picking === end} aria-label={label + ": " + (trip[end]?.title ?? t("mapPick"))}
      className={box + " cursor-pointer truncate aria-pressed:border-accent"} onClick={() => { change({ ...trip, picking: end }); }}>
      {trip[end] && trip.picking !== end ? trip[end].title : <span className="text-fg-muted">{label} · {t("mapPick")}</span>}
    </button>
  </div>;
  return <section aria-label={t("mapDirections")} className="grid min-inline-0 gap-3">
    <div className="flex items-center justify-between">
      <h3 className="text-base font-semibold">{t("mapDirections")}</h3>
      <button type="button" aria-label={t("mapClose")} title={t("mapClose")} onClick={close} className="grid block-9 inline-9 cursor-pointer place-items-center rounded-full hover:bg-field"><X aria-hidden className="block-5 inline-5" /></button>
    </div>
    <div className="flex items-center gap-1">
      <div className="grid min-inline-0 flex-1 gap-2">{field("start", t("mapStart"), Circle)}{field("end", t("mapEnd"), MapPin)}</div>
      <button type="button" aria-label={t("mapSwap")} title={t("mapSwap")} disabled={!trip.start && !trip.end}
        onClick={() => { change({ ...trip, start: trip.end, end: trip.start, picking: undefined }); }}
        className="grid block-11 inline-9 shrink-0 cursor-pointer place-items-center rounded-lg hover:bg-field disabled:opacity-60"><ArrowUpDown aria-hidden className="block-5 inline-5" /></button>
    </div>
    {fleet.loading ? <SelectGhost label={t("mapVehicle")} loading={t("loading")} /> : fleet.ready && !fleet.list.length ? <p role="status" className="text-sm">{t("mapNoVehicle")}</p> :
      <label className="grid gap-1 text-sm font-medium">{t("mapVehicle")}
        <Select value={trip.vehicle ?? ""} onChange={event => { change({ ...trip, vehicle: event.currentTarget.value }); }}>
          {fleet.list.map(row => <option key={row.id} value={row.id}>{row.call_sign} · {t(row.vehicle_type)}</option>)}
        </Select>
      </label>}
    {state.connection === "stale" && !state.error && <p role="alert" className="text-sm">{t("routeUnavailable")}</p>}
    {state.connection === "connecting" && <Skeleton label={t("loading")}><OptionsGhost /></Skeleton>}
    {state.error && <p role="alert" className="text-sm font-medium text-severity-critical">{state.error instanceof ApiError && state.error.code === "route_context_missing" ? t("mapOffStreets") : describe(locale, state.error).message}</p>}
    {state.none && <p role="alert" className="text-sm font-medium text-severity-critical">{t("planNone")}</p>}
    {options.length > 0 && <ul className="grid gap-2">{options.map(row => <li key={row.rank}>
      <button type="button" aria-pressed={row.rank === rank} onClick={() => { choose(row.rank); }}
        className="grid inline-full cursor-pointer gap-0.5 rounded-lg border border-border bg-field/55 px-3 py-2 text-start hover:bg-field focus-visible:outline-2 focus-visible:outline-accent aria-pressed:border-accent aria-pressed:bg-accent/10">
        <span className="flex items-baseline justify-between gap-2">
          <strong className="text-lg tabular-nums">{minutes(locale, row.est_travel_s)}</strong>
          <span className="text-sm text-fg-muted tabular-nums">{distance(locale, row.length_m)}</span>
        </span>
        <span className="text-xs text-fg-muted">{row.est_travel_s <= fastest ? t("mapFastest") : row.est_travel_s - fastest < 45 ? t("mapSame") :
          fill(t("mapSlower"), { n: minutes(locale, row.est_travel_s - fastest) })}</span>
        {row.unverified.length > 0 && <span className="flex items-center gap-1 text-xs font-medium text-severity-high"><TriangleAlert aria-hidden className="block-3 inline-3 shrink-0" />{t("mapUnchecked")}</span>}
      </button>
    </li>)}</ul>}
    {chosen && <>
      <p className="flex items-start gap-2 text-xs text-fg-muted"><ShieldCheck aria-hidden className="block-4 inline-4 shrink-0 text-status-ok" />{t("mapAvoids")}</p>
    </>}
    {trip.start && trip.end && trip.vehicle && <Send key={JSON.stringify([trip.start.id, trip.end.id, trip.vehicle, rank])}
      {...props} trip={trip} option={chosen} />}
    {chosen && <Steps steps={chosen.steps} end={trip.end?.title ?? ""} locale={locale} show={show} />}
  </section>;
}
