import { AlertBanner } from "./alerts";
import { lazy, Suspense, useState } from "react";
import { useLiveIncident, useReviewTrack, useIncident } from "@rescuevision/api";
import { fill } from "../common";
import { Controls, type Props } from "./incident-controls";
import { MapContent } from "../map/slot";
import { ZoneMap } from "../map/incident-map";
import { Bearing, Action, RecoveryBoundary } from "@rescuevision/ui";
import { Manage } from "./manage";
import { MissionsPanel } from "./missions";
import { SosPanel } from "./sos";
import { PositionPanel } from "./positions";
import { Switcher } from "./switcher";
import { Zones } from "./zones";

const CasePanel = lazy(async () => ({ default: (await import("./cases")).CasePanel }));
const HazardPanel = lazy(async () => ({ default: (await import("./hazards")).HazardPanel }));
const RoadPanel = lazy(async () => ({ default: (await import("./roads")).RoadPanel }));
const ReportPanel = lazy(() => import("./reports"));
const Inventory = lazy(() => import("./buildings"));
const EvidencePanel = lazy(() => import("./evidence"));
const Layers = lazy(() => import("./layers"));
const Captures = lazy(() => import("./captures"));
const Batches = lazy(() => import("../ingest/batches"));
const Intake = lazy(() => import("./intake"));
const RosterPanel = lazy(() => import("./roster"));

