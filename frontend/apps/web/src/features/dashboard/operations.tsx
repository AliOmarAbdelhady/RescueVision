import { MapPinned } from "lucide-react";
import { useSearch } from "@tanstack/react-router";
import { alerts, cases, missions, sos, useIncident, useIncidents, useLiveIncident } from "@rescuevision/api";
import { Bone, Skeleton, RecoveryBoundary } from "@rescuevision/ui";
import { lazy, Suspense, type ReactNode } from "react";
import { LiveMapGhost } from "../livemap/ghost";
import { guidance } from "../livemap/guidance";
import { FeedWait } from "./ghost";
import { Connection, MetricCards, OverviewFrame } from "./frame";
import { Incidents } from "../incidents/incidents";
import type { Props } from "../incidents/incident-controls";
import { incidentSearch } from "../incidents/search";

const LiveMap = lazy(() => import("../livemap/live-map"));

type Context = Pick<Props, "client" | "scope" | "locale" | "user">;
interface Query { isLoading: boolean; isSuccess: boolean; isFetchedAfterMount: boolean; hasNextPage: boolean; data?: { pages: { items: unknown[] }[] } }

function total(locale: Props["locale"], query?: Query) {
  if (!query?.isSuccess || !query.isFetchedAfterMount || !query.data) return "—";
  const count = query.data.pages.reduce((n, page) => n + page.items.length, 0);
  return count.toLocaleString(locale.locale) + (query.hasNextPage ? "+" : "");
}

function Count({ locale, query }: { locale: Props["locale"]; query?: Query }) {
  return query?.isLoading || (query?.isSuccess && !query.isFetchedAfterMount) ?
    <Skeleton label={locale.t("loading")}><Bone>—</Bone></Skeleton> : <bdi>{total(locale, query)}</bdi>;
}

function Metrics({ locale, active, values, waiting }: Pick<Context, "locale"> & { active: Query; values?: Query[]; waiting?: boolean }) {
  return <MetricCards locale={locale} value={index => index && waiting ? <Bone>—</Bone> :
    <Count locale={locale} query={index ? values?.[index - 1] : active} />} />;
}

function IncidentMetrics({ client, scope, locale, id, active }: Omit<Context, "user"> & { id: string; active: Query }) {
  const open = cases(client, scope, id).useCases(true);
  const emergency = sos(client, scope, id).useAlerts();
  const work = missions(client, scope, id).useMissions();
  const warnings = alerts(client, scope, id).useAlerts("ACTIVE");
  return <Metrics locale={locale} active={active} values={[open, emergency, work, warnings]} />;
}

function ActivityFeed({ client, scope, locale, id }: Omit<Context, "user"> & { id: string }) {
  const query = alerts(client, scope, id).useAlerts("ACTIVE");
  const waiting = query.isLoading || (query.isSuccess && !query.isFetchedAfterMount);
  if (!waiting && !query.isSuccess) return null;
  const rows = waiting ? [] : query.data?.pages.flatMap(page => page.items).slice(0, 3) ?? [];
  if (!waiting && !rows.length) return null;
  return <section className="grid gap-3 border-bs border-border p-4">
    <h3>{locale.t("alertActive")}</h3>
    {waiting && <Skeleton label={locale.t("loading")}><FeedWait /></Skeleton>}
    {rows.map(row => <article key={row.id} className="grid gap-1 border-s-2 border-severity-high ps-3 text-sm">
      <bdi className="font-medium">{row.title}</bdi>
      <time className="text-xs text-fg-muted" dateTime={row.triggered_at}>{new Date(row.triggered_at).toLocaleString(locale.locale)}</time>
    </article>)}
  </section>;
}

export function Operations({ client, user, locale, inbox, children }: Pick<Props, "user" | "client" | "locale"> & { inbox?: ReactNode; children: ReactNode }) {
  const scope = { channel: "web", actor: user.id, agency: user.agency?.id } as const;
  const selection = useSearch({ strict: false, select: incidentSearch });
  const active = useIncidents(client, scope, { status: "ACTIVE" });
  const list = useIncidents(client, scope, { status: selection.status });
  const source = selection.status ? list : active;
  const item = source.isSuccess && source.isFetchedAfterMount ? source.data.pages[0]?.items.find(row => row.capabilities.operations) : undefined;
  const props = { client, scope, locale, user, active, inbox };
  if (selection.incident) return <>{children}{inbox}</>;
  if (item && user.permissions.includes("incident.view")) return <CurrentOverview {...props} id={item.id} />;
  return <Overview {...props} waiting={source.isLoading} preview={source.isLoading ? <MapWait user={user} locale={locale} /> : <p role="status" data-vacant="" className="grid place-content-center justify-items-center gap-3 rounded-lg border border-border p-6 text-center text-fg-muted">
    <MapPinned aria-hidden />{locale.t(source.isPending ? "loading" : source.isError ? "mapUnavailable" : selection.status ? "noRecords" : "noActiveMap")}
  </p>} />;
}

function MapWait({ user, locale }: Pick<Context, "user" | "locale">) {
  return <><Connection /><LiveMapGhost locale={locale} planner={user.agency !== null && user.permissions.includes("route.plan")} /></>;
}

interface OverviewProps extends Context { active: Query; inbox?: ReactNode }

function CurrentOverview({ id, ...props }: OverviewProps & { id: string }) {
  const { client, scope, user, locale } = props;
  const live = useLiveIncident(client, scope, id);
  const detail = useIncident(client, scope, id);
  const item = detail.isFetchedAfterMount && detail.data?.pages[0];
  if (live === "denied" || detail.isError || !item || !item.capabilities.operations) {
    const unavailable = live === "denied" || detail.isError || detail.fetchStatus === "paused";
    return <Overview {...props} waiting={!unavailable && detail.isLoading} preview={!unavailable && detail.isLoading ? <MapWait user={user} locale={locale} /> : <p role="status">{locale.t(unavailable ? "mapUnavailable" : item ? "headerOnly" : "loading")}</p>} />;
  }
  const writable = !item.is_historical && item.status !== "CLOSED" && item.participation_status === "ACTIVE";
  return <Overview {...props} item={item} preview={<>
    <Connection>{locale.t(live)}</Connection>
    <Suspense fallback={<LiveMapGhost locale={locale} planner={writable && user.permissions.includes("route.plan")} />}>
      <LiveMap key={item.id} client={client} scope={scope} user={user} locale={locale} incident={item.id}
        connection={guidance(live, detail)} writable={writable} />
    </Suspense>
  </>} />;
}

function Overview({ active, item, inbox, preview, waiting, ...context }: OverviewProps & { item?: { id: string; name: string }; preview: ReactNode; waiting?: boolean }) {
  const { client, locale, user } = context;
  return <OverviewFrame locale={locale} name={item?.name ?? (waiting && <Bone words={6} />)}
    metrics={item ? <IncidentMetrics key={item.id} {...context} id={item.id} active={active} /> : <Metrics active={active} locale={locale} waiting={waiting} />}
    list={<RecoveryBoundary locale={locale}><Incidents client={client} user={user} locale={locale} /></RecoveryBoundary>}
    map={<RecoveryBoundary locale={locale}>{preview}</RecoveryBoundary>}
    feed={<>{inbox}{item && <ActivityFeed key={item.id} {...context} id={item.id} />}</>} />;
}
