import { Activity, ClipboardList, ListChecks, MapPinned, Siren, TriangleAlert } from "lucide-react";
import { useSearch } from "@tanstack/react-router";
import { alerts, cases, missions, sos, useIncident, useIncidents, useLiveIncident } from "@rescuevision/api";
import { Skeleton, Bearing, RecoveryBoundary } from "@rescuevision/ui";
import { lazy, Suspense, type ReactNode } from "react";
import { guidance } from "../livemap/guidance";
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
  return query?.isLoading ? <Skeleton shape="count" label={locale.t("loading")} /> : <bdi>{total(locale, query)}</bdi>;
}

function Metrics({ locale, active, values = [] }: Pick<Context, "locale"> & { active: Query; values?: Query[] }) {
  const rows = [
    ["activeIncidents", MapPinned, "text-accent"], ["openCases", ClipboardList, "text-gold"],
    ["sosAlerts", Siren, "text-severity-critical"], ["missions", ListChecks, "text-status-ok"],
    ["alertActive", TriangleAlert, "text-severity-high"],
  ] as const;
  return <dl data-metrics="" className="grid grid-cols-2 gap-2 sm:grid-cols-5">
    {rows.map(([key, Icon, color], index) => <div key={key} className="flex min-inline-0 flex-wrap items-center gap-2 rounded-xl border border-border bg-glass px-4 py-3 shadow-rim">
      <dt className="me-auto flex items-center gap-2 text-sm font-medium">
        <span data-gauge="" className="relative grid block-8 inline-8 shrink-0 place-items-center rounded-full bg-field">
          <Bearing /><Icon className={"block-4 inline-4 " + color} aria-hidden />
        </span>{locale.t(key)}</dt>
      <dd className="text-2xl font-semibold tabular-nums"><Count locale={locale} query={index ? values[index-1] : active} /></dd>
    </div>)}
  </dl>;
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
  if (query.isLoading) return <Skeleton label={locale.t("loading")} />;
  if (!query.isSuccess || !query.isFetchedAfterMount) return null;
  const rows = query.data.pages.flatMap(page => page.items).slice(0, 3);
  if (!rows.length) return null;
  return <section className="grid gap-3 border-bs border-border p-4">
    <h3>{locale.t("alertActive")}</h3>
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
  return <Overview {...props} preview={source.isLoading ? <Skeleton shape="live" label={locale.t("loading")} /> : <p role="status" className="flex items-center gap-3 py-6 text-fg-muted">
    <MapPinned aria-hidden />{locale.t(source.isPending ? "loading" : source.isError ? "mapUnavailable" : selection.status ? "noRecords" : "noActiveMap")}
  </p>} />;
}

interface OverviewProps extends Context { active: Query; inbox?: ReactNode }

function CurrentOverview({ id, ...props }: OverviewProps & { id: string }) {
  const { client, scope, user, locale } = props;
  const live = useLiveIncident(client, scope, id);
  const detail = useIncident(client, scope, id);
  const item = detail.isFetchedAfterMount && detail.data?.pages[0];
  if (live === "denied" || detail.isError || !item || !item.capabilities.operations) {
    const unavailable = live === "denied" || detail.isError || detail.fetchStatus === "paused";
    return <Overview {...props} preview={!unavailable && detail.isLoading ? <Skeleton shape="live" label={locale.t("loading")} /> : <p role="status">{locale.t(unavailable ? "mapUnavailable" : item ? "headerOnly" : "loading")}</p>} />;
  }
  return <Overview {...props} item={item} preview={<>
    <p className="flex items-center gap-2 text-sm text-fg-muted"><Activity aria-hidden className="block-4 inline-4 text-accent" />{locale.t(live)}</p>
    <Suspense fallback={<Skeleton shape="live" label={locale.t("loading")} />}>
      <LiveMap key={item.id} client={client} scope={scope} user={user} locale={locale} incident={item.id}
        connection={guidance(live, detail)} writable={!item.is_historical && item.status !== "CLOSED" && item.participation_status === "ACTIVE"} />
    </Suspense>
  </>} />;
}

function Overview({ active, item, inbox, preview, ...context }: OverviewProps & { item?: { id: string; name: string }; preview: ReactNode }) {
  const { client, locale, user } = context;
  const { t } = locale;
  return <>
    <div className="grid gap-2">
      {item && <p className="flex flex-wrap items-baseline gap-2 text-sm text-fg-muted">{t("incidentActivity")} <bdi className="font-semibold text-fg">{item.name}</bdi></p>}
      {item ? <IncidentMetrics key={item.id} {...context} id={item.id} active={active} /> : <Metrics active={active} locale={locale} />}
    </div>
    <div data-overview="" className="grid min-inline-0 items-start gap-4">
      <section data-widget="dispatch" id="dispatch" aria-label={t("incidents")} className="min-inline-0">
        <RecoveryBoundary locale={locale}><Incidents client={client} user={user} locale={locale} /></RecoveryBoundary>
      </section>
      <section id="incident_map" tabIndex={-1} data-widget="incident_map" aria-label={t("incidentMap")} className="grid min-inline-0 gap-3">
        <h2 className="text-xl font-semibold">{t("incidentMap")}</h2>
        <RecoveryBoundary locale={locale}>
          {preview}
        </RecoveryBoundary>
      </section>
      <div data-activity="" className="min-inline-0 rounded-xl border border-border bg-glass shadow-rim">
        {inbox}
        {item && <ActivityFeed key={item.id} {...context} id={item.id} />}
      </div>
    </div>
  </>;
}
