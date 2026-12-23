import { Files, Plus, Search } from "lucide-react";
import type { ReactNode } from "react";
import { receivesOffers, type Profile } from "@rescuevision/api";
import { Bearing, Bone, Field, Skeleton, times } from "@rescuevision/ui";
import { AdminFrame, panelsOf } from "../admin/frame";
import { DirectoryGhost } from "../admin/ghosts";
import { FooterGhost, type Locale } from "../common";
import { Knob, Known } from "../ghosts";
import { InboxGhost } from "../inbox/ghost";
import { IncidentGhost } from "../incidents/ghosts";
import { ItemsGhost, ListTitle, StatusTabs } from "../incidents/list";
import { OffersGhost } from "../incidents/offers";
import { LiveMapGhost } from "../livemap/ghost";
import { Connection, MetricCards, OverviewFrame } from "./frame";

interface Props { locale: Locale; user?: Profile }
const nothing = () => undefined;
const names = { agencies: "agencies", audit_log: "audit", users: "users", teams: "teams" } as const;
type Name = keyof typeof names;

export const list = "@container grid min-inline-0 gap-4 wrap-anywhere";
function ListGhost({ locale, user }: Props) {
  const { t } = locale;
  return <section id="incidents" data-panel="" className={list}>
    {(!user || receivesOffers(user.role_code)) && <OffersGhost locale={locale} />}
    <ListTitle user={user} locale={locale} />
    {user ? user.agency && user.permissions.includes("incident.create") && <Known primary icon={Plus} label={t("declareIncident")} /> : <Knob size="lg" />}
    <div className="flex min-inline-0 flex-wrap items-end gap-2">
      <div className="min-inline-0 flex-1"><Field label={t("incidentSearch")} value="" maxLength={100} onChange={nothing} /></div>
      <Known compact icon={Search} label={t("searchAction")} />
    </div>
    <StatusTabs locale={locale} status={undefined} select={nothing} />
    <ItemsGhost />
    <FooterGhost locale={locale} />
    <Known icon={Files} label={t("reportShared")} expanded={false} />
  </section>;
}

export function WidgetFrame({ name, title, children }: { name: string; title: ReactNode; children: ReactNode }) {
  return <section id={name} tabIndex={-1} data-widget={name} className="@container grid min-inline-0 content-start gap-4 wrap-anywhere">
    <Bearing /><h2 className="text-xl font-semibold tracking-tight">{title}</h2>{children}
  </section>;
}

// The console while the profile, its code, its layout or its data is on the way. `incident` is the page of one incident.
export function DashboardGhost({ locale, user, incident }: Props & { incident?: boolean }) {
  const { t } = locale;
  const can = (permission: string) => user?.permissions.includes(permission);
  const rows: Name[] = can("agency.manage") ? ["agencies", "audit_log"] : can("team.manage") && can("user.manage") ? ["teams", "users"] : [];
  const panels = user ? panelsOf(user, true) : [];
  const inbox = user && !can("incident.view");
  return <Skeleton label={t("loading")}><div className="grid min-inline-0 gap-4">
    {inbox ? <div id="notifications"><InboxGhost locale={locale} /></div> : incident ? <>
      <section data-widget="dispatch" className="min-inline-0"><section id="incidents" data-panel="" className={list}><IncidentGhost locale={locale} user={user} /></section></section>
      <div id="notifications"><InboxGhost locale={locale} /></div>
    </> : <OverviewFrame locale={locale} name={<Bone words={6} />} metrics={<MetricCards locale={locale} value={() => <Bone>—</Bone>} />}
      list={<ListGhost locale={locale} user={user} />}
      map={<><Connection /><LiveMapGhost locale={locale} planner={!user || user.agency !== null && can("route.plan")} /></>}
      feed={<><div id="notifications"><InboxGhost locale={locale} /></div><FeedGhost locale={locale} /></>} />}
    {user && rows.length > 0 && <div className="grid min-inline-0 items-start gap-6 lg:grid-cols-2">
      {rows.map(name => <WidgetFrame key={name} name={name} title={t(names[name])}><DirectoryGhost name={name} locale={locale} user={user} /></WidgetFrame>)}
    </div>}
    {panels.length > 0 && <AdminFrame locale={locale} panels={panels} select={nothing} />}
  </div></Skeleton>;
}

const feed = "grid gap-1 border-s-2 border-border ps-3 text-sm";
export function FeedWait() {
  return times(3, index => <div key={index} className={feed}>
    <span><Bone size={index === 1 ? "xl" : "lg"} /></span><span className="text-xs"><Bone size="md" /></span>
  </div>);
}
function FeedGhost({ locale }: Props) {
  return <section className="grid gap-3 border-bs border-border p-4"><h3>{locale.t("alertActive")}</h3><FeedWait /></section>;
}
