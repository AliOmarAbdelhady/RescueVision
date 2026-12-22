import { Skeleton } from "@rescuevision/ui";
import { Maximize, Route } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { mine, usePreset } from "@rescuevision/api";
import { board } from "@rescuevision/api/src/board";
import type { Props } from "../incidents/manage";
import { webgl } from "../map/canvas";
import { activeRoute, guidance, type Guidance } from "./guidance";
import { PlaceCard } from "./card";
import { LayerPanel, SearchBox } from "./controls";
import { Flag, Markers, type Mark } from "./markers";
import { MissionRoute } from "./mission-route";
import { framing, mapDuration } from "../map/layout";
import { describePlace, describeUnit, extent, frame, layers, shown, type LayerName, type Place, type Point } from "./model";
import { Photographs, type View } from "./photos";
import { Planner, request, useFleet, type End, type Trip } from "./planner";
import { Stage, type Surface, type Tap } from "./stage";

const pinned: readonly Place["layer"][] = ["case", "sos", "unit", "mission", "facility", "hazard", "alert", "asset"];
const chip = "flex min-block-11 cursor-pointer items-center gap-2 rounded-xl border border-border bg-glass px-4 text-sm font-semibold shadow-panel hover:bg-field focus-visible:outline-2 focus-visible:outline-accent";
const none: never[] = [];

