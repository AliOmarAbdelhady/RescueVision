import { MapPinned, RefreshCw, Route, Save } from "lucide-react";
import { lazy, Suspense, useRef, useState } from "react";
import { z } from "zod";
import { ApiError, routes, teams, type Routes, type components } from "@rescuevision/api";
import { Skeleton, Action, Command, Invalid, RecoveryBoundary } from "@rescuevision/ui";
import { ascii, describe, fill, Results } from "../common";
import { degrees, pick, point, pointFields, type Locale, type Props } from "./manage";
import { RoutePath } from "./routes";
import { Knob, MapGhost } from "../ghosts";

const Comparison = lazy(() => import("./comparison"));

type Request = components["schemas"]["Request"];
interface Options { request: Request; plan: Awaited<ReturnType<Routes["plan"]>> }
const algorithms = ["ASTAR", "DIJKSTRA"] as const;
const targets = ["planPoint", "planCase", "planFacility"] as const;
const uuid = z.union([z.literal(""), z.uuid()]);
const coordinate = z.union([z.literal(""), degrees]);

function destination(values: Record<string, string>, t: Locale["t"]) {
  const lat = ascii(values.endLat), lon = ascii(values.endLon);
  const id = values.target;
  if (values.type === "planPoint" && !id && lat && lon) {
    if (Math.abs(Number(lat)) > 90 || Math.abs(Number(lon)) > 180) throw new Invalid({ endLon: t("errors.invalid_geometry") });
    return { destination: { lat: Number(lat), lon: Number(lon) } };
  }
  if (id && !lat && !lon && values.type === "planCase") return { destination_case_id: id };
  if (id && !lat && !lon && values.type === "planFacility") return { destination_facility_id: id };
  throw new Invalid({ type: t("planEmpty") });
}

interface PlannerProps extends Props { incident: string; mission: string; caseId?: string }

export function Planner({ client, user, locale, scope, incident, mission, caseId }: PlannerProps) {
  const { t } = locale;
  const [api] = useState(() => routes(client, scope, incident, mission));
  const [resources] = useState(() => teams(client, user));
  const query = resources.useVehicles();
  const fleet = query.data?.pages.flatMap(page => page.items).filter(row =>
    row.status !== "OUT_OF_SERVICE" && row.agency_id === user.agency?.id) ?? [];
  const [result, show] = useState<Options>();
  const [map, toggle] = useState(false);
  const [rank, choose] = useState<number>();
  const [message, notify] = useState("");
  const [busy, wait] = useState(false);
  const saving = useRef(false);
  const after = api.useChanges();
  const command = { locale, describe: (error: unknown) => describe(locale, error), after: () => Promise.resolve() };
  function clear() { toggle(false); choose(undefined); show(undefined); }
  async function save() {
    const selection = result?.plan.options.find(row => row.rank === rank);
    if (!result || !selection || saving.current) return;
    saving.current = true;
    wait(true);
    try {
      await api.save(result.request, selection.rank, selection.segment_ids);
      clear();
      notify(t("planSaved"));
      await after();
    } catch (error) {
      clear();
      notify(describe(locale, error).message);
      if (error instanceof ApiError && error.status === 409) await after();
    } finally {
      wait(false);
      saving.current = false;
    }
  }
  return <section aria-label={t("planRoute")} className="grid gap-2">
    {message && <p role="status">{message}</p>}
    <Results locale={locale} query={query} pending={<Knob size="md" icon={Route} />}>
      {query.isSuccess && !result && <Command icon={Route} {...command} label={t("planRoute")} inputs={[
        pick(t, "algorithm", t("planAlgorithm"), algorithms, "ASTAR"),
        { key: "vehicle", label: t("vehicle"), limit: 36, schema: z.union([z.literal("assigned"), z.uuid()]), choices: [
          { value: "assigned", label: t("planAssigned") }, ...fleet.map(row => ({ value: row.id, label: row.call_sign })),
        ] },
        ...pointFields(t), pick(t, "type", t("planDestination"), targets, caseId ? "planCase" : "planPoint"),
        { key: "endLat", label: t("planLat"), limit: 12, schema: coordinate },
        { key: "endLon", label: t("planLon"), limit: 12, schema: coordinate },
        { key: "target", initial: caseId ?? "", label: t("planId"), limit: 36, schema: uuid },
      ]} run={async values => {
        notify("");
        const [lon, lat] = point(t, values);
        const request: Request = { algorithm: z.enum(algorithms).parse(values.algorithm), mission_id: mission,
          origin: { lon, lat }, ...destination(values, t), ...(values.vehicle === "assigned" ? {} : { vehicle_id: values.vehicle }) };
        show({ request, plan: await api.plan(request) });
        return t("planReady");
      }} />}
      {query.isSuccess && query.fetchStatus === "idle" && result && <>
        {result.plan.options.length > 0 && <>
          <Action icon={MapPinned} expanded={map} label={t(map ? "compareClose" : "compareRoutes")} variant="secondary" onPress={() => { toggle(!map); }} />
          {map && <RecoveryBoundary locale={locale}>
            <Suspense fallback={<Skeleton label={t("loading")}><MapGhost /></Skeleton>}>
              <Comparison locale={locale} client={client} incident={incident} scope={scope} options={result.plan.options} />
            </Suspense>
          </RecoveryBoundary>}
        </>}
        {!result.plan.options.length && <>
          <p role="alert">{t("planNone")}</p>
          <h5>{t("planBlocks")}</h5>
          <ul>{result.plan.blocking_segments.map(id => <li key={id}>{fill(t("roadId"), { id: String(id) })}</li>)}</ul>
        </>}
        {result.plan.options.map(row => <article data-selected={rank === row.rank || undefined} className="grid min-inline-0 gap-3 rounded-lg border border-border bg-surface p-4 data-selected:border-gold" key={row.rank}>
          <h5 className="text-sm font-semibold text-fg-muted">{fill(t("routeRank"), { rank: row.rank.toLocaleString(locale.locale) })}</h5>
          <RoutePath row={row} locale={locale} />
          <Action icon={Route} variant={rank === row.rank ? "primary" : "secondary"} disabled={busy}
            label={fill(t("planSelect"), { rank: row.rank.toLocaleString(locale.locale) })}
            onPress={() => { choose(row.rank); }} />
          {rank === row.rank && <Action icon={Save} label={t(busy ? "loading" : "planSave")} disabled={busy}
            onPress={() => { save().catch((error: unknown) => { notify(describe(locale, error).message); }); }} />}
        </article>)}
        <Action icon={RefreshCw} label={t("planAgain")} disabled={busy} variant="secondary" onPress={clear} />
      </>}
    </Results>
  </section>;
}
