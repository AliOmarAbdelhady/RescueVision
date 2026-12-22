import {
  ArrowLeft, Building2, Camera, ClipboardList, FileText, FolderUp, Layers2, ListChecks,
  MapPinned, Milestone, Scan, ScanSearch, Siren, TriangleAlert, VectorSquare,
} from "lucide-react";
import { AlertBanner } from "./alerts";
import { lazy, Suspense, useState } from "react";
import { useLiveIncident, useReviewTrack, useIncident } from "@rescuevision/api";
import { fill } from "../common";
import { Controls, type Props } from "./incident-controls";
import { guidance } from "../livemap/guidance";
import { ZoneMap } from "../map/incident-map";
import { Skeleton, Bearing, Action, RecoveryBoundary } from "@rescuevision/ui";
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
        {user.permissions.includes("incident.view") && <a href="#live_map"><MapPinned aria-hidden />{t("liveMap")}</a>}
        <a href="#zones"><VectorSquare aria-hidden />{t("zones")}</a>
        <a href="#missions"><ListChecks aria-hidden />{t("missions")}</a>
        <a href="#sos"><Siren aria-hidden />{t("sosAlerts")}</a>
        {user.permissions.includes("incident.view") && <>
          <a href="#cases"><ClipboardList aria-hidden />{t("cases")}</a>
          <a href="#hazards"><TriangleAlert aria-hidden />{t("hazards")}</a>
          <a href="#roads"><Milestone aria-hidden />{t("roads")}</a>
        </>}
      </div>}
      {item.capabilities.operations && user.permissions.includes("incident.view") && <RecoveryBoundary locale={locale}>
        <Suspense fallback={<Skeleton shape="live" label={t("loading")} />}>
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
      <ul className="grid min-inline-0 gap-x-6 @5xl:grid-cols-2">{agencies?.map(agency => <li key={agency.agency_id} className="flex min-inline-0 flex-wrap justify-between gap-2 border-bs border-border py-3 text-sm">
        <bdi className="font-medium wrap-anywhere">{agency.agency_name}</bdi>
        <p>{t(agency.participation)} · {t(agency.status)}</p>
      </li>)}</ul>
      <RecoveryBoundary locale={locale}>
        <Manage client={client} scope={scope} user={user} locale={locale} item={item} agencies={agencies ?? []} />
      </RecoveryBoundary>
      {item.capabilities.manage_roster && <RecoveryBoundary locale={locale}>
        <Suspense fallback={<Skeleton shape="rows" label={t("loading")} />}>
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
        {user.permissions.includes("case.verify") && <Suspense fallback={<Skeleton shape="rows" label={locale.t("loading")} />}>
          <Intake writable={!item.is_historical && item.status !== "CLOSED" && item.participation_status === "ACTIVE"}
            navigation={{ selection, select }} client={client} scope={scope} user={user} locale={locale} incident={item.id} />
        </Suspense>}
      </RecoveryBoundary>
      <div id="cases" tabIndex={-1} data-destination="">
        <RecoveryBoundary locale={locale}>
          <Suspense fallback={<Skeleton shape="rows" label={t("loading")} />}>
          <CasePanel connected={live === "live" && query.fetchStatus === "idle"} writable={!item.is_historical && item.status !== "CLOSED" && item.participation_status === "ACTIVE"}
            navigation={{ selection, select }} client={client} scope={scope} user={user} locale={locale} incident={item.id} />
          </Suspense>
        </RecoveryBoundary>
      </div>
      <div id="hazards" tabIndex={-1} data-destination="">
        <RecoveryBoundary locale={locale}>
          <Suspense fallback={<Skeleton shape="rows" label={t("loading")} />}>
          <HazardPanel writable={!item.is_historical && item.status !== "CLOSED" && item.participation_status === "ACTIVE"}
            client={client} scope={scope} user={user} locale={locale} incident={item.id} />
          </Suspense>
        </RecoveryBoundary>
      </div>
      <div id="roads" tabIndex={-1} data-destination="">
        <RecoveryBoundary locale={locale}>
          <Suspense fallback={<Skeleton shape="rows" label={t("loading")} />}>
          <RoadPanel navigation={{ selection, select }} writable={!item.is_historical && item.status !== "CLOSED" && item.participation_status === "ACTIVE"}
            client={client} scope={scope} user={user} locale={locale} incident={item.id} />
          </Suspense>
        </RecoveryBoundary>
      </div>
      {user.permissions.includes("incident.view") && <section data-shelf="" aria-label={t("incidentRecords")} className="flex min-inline-0 flex-wrap items-center gap-2 border-bs border-border pbs-4">
        <h3 className="basis-full text-xl">{t("incidentRecords")}</h3>
        <RecoveryBoundary locale={locale}>
          <Action icon={FileText} variant="secondary" expanded={reports} label={t("reports")} onPress={() => { toggleReports(!reports); }} />
          {reports && <Suspense fallback={<Skeleton shape="rows" label={t("loading")} />}>
            <ReportPanel actor={!item.is_historical && item.participation_status === "ACTIVE" ? user : undefined}
              client={client} locale={locale} scope={scope} key={item.id} incident={item.id} />
          </Suspense>}
        </RecoveryBoundary>
        <RecoveryBoundary locale={locale}>
          <Action icon={Building2} variant="secondary" expanded={structures} label={t("buildings")} onPress={() => { toggleStructures(!structures); }} />
          {structures && <Suspense fallback={<Skeleton shape="rows" label={t("loading")} />}>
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
          {proof && <Suspense fallback={<Skeleton shape="rows" label={t("loading")} />}>
            <EvidencePanel review={live === "live" && review === hint ? review : undefined} writable={user.permissions.includes("case.verify") && !item.is_historical &&
              item.status !== "CLOSED" && item.participation_status === "ACTIVE"} key={item.id} client={client} scope={scope} locale={locale} incident={item.id} />
          </Suspense>}
        </RecoveryBoundary>
        <RecoveryBoundary locale={locale}>
          <Action icon={Layers2} variant="secondary" expanded={products} label={t("mapProducts")} onPress={() => { toggleProducts(!products); }} />
          {products && <Suspense fallback={<Skeleton shape="rows" label={t("loading")} />}>
            <Layers key={item.id} client={client} scope={scope} locale={locale} incident={item.id} />
          </Suspense>}
        </RecoveryBoundary>
        <RecoveryBoundary locale={locale}>
          <Action icon={Scan} variant="secondary" expanded={features} label={t("inspectFeatures")} onPress={() => { inspect(!features); }} />
          {features && <ZoneMap area={item.area} client={client} user={user} locale={locale} incident={id} />}
        </RecoveryBoundary>
        <RecoveryBoundary locale={locale}>
        <Action icon={FolderUp} variant="secondary" expanded={batches} label={t("ingestBatches")} onPress={() => { toggleBatches(!batches); }} />
        {batches && <Suspense fallback={<Skeleton shape="rows" label={t("loading")} />}>
          <Batches key={item.id} client={client} scope={scope} user={user} locale={locale}
            incident={{ id: item.id, name: item.name, code: item.code }}
            canUpload={item.capabilities.upload && !item.is_historical && item.status !== "CLOSED" && item.participation_status === "ACTIVE"}
            canAnalyze={item.capabilities.analyze && !item.is_historical && item.status !== "CLOSED" && item.participation_status === "ACTIVE"} />
        </Suspense>}
      </RecoveryBoundary>
        <RecoveryBoundary locale={locale}>
          <Action icon={Camera} variant="secondary" expanded={inventory} label={t("captureSessions")} onPress={() => { toggleInventory(!inventory); }} />
          {inventory && <Suspense fallback={<Skeleton shape="rows" label={t("loading")} />}>
            <Captures key={item.id} client={client} scope={scope} user={user} locale={locale} incident={item.id}
              writable={!item.is_historical && item.status !== "CLOSED" && item.participation_status === "ACTIVE"} />
          </Suspense>}
        </RecoveryBoundary>
      </section>}
      </>}
    </>}
    {query.isLoading ? live !== "denied" && <Skeleton shape="incident" label={t("loading")} /> : <Controls query={query} locale={locale} />}
  </>;
}
