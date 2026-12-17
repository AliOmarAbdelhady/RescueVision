import { AlertBanner } from "./alerts";
import { lazy, Suspense, useState } from "react";
import { useLiveIncident, useReviewTrack, useIncident } from "@rescuevision/api";
import { Controls, type Props } from "./incident-controls";
import { MapContent } from "../map/slot";
import { ZoneMap } from "../map/incident-map";
import { Action, RecoveryBoundary } from "@rescuevision/ui";
import { Manage } from "./manage";
import { MissionsPanel } from "./missions";
import { SosPanel } from "./sos";
import { PositionPanel } from "./positions";
import { Zones } from "./zones";

const CasePanel = lazy(async () => ({ default: (await import("./cases")).CasePanel }));
const HazardPanel = lazy(async () => ({ default: (await import("./hazards")).HazardPanel }));
const RoadPanel = lazy(async () => ({ default: (await import("./roads")).RoadPanel }));
const ReportPanel = lazy(() => import("./reports"));
const Inventory = lazy(() => import("./buildings"));
const EvidencePanel = lazy(() => import("./evidence"));
const Layers = lazy(() => import("./layers"));
const Captures = lazy(() => import("./captures"));
const Intake = lazy(() => import("./intake"));

export default function IncidentDetail({ client, scope, user, locale, selection, select, id }: Props & { id: string }) {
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
