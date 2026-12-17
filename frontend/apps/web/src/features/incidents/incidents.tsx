import { AlertBanner } from "./alerts";
import { lazy, Suspense, useState } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { ApiError, useLiveIncident, useReviewTrack, useIncident, useIncidents, type Gateway, type Profile, type Scope } from "@rescuevision/api";
import type { language } from "@rescuevision/i18n";
import { MapContent } from "../map/slot";
import { ZoneMap } from "../map/incident-map";
import { Action, RecoveryBoundary } from "@rescuevision/ui";
import { Declare, Manage } from "./manage";
import { MissionsPanel } from "./missions";
import { SosPanel } from "./sos";
import { PositionPanel } from "./positions";
import { Zones } from "./zones";
import { incidentSearch, statuses, type Selection } from "./search";

const CasePanel = lazy(async () => ({ default: (await import("./cases")).CasePanel }));
const HazardPanel = lazy(async () => ({ default: (await import("./hazards")).HazardPanel }));
const RoadPanel = lazy(async () => ({ default: (await import("./roads")).RoadPanel }));
const ReportPanel = lazy(() => import("./reports"));
const Inventory = lazy(() => import("./buildings"));
const EvidencePanel = lazy(() => import("./evidence"));
const Layers = lazy(() => import("./layers"));
const Captures = lazy(() => import("./captures"));
const Intake = lazy(() => import("./intake"));

interface Props {
  client: Gateway;
  locale: ReturnType<typeof language>;
  scope: Scope;
  user: Profile;
  selection: Selection;
  select: (selection: Selection) => void;
}

type Pages = ReturnType<typeof useIncident> | ReturnType<typeof useIncidents>;
function Controls({ query, locale }: { query: Pages; locale: Props["locale"] }) {
  const { t } = locale;
  const [failed, setFailed] = useState(false);
  function run(promise: Promise<unknown>) {
    setFailed(false);
    promise.catch(() => { setFailed(true); });
  }
  if (query.isPending) return <p role="status">{t("loading")}</p>;
  const error = query.error;
  const hidden = error instanceof ApiError && [401, 403, 404].includes(error.status);
  const stamp = t("updated").replace("{time}", new Date(query.dataUpdatedAt).toLocaleString(locale.locale));
  return <>
    {query.dataUpdatedAt > 0 && !hidden && <p className="text-sm text-fg-muted">{stamp}</p>}
    {(failed || error) && <p role="alert">{hidden ? t("noAccess") : query.data ? t("stale") : t("errors.unknown")}
      {error instanceof ApiError && <span> {t(error.key)}</span>}
    </p>}
    <Action variant="secondary" label={t(error ? "retry" : "refresh")} disabled={query.isFetching}
      onPress={() => { run(query.refetch()); }} />
    {!error && query.hasNextPage && <Action label={t("more")} disabled={query.isFetching}
      onPress={() => { run(query.fetchNextPage()); }} />}
  </>;
}

export function IncidentList({ client, scope, user, locale, selection, select }: Props) {
  const { t } = locale;
  const query = useIncidents(client, scope, { status: selection.status });
  const items = query.data?.pages.flatMap(page => page.items);
  return <>
    <h2 className="text-2xl font-semibold">{t("incidents")}</h2>
    <Declare client={client} scope={scope} user={user} locale={locale} />
    <div className="flex flex-wrap gap-2">
      {[undefined, ...statuses].map(status => <Action key={status ?? "all"} label={t(status ?? "all")}
        variant={status === selection.status ? "primary" : "secondary"}
        onPress={() => { select({ status }); }} />)}
    </div>
    {query.isSuccess && items?.length === 0 && <p role="status">{t("noIncidents")}</p>}
    {query.isSuccess && <ul className="grid gap-3">
      {items?.map(item => <li key={item.id} className="grid gap-2 rounded-lg bg-surface-raised p-4">
        <bdi className="wrap-anywhere font-mono">{item.code}</bdi>
        <Action variant="secondary" label={item.name} onPress={() => { select({ status: selection.status, incident: item.id }); }} />
        <p>{t(item.disaster_type)} · {t(item.status)}</p>
        {item.is_historical && <p>{t("historical")}</p>}
      </li>)}
    </ul>}
    <Controls query={query} locale={locale} />
  </>;
}