export default function LiveMap(props: Props & { incident: string; writable: boolean; connection: Guidance }) {
  const { client, scope, user, locale, incident, writable } = props;
  const { t } = locale;
  const [api] = useState(() => board(client, scope, incident));
  const [own] = useState(() => mine(client, scope));
  const planner = writable && user.permissions.includes("route.plan");
  const crew = user.role_code === "FIELD_RESPONDER";
  const query = api.useBoard();
  const connection = guidance(props.connection, query);
  const units = api.useUnits().data;
  const photographs = api.usePhotographs().data;
  const fleet = useFleet(props);
  const assigned = own.useMine().data?.pages.flatMap(page => page.items)
    .find(row => crew && row.incident_id === incident && row.status !== "COMPLETED" && row.status !== "CANCELLED");

  const shell = useRef<HTMLElement>(null);
  const [surface, open] = useState<Surface>();
  const accent = usePreset(client, scope).data?.layout.accent;
  const [filter, show] = useState<readonly LayerName[]>();
  const visible = useMemo(() => filter ?? shown(accent), [filter, accent]);
  const [raised, raise] = useState(false);
  const [view, look] = useState<View>("streets");
  const [blurred, blur] = useState(false);
  const [place, choose] = useState<Place>();
  const [trip, plan] = useState<Trip>();
  const [picked, pick] = useState<number>();
  const [followed, follow] = useState<{ mission: string; title: string } | null>();
  const [drawn] = useState(webgl);

  const features = query.isFetchedAfterMount && !query.isError ? query.data ?? none : none;
  const marks = useMemo<Mark[]>(() => [
    ...features.filter(row => row.properties.layer !== "area").map(feature => ({ feature, place: describePlace(locale, feature) })),
    ...(units ?? []).map(row => ({ place: describeUnit(locale, row) })),
  ], [features, units, locale]);
  const counts = useMemo(() => {
    const total: Partial<Record<LayerName, number>> = {};
    for (const { place: { layer } } of marks) if (layer !== "point") total[layer] = (total[layer] ?? 0) + 1;
    return total;
  }, [marks]);
  const places = useMemo(() => marks.filter(({ place: row }) => row.layer !== "building").map(row => row.place), [marks]);
  // Keep a chosen unit's card and pin current while it moves.
  const current = place && (marks.find(row => row.place.layer === place.layer && row.place.id === place.id)?.place ?? place);

  const vehicle = trip && (trip.vehicle ?? (fleet.list.find(row => row.call_sign === trip.start?.unit?.call_sign) ?? fleet.list[0])?.id);
  const journey = trip && { ...trip, vehicle };
  const body = planner && journey ? request(journey) : undefined;
  const directions = api.useDirections(body);
  const planning = body ? guidance(connection, directions) : connection;
  const choices = body && directions.data ? directions.data.options : none;
  const options = planning === "live" ? choices : none;
  const rank = choices.find(row => row.rank === picked)?.rank ?? choices[0]?.rank;
  const sent = followed === undefined && assigned && !trip ? { mission: assigned.id, title: assigned.title } : followed ?? undefined;
  const route = api.useMissionRoute(sent?.mission, crew);
  const routing = guidance(connection, route);
  const active = activeRoute(routing, route.data);
  const lines = useMemo(() => trip ? options : active ? [{ rank: 1, coordinates: active.coordinates }] : none, [trip, options, active]);

  const line = lines.find(row => row.rank === (trip ? rank : 1))?.coordinates;
  const journeyOpen = Boolean(trip ?? sent);
  const framed = useRef<typeof line>(undefined);
  // Frame the whole journey beside the panel whenever it changes.
  useEffect(() => {
    if (!journeyOpen) framed.current = undefined;
    if (line === framed.current) return;
    const area = line && extent(line);
    if (!area || !surface) return;
    framed.current = line;
    const dock = shell.current?.querySelector<HTMLElement>("[data-dock]");
    surface.map.fitBounds(area, { padding: framing(dock ?? surface.map.getContainer()), duration: mapDuration("camera"), maxZoom: 17 });
  }, [surface, line, locale, journeyOpen]);
  // While one journey is open, the other crews' routes step back so it reads clearly.
  const hideRoutes = connection !== "live" || Boolean(sent ?? body);
  const onMap = useMemo(() => hideRoutes ? visible.filter(name => name !== "route") : visible, [visible, hideRoutes]);
  const go = (at: Point) => { surface?.map.flyTo({ center: at, zoom: Math.max(17, surface.map.getZoom()), duration: mapDuration("camera") }); };
  const box = useMemo(() => frame(features), [features]);
  const fit = () => { if (box && surface) surface.map.fitBounds(box, { padding: framing(shell.current ?? surface.map.getContainer()), duration: mapDuration("camera"), maxZoom: 17 }); };

  function take(next: Place) {
    if (trip?.picking) {
      const end = trip.picking, other: End = end === "start" ? "end" : "start";
      plan({ ...trip, [end]: next, picking: trip[other] ? undefined : other });
      pick(undefined);
      return;
    }
    choose(next);
  }
  function tap({ at, id, rank: line, street }: Tap) {
    if (line !== undefined && trip && !trip.picking) { pick(line); return; }
    const hit = marks.find(row => row.place.id === id)?.place;
    // A building, road or area is chosen by what it is, but the exact spot clicked is what gets routed to.
    if (hit) take({ ...hit, at });
    else take({ id: at.join(), layer: "point", at, title: street ?? t("mapPin"), detail: street ? [t("mapPin")] : [] });
  }
  function start(end: End) {
    if (!current) return;
    follow(null);
    const other: End = end === "start" ? "end" : "start";
    const before = trip ?? {};
    plan({ ...before, [end]: current, picking: before[other] ? undefined : other });
    choose(undefined);
    pick(undefined);
  }
  if (!drawn) return <p role="status">{t("mapUnavailable")}</p>;
  if (query.isError) return <p role="alert">{t("mapUnavailable")}</p>;
  const looks: View[] = ["streets", ...(photographs?.before ? ["before" as const] : []), ...(photographs?.after ? ["after" as const] : [])];
  const side = trip && planner ? <Planner {...props} trip={journey ?? trip} change={next => { plan(next); pick(undefined); }} close={() => { plan(undefined); }}
    show={go} options={options} rank={rank} choose={pick}
    state={{ connection: planning, error: body ? directions.error : null, none: Boolean(body) && planning === "live" && !options.length }} /> :
    current ? <PlaceCard place={current} locale={locale} close={() => { choose(undefined); }} plan={planner ? start : undefined}
      route={current.mission && !crew ? () => { follow({ mission: current.mission ?? "", title: current.title }); choose(undefined); } : undefined} /> :
      sent ? <MissionRoute connection={routing} query={route} title={sent.title} own={crew} locale={locale} show={go} close={() => { follow(null); }} /> : undefined;

  return <section ref={shell} id="live_map" tabIndex={-1} aria-label={t("liveMap")} className="@container relative scroll-p-15 block-176 min-inline-0 overflow-hidden rounded-xl border border-border bg-surface text-fg">
    <Stage shell={shell} locale={locale} label={t("liveMap")} box={box} raised={raised} features={features} visible={onMap} plan={lines} chosen={trip ? rank : 1} tap={tap} surface={surface} open={open}>
      {surface && <>
        <Markers surface={surface} selected={current?.id} select={next => { take(next); }}
          marks={marks.filter(({ place: { layer } }) => pinned.includes(layer) && layers.some(name => name === layer && visible.includes(name)))} />
        {current?.layer === "point" && <Flag surface={surface} place={current} kind="point" />}
        {trip?.start && <Flag surface={surface} place={trip.start} kind="start" />}
        {trip?.end && <Flag surface={surface} place={trip.end} kind="end" />}
        {looks.length > 1 && <Photographs locale={locale} client={client} scope={scope} incident={incident} surface={surface} view={view} fail={blur} />}
      </>}
    </Stage>
    <div data-dock={side ? "open" : ""} className="pointer-events-none absolute inset-bs-3 inset-be-20 start-3 z-20 flex flex-col gap-2 inline-88">
      <div className="pointer-events-auto"><SearchBox locale={locale} places={places} choose={next => { take(next); go(next.at); }} /></div>
      {!side && <div className="pointer-events-auto flex flex-wrap gap-2">
        {planner && <button type="button" className={chip} onClick={() => { follow(null); plan({ picking: "start" }); }}><Route aria-hidden className="block-5 inline-5" />{t("mapDirections")}</button>}
        {assigned && <button type="button" className={chip} onClick={() => { follow(undefined); }}><Route aria-hidden className="block-5 inline-5" />{t("mapYourRoute")}</button>}
        <button type="button" className={chip} onClick={() => { fit(); }}><Maximize aria-hidden className="block-5 inline-5" />{t("mapFit")}</button>
      </div>}
      {side && <div className="pointer-events-auto min-block-0 overflow-y-auto overscroll-contain rounded-xl border border-border bg-glass p-4 shadow-panel backdrop-blur-panel">{side}</div>}
    </div>
    <div className="absolute inset-be-3 start-3 z-20 max-inline-full">
      <LayerPanel locale={locale} visible={visible} counts={counts} raised={raised} raise={raise} view={view} look={look} photographs={looks}
        toggle={name => { show(visible.includes(name) ? visible.filter(item => item !== name) : [...visible, name]); }} />
    </div>
    {query.isLoading && <Skeleton shape="overlay" label={t("loading")} />}
    {!query.isLoading && (query.isPending || !query.isFetchedAfterMount) && <p role="status" className="absolute inset-0 grid place-items-center">{t(query.fetchStatus === "paused" ? "mapUnavailable" : "loading")}</p>}
    {blurred && <p role="alert" className="absolute inset-be-20 start-3 z-20 rounded-lg bg-glass px-3 py-2 text-sm">{t("mapPhotoFailed")}</p>}
  </section>;
}