export default function IncidentDetail({ client, scope, user, locale, selection, select, id }: Props & { id: string }) {
  const { t } = locale;
  const [proof, toggleProof] = useState(false);
  const [review, selectReview] = useState<string>();
  const hint = useReviewTrack(scope, id);
  const [inventory, toggleInventory] = useState(false);
  const [batches, toggleBatches] = useState(false);
  const [products, toggleProducts] = useState(false);
  const [structures, toggleStructures] = useState(false);
  const [reports, toggleReports] = useState(false);
  const live = useLiveIncident(client, scope, id);
  const query = useIncident(client, scope, id);
  const item = query.data?.pages[0];
  const agencies = query.data?.pages.flatMap(page => page.agencies);
  // A responder has no operational overview, only their own tasks and their SOS.
  const tasks = item && (item.capabilities.operations || user.role_code === "FIELD_RESPONDER");
  const missions = item && <MissionsPanel navigation={{ selection, select }} connected={live === "live" && query.fetchStatus === "idle"} client={client} scope={scope} user={user} locale={locale} item={item} />;
  const emergency = item && <SosPanel client={client} scope={scope} user={user} locale={locale} item={item} />;
  return <>
    <div className="flex flex-wrap items-center gap-3">
      <Action label={t("back")} variant="secondary" onPress={() => { select({ status: selection.status }); }} />
      <h2 className="me-auto text-xl font-semibold">{t("incidentDetails")}</h2>
      <p role="status" className="text-sm font-medium">{t(live)}</p>
    </div>
    <Switcher key={String(live === "denied")} client={client} scope={scope} locale={locale} selection={selection} select={select} />
    {live !== "denied" && query.isSuccess && !query.isFetchedAfterMount && <p role="status">{t("loading")}</p>}
    {live !== "denied" && query.isSuccess && query.isFetchedAfterMount && item && <>
      <div data-incident="" className="grid min-inline-0 gap-2 rounded-xl border border-border bg-field p-5">
        <Bearing />
        <bdi className="font-mono text-sm text-fg-muted">{item.code}</bdi>
        <h3 className="wrap-anywhere text-2xl font-semibold"><bdi>{item.name}</bdi></h3>
        <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1 text-sm tabular-nums">
          <p>{t(item.disaster_type)} · {t(item.status)}</p>
          <p data-level={item.severity} className="font-semibold">{t("severity")} {item.severity.toLocaleString(locale.locale)}</p>
          <p className="text-fg-muted">{t("started")} {new Date(item.started_at).toLocaleString(locale.locale)}</p>
          {item.is_historical && <p>{t("historical")}</p>}
          {item.access_expires_at && <p>{fill(t("accessEnds"), { time: new Date(item.access_expires_at).toLocaleString(locale.locale) })}</p>}
        </div>
      </div>
      {item.capabilities.operations && <div data-jumps="" className="flex flex-wrap items-center gap-2">
        <a href="#zones">{t("zones")}</a>
        <a href="#missions">{t("missions")}</a>
        <a href="#sos">{t("sosAlerts")}</a>
        {user.permissions.includes("incident.view") && <>
          <a href="#cases">{t("cases")}</a>
          <a href="#hazards">{t("hazards")}</a>
          <a href="#roads">{t("roads")}</a>
        </>}
      </div>}
      {tasks && <RecoveryBoundary locale={locale}>
        <AlertBanner writable={!item.is_historical && item.status !== "CLOSED" && item.participation_status === "ACTIVE"}
          client={client} scope={scope} user={user} locale={locale} incident={item.id} />
      </RecoveryBoundary>}
      <h3>{t("participants")}</h3>
      {agencies?.length === 0 && <p>{t("noAgencies")}</p>}
      <ul className="grid min-inline-0 gap-x-6 @5xl:grid-cols-2">{agencies?.map(agency => <li key={agency.agency_id} className="flex min-inline-0 flex-wrap justify-between gap-2 border-bs border-border py-3 text-sm">
        <bdi className="wrap-anywhere">{agency.agency_name}</bdi>
        <p>{t(agency.participation)} · {t(agency.status)}</p>
      </li>)}</ul>
      <RecoveryBoundary locale={locale}>
        <Manage client={client} scope={scope} user={user} locale={locale} item={item} agencies={agencies ?? []} />
      </RecoveryBoundary>
      {item.capabilities.manage_roster && <RecoveryBoundary locale={locale}>
        <Suspense fallback={<p role="status">{t("loading")}</p>}>
          <RosterPanel key={item.id} client={client} scope={scope} locale={locale} incident={item.id} />
        </Suspense>
      </RecoveryBoundary>}
      {!item.capabilities.operations && <p role="note">{t("headerOnly")}</p>}
      {!item.capabilities.operations && tasks && <>
        <div id="missions" tabIndex={-1} data-destination=""><RecoveryBoundary locale={locale}>{missions}</RecoveryBoundary></div>
        <div id="sos" tabIndex={-1} data-destination=""><RecoveryBoundary locale={locale}>{emergency}</RecoveryBoundary></div>
      </>}
      {item.capabilities.operations && <>
      <MapContent>
        <RecoveryBoundary locale={locale}>
          <ZoneMap area={item.area} client={client} user={user} locale={locale} incident={id} />
        </RecoveryBoundary>
      </MapContent>
      <div data-assignment="" className="grid min-inline-0 items-start gap-5 @5xl:grid-cols-2">
        <div id="zones" tabIndex={-1} data-destination="">
          <RecoveryBoundary locale={locale}>
            <Zones client={client} scope={scope} user={user} locale={locale} item={item} />
          </RecoveryBoundary>
        </div>
        <div id="missions" tabIndex={-1} data-destination="">
          <RecoveryBoundary locale={locale}>
            {missions}
          </RecoveryBoundary>
        </div>
      </div>
      <div id="sos" tabIndex={-1} data-destination="">
        <RecoveryBoundary locale={locale}>
          {emergency}
        </RecoveryBoundary>
      </div>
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
        <Action variant="secondary" expanded={reports} label={t("reports")} onPress={() => { toggleReports(!reports); }} />
        {reports && <Suspense fallback={<p role="status">{t("loading")}</p>}>
          <ReportPanel actor={!item.is_historical && item.participation_status === "ACTIVE" ? user : undefined}
            client={client} locale={locale} scope={scope} key={item.id} incident={item.id} />
        </Suspense>}
      </RecoveryBoundary>}
      {user.permissions.includes("incident.view") && <RecoveryBoundary locale={locale}>
        <Action variant="secondary" expanded={structures} label={t("buildings")} onPress={() => { toggleStructures(!structures); }} />
        {structures && <Suspense fallback={<p role="status">{t("loading")}</p>}>
          <Inventory reviewer={user.permissions.includes("assessment.review") && !item.is_historical &&
            item.status !== "CLOSED" && item.participation_status === "ACTIVE"} proposer={user.permissions.includes("assessment.propose") && !item.is_historical &&
            item.status !== "CLOSED" && item.participation_status === "ACTIVE"} writable={user.permissions.includes("analysis.run") && !item.is_historical &&
            item.status !== "CLOSED" && item.participation_status === "ACTIVE"} key={item.id} client={client} scope={scope} locale={locale} incident={item.id} />
        </Suspense>}
      </RecoveryBoundary>}
      {user.permissions.includes("incident.view") && <RecoveryBoundary locale={locale}>
        {hint && live === "live" && <Action label={t("trackReviewHint")} onPress={() => {
          selectReview(hint);
          toggleProof(true);
        }} />}
        <Action variant="secondary" expanded={proof} label={t("evidencePanel")} onPress={() => { selectReview(undefined); toggleProof(!proof); }} />
        {proof && <Suspense fallback={<p role="status">{t("loading")}</p>}>
          <EvidencePanel review={live === "live" && review === hint ? review : undefined} writable={user.permissions.includes("case.verify") && !item.is_historical &&
            item.status !== "CLOSED" && item.participation_status === "ACTIVE"} key={item.id} client={client} scope={scope} locale={locale} incident={item.id} />
        </Suspense>}
      </RecoveryBoundary>}
      {user.permissions.includes("incident.view") && <RecoveryBoundary locale={locale}>
        <Action variant="secondary" expanded={products} label={t("mapProducts")} onPress={() => { toggleProducts(!products); }} />
        {products && <Suspense fallback={<p role="status">{t("loading")}</p>}>
          <Layers key={item.id} client={client} scope={scope} locale={locale} incident={item.id} />
        </Suspense>}
      </RecoveryBoundary>}
      {user.permissions.includes("incident.view") && <RecoveryBoundary locale={locale}>
        <Action variant="secondary" expanded={batches} label={t("ingestBatches")} onPress={() => { toggleBatches(!batches); }} />
        {batches && <Suspense fallback={<p role="status">{t("loading")}</p>}>
          <Batches key={item.id} client={client} scope={scope} user={user} locale={locale}
            incident={{ id: item.id, name: item.name, code: item.code }}
            canUpload={item.capabilities.upload && !item.is_historical && item.status !== "CLOSED" && item.participation_status === "ACTIVE"}
            canAnalyze={item.capabilities.analyze && !item.is_historical && item.status !== "CLOSED" && item.participation_status === "ACTIVE"} />
        </Suspense>}
      </RecoveryBoundary>}
      {user.permissions.includes("incident.view") && <RecoveryBoundary locale={locale}>
        <Action variant="secondary" expanded={inventory} label={t("captureSessions")} onPress={() => { toggleInventory(!inventory); }} />
        {inventory && <Suspense fallback={<p role="status">{t("loading")}</p>}>
          <Captures key={item.id} client={client} scope={scope} user={user} locale={locale} incident={item.id}
            writable={!item.is_historical && item.status !== "CLOSED" && item.participation_status === "ACTIVE"} />
        </Suspense>}
      </RecoveryBoundary>}
      <div id="cases" tabIndex={-1} data-destination="">
        <RecoveryBoundary locale={locale}>
          <Suspense fallback={<p role="status">{t("loading")}</p>}>
          <CasePanel connected={live === "live" && query.fetchStatus === "idle"} writable={!item.is_historical && item.status !== "CLOSED" && item.participation_status === "ACTIVE"}
            navigation={{ selection, select }} client={client} scope={scope} user={user} locale={locale} incident={item.id} />
          </Suspense>
        </RecoveryBoundary>
      </div>
      <div id="hazards" tabIndex={-1} data-destination="">
        <RecoveryBoundary locale={locale}>
          <Suspense fallback={<p role="status">{t("loading")}</p>}>
          <HazardPanel writable={!item.is_historical && item.status !== "CLOSED" && item.participation_status === "ACTIVE"}
            client={client} scope={scope} user={user} locale={locale} incident={item.id} />
          </Suspense>
        </RecoveryBoundary>
      </div>
      <div id="roads" tabIndex={-1} data-destination="">
        <RecoveryBoundary locale={locale}>
          <Suspense fallback={<p role="status">{t("loading")}</p>}>
          <RoadPanel navigation={{ selection, select }} writable={!item.is_historical && item.status !== "CLOSED" && item.participation_status === "ACTIVE"}
            client={client} scope={scope} user={user} locale={locale} incident={item.id} />
          </Suspense>
        </RecoveryBoundary>
      </div>
      </>}
    </>}
    <Controls query={query} locale={locale} />
  </>;
}