export function IncidentDetail({ client, scope, user, locale, selection, select, id }: Props & { id: string }) {
  const { t } = locale;
  const [proof, toggleProof] = useState(false);
  const [review, selectReview] = useState<string>();
  const hint = useReviewTrack(scope, id);
  const [inventory, toggleInventory] = useState(false);
  const [products, toggleProducts] = useState(false);
  const [structures, toggleStructures] = useState(false);
  const [reports, toggleReports] = useState(false);
  const live = useLiveIncident(client, scope, id);
  const query = useIncident(client, scope, id);
  const item = query.data?.pages[0];
  const agencies = query.data?.pages.flatMap(page => page.agencies);
  return <>
    <Action label={t("back")} variant="secondary" onPress={() => { select({ status: selection.status }); }} />
    <h2 className="text-2xl font-semibold">{t("incidentDetails")}</h2>
    <p role="status">{t(live)}</p>
    {live !== "denied" && query.isSuccess && !query.isFetchedAfterMount && <p role="status">{t("loading")}</p>}
    {live !== "denied" && query.isSuccess && query.isFetchedAfterMount && item && <>
      <h3 className="wrap-anywhere text-xl"><bdi>{item.name}</bdi></h3>
      <bdi>{item.code}</bdi>
      <p>{t(item.disaster_type)} · {t(item.status)}</p>
      <p>{t("severity")} {item.severity.toLocaleString(locale.locale)}</p>
      <p>{t("started")} {new Date(item.started_at).toLocaleString(locale.locale)}</p>
      {item.is_historical && <p>{t("historical")}</p>}
      <RecoveryBoundary locale={locale}>
        <AlertBanner writable={!item.is_historical && item.status !== "CLOSED" && item.participation_status === "ACTIVE"}
          client={client} scope={scope} user={user} locale={locale} incident={item.id} />
      </RecoveryBoundary>
      <h3>{t("participants")}</h3>
      {agencies?.length === 0 && <p>{t("noAgencies")}</p>}
      <ul>{agencies?.map(agency => <li key={agency.agency_id}>
        <bdi className="wrap-anywhere">{agency.agency_id}</bdi>
        <p>{t(agency.participation)} · {t(agency.status)}</p>
      </li>)}</ul>
      <RecoveryBoundary locale={locale}>
        <Manage client={client} scope={scope} user={user} locale={locale} item={item} agencies={agencies ?? []} />
      </RecoveryBoundary>
      <MapContent>
        <RecoveryBoundary locale={locale}>
          <ZoneMap client={client} user={user} locale={locale} incident={id} />
        </RecoveryBoundary>
      </MapContent>
      <RecoveryBoundary locale={locale}>
        <Zones client={client} scope={scope} user={user} locale={locale} item={item} />
      </RecoveryBoundary>
      <RecoveryBoundary locale={locale}>
        <MissionsPanel navigation={{ selection, select }} connected={live === "live" && query.fetchStatus === "idle"} client={client} scope={scope} user={user} locale={locale} item={item} />
      </RecoveryBoundary>
      <RecoveryBoundary locale={locale}>
        <SosPanel client={client} scope={scope} user={user} locale={locale} item={item} />
      </RecoveryBoundary>
      <RecoveryBoundary locale={locale}>
        <PositionPanel client={client} scope={scope} user={user} locale={locale} incident={item.id} />
      </RecoveryBoundary>
      <RecoveryBoundary locale={locale}>
        {user.permissions.includes("case.verify") && <Suspense fallback={<p role="status">{locale.t("loading")}</p>}>
          <Intake writable={!item.is_historical && item.status !== "CLOSED" && item.participation_status === "ACTIVE"}
            navigation={{ selection, select }} client={client} scope={scope} user={user} locale={locale} incident={item.id} />
        </Suspense>}
      </RecoveryBoundary>
      {user.permissions.includes("incident.view") && <RecoveryBoundary locale={locale}>
        <Action variant="secondary" label={t("reports")} onPress={() => { toggleReports(!reports); }} />
        {reports && <Suspense fallback={<p role="status">{t("loading")}</p>}>
          <ReportPanel actor={!item.is_historical && item.participation_status === "ACTIVE" ? user : undefined}
            client={client} locale={locale} scope={scope} key={item.id} incident={item.id} />
        </Suspense>}
      </RecoveryBoundary>}
      {user.permissions.includes("incident.view") && <RecoveryBoundary locale={locale}>
        <Action variant="secondary" label={t("buildings")} onPress={() => { toggleStructures(!structures); }} />
        {structures && <Suspense fallback={<p role="status">{t("loading")}</p>}>
          <Inventory reviewer={user.permissions.includes("assessment.review") && !item.is_historical &&
            item.status !== "CLOSED" && item.participation_status === "ACTIVE"} writable={user.permissions.includes("analysis.run") && !item.is_historical &&
            item.status !== "CLOSED" && item.participation_status === "ACTIVE"} key={item.id} client={client} scope={scope} locale={locale} incident={item.id} />
        </Suspense>}
      </RecoveryBoundary>}
      {user.permissions.includes("incident.view") && <RecoveryBoundary locale={locale}>
        {hint && live === "live" && <Action label={t("trackReviewHint")} onPress={() => {
          selectReview(hint);
          toggleProof(true);
        }} />}
        <Action variant="secondary" label={t("evidencePanel")} onPress={() => { selectReview(undefined); toggleProof(!proof); }} />
        {proof && <Suspense fallback={<p role="status">{t("loading")}</p>}>
          <EvidencePanel review={live === "live" && review === hint ? review : undefined} writable={user.permissions.includes("case.verify") && !item.is_historical &&
            item.status !== "CLOSED" && item.participation_status === "ACTIVE"} key={item.id} client={client} scope={scope} locale={locale} incident={item.id} />
        </Suspense>}
      </RecoveryBoundary>}
      {user.permissions.includes("incident.view") && <RecoveryBoundary locale={locale}>
        <Action variant="secondary" label={t("mapProducts")} onPress={() => { toggleProducts(!products); }} />
        {products && <Suspense fallback={<p role="status">{t("loading")}</p>}>
          <Layers key={item.id} client={client} scope={scope} locale={locale} incident={item.id} />
        </Suspense>}
      </RecoveryBoundary>}
      {user.permissions.includes("incident.view") && <RecoveryBoundary locale={locale}>
        <Action variant="secondary" label={t("captureSessions")} onPress={() => { toggleInventory(!inventory); }} />
        {inventory && <Suspense fallback={<p role="status">{t("loading")}</p>}>
          <Captures key={item.id} client={client} scope={scope} user={user} locale={locale} incident={item.id}
            writable={!item.is_historical && item.status !== "CLOSED" && item.participation_status === "ACTIVE"} />
        </Suspense>}
      </RecoveryBoundary>}
      <RecoveryBoundary locale={locale}>
        <Suspense fallback={<p role="status">{t("loading")}</p>}>
        <CasePanel connected={live === "live" && query.fetchStatus === "idle"} writable={!item.is_historical && item.status !== "CLOSED" && item.participation_status === "ACTIVE"}
          navigation={{ selection, select }} client={client} scope={scope} user={user} locale={locale} incident={item.id} />
        </Suspense>
      </RecoveryBoundary>
      <RecoveryBoundary locale={locale}>
        <Suspense fallback={<p role="status">{t("loading")}</p>}>
        <HazardPanel writable={!item.is_historical && item.status !== "CLOSED" && item.participation_status === "ACTIVE"}
          client={client} scope={scope} user={user} locale={locale} incident={item.id} />
        </Suspense>
      </RecoveryBoundary>
      <RecoveryBoundary locale={locale}>
        <Suspense fallback={<p role="status">{t("loading")}</p>}>
        <RoadPanel navigation={{ selection, select }} writable={!item.is_historical && item.status !== "CLOSED" && item.participation_status === "ACTIVE"}
          client={client} scope={scope} user={user} locale={locale} incident={item.id} />
        </Suspense>
      </RecoveryBoundary>
    </>}
    <Controls query={query} locale={locale} />
  </>;
}

