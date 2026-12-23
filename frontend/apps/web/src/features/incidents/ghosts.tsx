import {
  ArrowLeft, ArrowLeftRight, Ban, Building2, Camera, CircleX, Clock3, ClockAlert, FileText, FolderUp, Layers2, ScanSearch, Trash2, Upload, UserRoundCheck, UserRoundMinus, ClipboardList, Inbox, ListFilter, ListChecks, MapPinned, Milestone, Pencil, Scan, Siren, TriangleAlert, UserRoundPlus,
  UsersRound, VectorSquare, History, MapPinPlus, Plus, type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { rosterStates, type Profile, type RosterEntry } from "@rescuevision/api";
import { Action, Bearing, Bone, FileField, times } from "@rescuevision/ui";
import { FooterGhost, Heading, Pending, type Locale } from "../common";
import { Known, Knob, Quiet, RowGhost } from "../ghosts";
import { LiveMapGhost } from "../livemap/ghost";
import { RecordGhost } from "../record";
import { AgenciesGhost } from "./list";

type User = Pick<Profile, "permissions" | "role_code" | "agency">;
interface Props { locale: Locale; user?: User }

export const part = "grid min-inline-0 gap-3 border-bs border-border pbs-4";
export const sheet = "grid content-start gap-1.5 rounded-xl border border-border bg-field/40 p-4";

export function IncidentHead({ code, name, children }: { code: ReactNode; name: ReactNode; children: ReactNode }) {
  return <div data-incident="" className="grid min-inline-0 gap-2 rounded-xl border border-border bg-field p-5">
    <Bearing />
    <bdi className="font-mono text-sm text-fg-muted">{code}</bdi>
    <h3 className="wrap-anywhere text-2xl font-semibold"><bdi>{name}</bdi></h3>
    <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1 text-sm tabular-nums">{children}</div>
  </div>;
}

export function JumpLinks({ locale, view }: { locale: Locale; view: boolean }) {
  const { t } = locale;
  return <div data-jumps="" className="flex flex-wrap items-center gap-2">
    {view && <a href="#live_map"><MapPinned aria-hidden />{t("liveMap")}</a>}
    <a href="#zones"><VectorSquare aria-hidden />{t("zones")}</a>
    <a href="#missions"><ListChecks aria-hidden />{t("missions")}</a>
    <a href="#sos"><Siren aria-hidden />{t("sosAlerts")}</a>
    {view && <>
      <a href="#cases"><ClipboardList aria-hidden />{t("cases")}</a>
      <a href="#hazards"><TriangleAlert aria-hidden />{t("hazards")}</a>
      <a href="#roads"><Milestone aria-hidden />{t("roads")}</a>
    </>}
  </div>;
}

export function AlertsWait() {
  return <RecordGhost icon={TriangleAlert} count={3} long={3} meta={["sm", "lg"]} />;
}
const groups = ["alertActive", "alertSeen"] as const;
export function AlertGhost({ locale }: { locale: Locale }) {
  const { t } = locale;
  return <section data-alerts="" className="grid min-inline-0 gap-4 border-bs border-border pbs-4">
    <h3 className="text-xl">{t("compoundAlerts")}</h3>
    <div className="grid min-inline-0 items-start gap-5 @3xl:grid-cols-2">
      {groups.map(title => <section key={title} data-alert-group="" className="grid min-inline-0 content-start gap-2">
        <h4>{t(title)}</h4><Pending locale={locale}><AlertsWait /></Pending>
      </section>)}
    </div>
    <div data-toolbar="" className="flex min-inline-0 flex-wrap items-center gap-2">
      <Known icon={Scan} label={t("alertBounds")} /><Known icon={History} label={t("alertHistory")} expanded={false} />
    </div>
  </section>;
}

export function ZonesWait({ locale, writer }: { locale: Locale; writer?: boolean }) {
  return <RowGhost count={4} buttons={writer ? [[Pencil, locale.t("editZone")], [Trash2, locale.t("deleteZone")]] : []} />;
}
export function MissionsWait() {
  return <RecordGhost icon={ListChecks} code count={6} />;
}
export function SosWait({ responder }: { responder?: boolean }) {
  return <div className="grid min-inline-0 gap-3 @3xl:grid-cols-2">{times(2, index => <article key={index} data-sos="" className={sheet}>
    <p className="font-semibold"><Bone size="sm" /></p>
    <p><Bone size={index ? "xl" : "lg"} /></p>
    <p className="font-mono text-sm"><Bone size="lg" /></p>
    <p className="text-sm"><Bone size="lg" /></p>
    {responder && <div data-toolbar="" className="flex min-inline-0 flex-wrap items-center gap-2 pbs-2"><Knob /><Knob size="sm" /></div>}
  </article>)}</div>;
}

// A folded section shows its real title and nothing else until someone opens it.
export function FoldGhost({ icon, label, id }: { icon: LucideIcon; label: string; id?: string }) {
  return <section id={id} data-fold="" className={part}><Known icon={icon} label={label} expanded={false} /></section>;
}
export function CasesGhost({ locale }: { locale: Locale }) { return <FoldGhost icon={ClipboardList} label={locale.t("cases")} />; }
export function HazardsGhost({ locale }: { locale: Locale }) { return <FoldGhost icon={TriangleAlert} label={locale.t("hazardArea")} />; }
export function IntakeGhost({ locale }: { locale: Locale }) { return <FoldGhost icon={Inbox} label={locale.t("intakeQueue")} />; }
export function RoadsGhost({ locale, upload }: { locale: Locale; upload: boolean }) {
  const { t } = locale;
  return <section className={part}><Heading title={t("roads")}>
    <Known icon={Scan} label={t("roadArea")} /><Known icon={ListFilter} label={t("roadClosed")} />
  </Heading>{upload && <section className="grid gap-2">
    <h4>{t("roadImport")}</h4><p>{t("roadFileHelp")}</p>
    <FileField disabled label={t("roadFile")} accept="" choose={() => undefined} />
    <Action disabled icon={Upload} variant="secondary" label={t("roadUpload")} onPress={() => undefined} />
  </section>}</section>;
}

// `found` is the search for people, whose rows have one line.
export function PeopleWait({ found }: { found?: boolean }) {
  return <ul className="divide-y divide-border">{times(found ? 5 : 3, index => <li key={index} data-toolbar="" data-row="" className="flex min-inline-0 flex-wrap items-center gap-2 py-3">
    <span className="me-auto grid min-inline-0 gap-1"><span><Bone size={index % 2 ? "lg" : "xl"} /></span>{!found && <span className="text-sm text-fg-muted"><Bone size="lg" /></span>}</span>
    <Quiet icon={found ? UserRoundPlus : UserRoundMinus} size="lg" />
  </li>)}</ul>;
}
const accessIcons = { ACTIVE: UserRoundCheck, PENDING: Clock3, DECLINED: CircleX, REVOKED: Ban, EXPIRED: ClockAlert };
export function RosterTabs({ locale, state, select }: { locale: Locale; state: RosterEntry["state"]; select: (state: RosterEntry["state"]) => void }) {
  return <div data-segments="" className="flex flex-wrap gap-1">{rosterStates.map(item => <Action icon={accessIcons[item]} key={item} label={locale.t(`access_${item}`)}
    pressed={item === state} variant={item === state ? "primary" : "secondary"} onPress={() => { select(item); }} />)}</div>;
}
export function RosterGhost({ locale }: { locale: Locale }) {
  const { t } = locale;
  return <section className="grid min-inline-0 gap-4">
    <div data-toolbar="" className="flex min-inline-0 flex-wrap items-center justify-between gap-2">
      <h3 className="flex items-center gap-3 text-xl font-semibold"><UsersRound aria-hidden className="block-5 inline-5 shrink-0 text-accent" />{t("roster")}</h3>
      <Known icon={UserRoundPlus} label={t("rosterFind")} expanded={false} />
    </div>
    <p className="text-sm text-fg-muted">{t("rosterHelp")}</p>
    <RosterTabs locale={locale} state="ACTIVE" select={() => undefined} />
    <Pending locale={locale}><PeopleWait /></Pending>
  </section>;
}

const shelf = [
  [FileText, "reports"], [Building2, "buildings"], [ScanSearch, "evidencePanel"], [Layers2, "mapProducts"],
  [Scan, "inspectFeatures"], [FolderUp, "ingestBatches"], [Camera, "captureSessions"],
] as const;

// Everything under the title of an incident, in the order of the real page (incident-detail.tsx).
export function IncidentBody({ locale, user }: Props) {
  const { t } = locale;
  const can = (permission: string) => !user || user.permissions.includes(permission);
  const view = can("incident.view");
  const writer = can("mission.create");
  const editor = can("incident.create");
  const assigner = can("incident.assign");
  const verifier = can("case.verify");
  return <>
    <HeadGhost />
    <JumpLinks locale={locale} view={view} />
    {view && <LiveMapGhost locale={locale} planner={user?.agency !== null && can("route.plan")} />}
    {view && <AlertGhost locale={locale} />}
    <h3 className="border-bs border-border pbs-4 text-xl">{t("participants")}</h3>
    <ul className="grid min-inline-0 gap-x-6 @5xl:grid-cols-2"><AgenciesGhost /></ul>
    {editor && <div data-toolbar="" className="flex min-inline-0 flex-wrap items-center gap-2">
      <Known icon={Pencil} label={t("editIncident")} /><Known icon={ArrowLeftRight} label={t("changeStatus")} />{times(3, index => <Knob key={index} size="lg" />)}
    </div>}
    {assigner && <RosterGhost locale={locale} />}
    <div data-assignment="" className="grid min-inline-0 items-start gap-5 @5xl:grid-cols-2">
      <div id="zones" data-destination=""><section className={part}>
        <Heading title={t("zones")}>{writer && <><Known icon={MapPinPlus} label={t("addPointZone")} /><Known icon={VectorSquare} label={t("addAreaZone")} /></>}</Heading>
        <Pending locale={locale}><ZonesWait locale={locale} writer={writer} /></Pending>
      </section></div>
      <div id="missions" data-destination=""><section className={part}>
        <Heading title={t("missions")}>{writer && <Known icon={Plus} label={t("addMission")} />}</Heading>
        <Pending locale={locale}><MissionsWait /></Pending>
      </section></div>
    </div>
    <div id="sos" data-destination=""><section className={part}>
      <Heading title={t("sosAlerts")} /><Pending locale={locale}><SosWait responder={can("sos.respond")} /></Pending>
    </section></div>
    {view && <>
      <section className={part}><Heading title={t("positionLatest")}><Known icon={Scan} label={t("positionArea")} /></Heading></section>
      {verifier && <IntakeGhost locale={locale} />}
      <div id="cases" data-destination=""><CasesGhost locale={locale} /></div>
      <div id="hazards" data-destination=""><HazardsGhost locale={locale} /></div>
      <div id="roads" data-destination=""><RoadsGhost locale={locale} upload={Boolean(user) && can("analysis.run")} /></div>
      <section data-shelf="" className="flex min-inline-0 flex-wrap items-center gap-2 border-bs border-border pbs-4">
        <h3 className="basis-full text-xl">{t("incidentRecords")}</h3>
        {shelf.map(([icon, name]) => <Known key={name} icon={icon} label={t(name)} expanded={false} />)}
      </section>
    </>}
    <FooterGhost locale={locale} />
  </>;
}

function HeadGhost() {
  return <IncidentHead code={<Bone size="md" />} name={<Bone words={6} />}>
    <p><Bone size="md" /></p><p data-level="" className="font-semibold"><Bone size="sm" /></p><p><Bone size="lg" /></p>
  </IncidentHead>;
}

// The whole page, before its code has arrived.
export function IncidentGhost({ locale, user }: Props) {
  const { t } = locale;
  return <>
    <div data-incident-controls="" className="flex flex-wrap items-center gap-3">
      <Known icon={ArrowLeft} label={t("back")} />
      <h2 className="me-auto text-xl font-semibold">{t("incidentDetails")}</h2>
      <p className="text-sm font-medium"><Bone size="md" /></p>
      <Known icon={ArrowLeftRight} label={t("incidentSwitch")} expanded={false} />
    </div>
    <IncidentBody locale={locale} user={user} />
  </>;
}
