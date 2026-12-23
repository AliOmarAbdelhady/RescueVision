import { ArrowLeft, Building2, Camera, FileText, FolderUp, Layers2, Scan, ScanSearch } from "lucide-react";
import { AlertBanner } from "./alerts";
import { lazy, Suspense, useState } from "react";
import { useLiveIncident, useReviewTrack, useIncident } from "@rescuevision/api";
import { fill } from "../common";
import { Controls, type Props } from "./incident-controls";
import { guidance } from "../livemap/guidance";
import { ZoneMap } from "../map/incident-map";
import { Skeleton, Action, RecoveryBoundary } from "@rescuevision/ui";
import { LiveMapGhost } from "../livemap/ghost";
import { CasesGhost, HazardsGhost, IncidentBody, IncidentHead, IntakeGhost, JumpLinks, RoadsGhost, RosterGhost } from "./ghosts";
import { AgenciesGhost, AgencyRow } from "./list";
import { BatchesGhost, BuildingsGhost, CapturesGhost, EvidenceGhost, LayersGhost, ReportsGhost } from "./shelf-ghosts";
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
const LiveMap = lazy(() => import("../livemap/live-map"));

export default function IncidentDetail({ client, scope, user, locale, selection, select, id }: Props & { id: string }) {
  const { t } = locale;
  const [proof, toggleProof] = useState(false);
  const [review, selectReview] = useState<string>();
  const hint = useReviewTrack(scope, id);
  const [inventory, toggleInventory] = useState(false);
  const [batches, toggleBatches] = useState(false);
  const [products, toggleProducts] = useState(false);
  const [structures, toggleStructures] = useState(false);
  const [features, inspect] = useState(false);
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
    <div data-incident-controls="" className="flex flex-wrap items-center gap-3">
      <Action icon={ArrowLeft} label={t("back")} variant="secondary" onPress={() => { select({ status: selection.status }); }} />
      <h2 className="me-auto text-xl font-semibold">{t("incidentDetails")}</h2>
      <p role="status" className="text-sm font-medium">{t(live)}</p>
      <Switcher key={String(live === "denied")} client={client} scope={scope} locale={locale} selection={selection} select={select} />
    </div>
    {live !== "denied" && query.isSuccess && query.isFetchedAfterMount && item && <>
      <IncidentHead code={item.code} name={item.name}>
        <p>{t(item.disaster_type)} · {t(item.status)}</p>
        <p data-level={item.severity} className="font-semibold">{t("severity")} {item.severity.toLocaleString(locale.locale)}</p>
        <p className="text-fg-muted">{t("started")} {new Date(item.started_at).toLocaleString(locale.locale)}</p>
        {item.is_historical && <p>{t("historical")}</p>}
        {item.access_expires_at && <p>{fill(t("accessEnds"), { time: new Date(item.access_expires_at).toLocaleString(locale.locale) })}</p>}
      </IncidentHead>
      {item.capabilities.operations && <JumpLinks locale={locale} view={user.permissions.includes("incident.view")} />}
      {item.capabilities.operations && user.permissions.includes("incident.view") && <RecoveryBoundary locale={locale}>
        <Suspense fallback={<LiveMapGhost locale={locale} planner={item.participation_status === "ACTIVE" && user.permissions.includes("route.plan")} />}>
          <LiveMap key={item.id} client={client} scope={scope} user={user} locale={locale} incident={item.id}
            connection={guidance(live, query)} writable={!item.is_historical && item.status !== "CLOSED" && item.participation_status === "ACTIVE"} />
        </Suspense>
      </RecoveryBoundary>}
      {tasks && <RecoveryBoundary locale={locale}>
        <AlertBanner writable={!item.is_historical && item.status !== "CLOSED" && item.participation_status === "ACTIVE"}
          client={client} scope={scope} user={user} locale={locale} incident={item.id} />
      </RecoveryBoundary>}
      <h3 className="border-bs border-border pbs-4 text-xl">{t("participants")}</h3>
      {agencies?.length === 0 && <p>{t("noAgencies")}</p>}
      <ul className="grid min-inline-0 gap-x-6 @5xl:grid-cols-2">{agencies?.map(agency =>
        <AgencyRow key={agency.agency_id} name={agency.agency_name} state={<>{t(agency.participation)} · {t(agency.status)}</>} />)}</ul>
      <RecoveryBoundary locale={locale}>
        <Manage client={client} scope={scope} user={user} locale={locale} item={item} agencies={agencies ?? []} />
      </RecoveryBoundary>
      {item.capabilities.manage_roster && <RecoveryBoundary locale={locale}>
        <Suspense fallback={<Skeleton label={t("loading")}><RosterGhost locale={locale} /></Skeleton>}>
          <RosterPanel key={item.id} client={client} scope={scope} locale={locale} incident={item.id} />
        </Suspense>
      </RecoveryBoundary>}
      {!item.capabilities.operations && <p role="note">{t("headerOnly")}</p>}
      {!item.capabilities.operations && tasks && <>
        <div id="missions" tabIndex={-1} data-destination=""><RecoveryBoundary locale={locale}>{missions}</RecoveryBoundary></div>
        <div id="sos" tabIndex={-1} data-destination=""><RecoveryBoundary locale={locale}>{emergency}</RecoveryBoundary></div>
      </>}
      {item.capabilities.operations && <>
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
        {user.permissions.includes("case.verify") && <Suspense fallback={<Skeleton label={t("loading")}><IntakeGhost locale={locale} /></Skeleton>}>
          <Intake writable={!item.is_historical && item.status !== "CLOSED" && item.participation_status === "ACTIVE"}
            navigation={{ selection, select }} client={client} scope={scope} user={user} locale={locale} incident={item.id} />
        </Suspense>}
      </RecoveryBoundary>
      <div id="cases" tabIndex={-1} data-destination="">
        <RecoveryBoundary locale={locale}>
          <Suspense fallback={<Skeleton label={t("loading")}><CasesGhost locale={locale} /></Skeleton>}>
          <CasePanel connected={live === "live" && query.fetchStatus === "idle"} writable={!item.is_historical && item.status !== "CLOSED" && item.participation_status === "ACTIVE"}
            navigation={{ selection, select }} client={client} scope={scope} user={user} locale={locale} incident={item.id} />
          </Suspense>
        </RecoveryBoundary>
      </div>
      <div id="hazards" tabIndex={-1} data-destination="">
        <RecoveryBoundary locale={locale}>
          <Suspense fallback={<Skeleton label={t("loading")}><HazardsGhost locale={locale} /></Skeleton>}>
          <HazardPanel writable={!item.is_historical && item.status !== "CLOSED" && item.participation_status === "ACTIVE"}
            client={client} scope={scope} user={user} locale={locale} incident={item.id} />
          </Suspense>
        </RecoveryBoundary>
      </div>
      <div id="roads" tabIndex={-1} data-destination="">
        <RecoveryBoundary locale={locale}>
          <Suspense fallback={<Skeleton label={t("loading")}><RoadsGhost locale={locale} upload={item.participation_status === "ACTIVE" && user.permissions.includes("analysis.run")} /></Skeleton>}>
          <RoadPanel navigation={{ selection, select }} writable={!item.is_historical && item.status !== "CLOSED" && item.participation_status === "ACTIVE"}
            client={client} scope={scope} user={user} locale={locale} incident={item.id} />
          </Suspense>
        </RecoveryBoundary>
      </div>
      {user.permissions.includes("incident.view") && <section data-shelf="" aria-label={t("incidentRecords")} className="flex min-inline-0 flex-wrap items-center gap-2 border-bs border-border pbs-4">
        <h3 className="basis-full text-xl">{t("incidentRecords")}</h3>
        <RecoveryBoundary locale={locale}>
          <Action icon={FileText} variant="secondary" expanded={reports} label={t("reports")} onPress={() => { toggleReports(!reports); }} />
          {reports && <Suspense fallback={<Skeleton label={t("loading")}><ReportsGhost locale={locale} user={user} /></Skeleton>}>
            <ReportPanel actor={!item.is_historical && item.participation_status === "ACTIVE" ? user : undefined}
              client={client} locale={locale} scope={scope} key={item.id} incident={item.id} />
          </Suspense>}
        </RecoveryBoundary>
        <RecoveryBoundary locale={locale}>
          <Action icon={Building2} variant="secondary" expanded={structures} label={t("buildings")} onPress={() => { toggleStructures(!structures); }} />
          {structures && <Suspense fallback={<Skeleton label={t("loading")}><BuildingsGhost locale={locale} user={user} /></Skeleton>}>
            <Inventory reviewer={user.permissions.includes("assessment.review") && !item.is_historical &&
              item.status !== "CLOSED" && item.participation_status === "ACTIVE"} proposer={user.permissions.includes("assessment.propose") && !item.is_historical &&
              item.status !== "CLOSED" && item.participation_status === "ACTIVE"} writable={user.permissions.includes("analysis.run") && !item.is_historical &&
              item.status !== "CLOSED" && item.participation_status === "ACTIVE"} key={item.id} client={client} scope={scope} locale={locale} incident={item.id} />
          </Suspense>}
        </RecoveryBoundary>
        <RecoveryBoundary locale={locale}>
          {hint && live === "live" && <Action icon={ScanSearch} label={t("trackReviewHint")} onPress={() => {
            selectReview(hint);
            toggleProof(true);
          }} />}
          <Action icon={ScanSearch} variant="secondary" expanded={proof} label={t("evidencePanel")} onPress={() => { selectReview(undefined); toggleProof(!proof); }} />
          {proof && <Suspense fallback={<Skeleton label={t("loading")}><EvidenceGhost locale={locale} /></Skeleton>}>
            <EvidencePanel review={live === "live" && review === hint ? review : undefined} writable={user.permissions.includes("case.verify") && !item.is_historical &&
              item.status !== "CLOSED" && item.participation_status === "ACTIVE"} key={item.id} client={client} scope={scope} locale={locale} incident={item.id} />
          </Suspense>}
        </RecoveryBoundary>
        <RecoveryBoundary locale={locale}>
          <Action icon={Layers2} variant="secondary" expanded={products} label={t("mapProducts")} onPress={() => { toggleProducts(!products); }} />
          {products && <Suspense fallback={<Skeleton label={t("loading")}><LayersGhost locale={locale} /></Skeleton>}>
            <Layers key={item.id} client={client} scope={scope} locale={locale} incident={item.id} />
          </Suspense>}
        </RecoveryBoundary>
        <RecoveryBoundary locale={locale}>
          <Action icon={Scan} variant="secondary" expanded={features} label={t("inspectFeatures")} onPress={() => { inspect(!features); }} />
          {features && <ZoneMap area={item.area} client={client} user={user} locale={locale} incident={id} />}
        </RecoveryBoundary>
        <RecoveryBoundary locale={locale}>
        <Action icon={FolderUp} variant="secondary" expanded={batches} label={t("ingestBatches")} onPress={() => { toggleBatches(!batches); }} />
        {batches && <Suspense fallback={<Skeleton label={t("loading")}><BatchesGhost locale={locale} incident={item} upload={item.capabilities.upload} /></Skeleton>}>
          <Batches key={item.id} client={client} scope={scope} user={user} locale={locale}
            incident={{ id: item.id, name: item.name, code: item.code }}
            canUpload={item.capabilities.upload && !item.is_historical && item.status !== "CLOSED" && item.participation_status === "ACTIVE"}
            canAnalyze={item.capabilities.analyze && !item.is_historical && item.status !== "CLOSED" && item.participation_status === "ACTIVE"} />
        </Suspense>}
      </RecoveryBoundary>
        <RecoveryBoundary locale={locale}>
          <Action icon={Camera} variant="secondary" expanded={inventory} label={t("captureSessions")} onPress={() => { toggleInventory(!inventory); }} />
          {inventory && <Suspense fallback={<Skeleton label={t("loading")}><CapturesGhost locale={locale} user={user} /></Skeleton>}>
            <Captures key={item.id} client={client} scope={scope} user={user} locale={locale} incident={item.id}
              writable={!item.is_historical && item.status !== "CLOSED" && item.participation_status === "ACTIVE"} />
          </Suspense>}
        </RecoveryBoundary>
      </section>}
      </>}
    </>}
    {live !== "denied" && (query.isLoading || query.isSuccess && !query.isFetchedAfterMount) && <Skeleton label={t("loading")}><IncidentBody locale={locale} user={user} /></Skeleton>}
    {!query.isLoading && <Controls query={query} locale={locale} pending={<AgenciesGhost />} />}
  </>;
}