export function Incidents({ client, user, locale }: Pick<Props, "client" | "locale"> & { user: Profile }) {
  const selection = useSearch({ strict: false, select: incidentSearch });
  const navigate = useNavigate();
  const [failed, fail] = useState(false);
  const [shared, showShared] = useState(false);
  const scope: Scope = { channel: "web", actor: user.id, agency: user.agency?.id };
  function select(next: Selection) {
    fail(false);
    navigate({ to: "/", search: next, resetScroll: selection.incident !== next.incident }).catch(() => { fail(true); });
  }
  const props = { client, locale, selection, scope, select, user };
  return <section className="grid min-inline-0 gap-4">
    {failed && <p role="alert">{locale.t("errors.unknown")}</p>}
    {user.permissions.includes("incident.view") && !selection.incident && <RecoveryBoundary locale={locale}>
      <Action variant="secondary" label={locale.t("reportShared")} onPress={() => { showShared(!shared); }} />
      {shared && <Suspense fallback={<p role="status">{locale.t("loading")}</p>}>
        <ReportPanel client={client} locale={locale} scope={scope} />
      </Suspense>}
    </RecoveryBoundary>}
    {selection.incident ? <IncidentDetail key={selection.incident} {...props} id={selection.incident} /> : <IncidentList {...props} />}
  </section>;
}
